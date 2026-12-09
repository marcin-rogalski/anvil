# Event log

The source of truth. Every durable occurrence in Anvil — prompts, readings, replies, run
lifecycle, rejections, approvals — is a **fact**: one small, type-separated entity appended
to an immutable log. Monday's principle holds: _the log is truth, context is ephemeral._
The backend decision is ADR-0003 (SQLite, single store).

## Fact shape

```ts
interface Fact {
  id: string; // ULID — time-ordered, globally unique
  seq: number; // monotonic per-database sequence — the real ordering spine
  time: string; // ISO 8601, when it happened (may differ from append time)
  type: string; // namespaced, registered: "chat-ui.promptSubmitted", "extension.approved"
  source: string; // registered source id: "marcin", "ha-bridge", "flow:chat.prompt"
  traceId: string; // one conversation/run/workflow; OTel-style correlation
  spanId?: string;
  parentSpanId?: string;
  priority?: 'critical' | 'normal' | 'low';
  payload: unknown; // JSON; large content by reference (file path + sha256), never inline blobs
}
```

`seq` exists because timestamps alone are ambiguous (same-millisecond writes, clock skew).
Queries page on `seq`; `time` is for humans and from/to filters. The store assigns both
identities — the adapter generates the ULID, SQLite's rowid supplies `seq` — callers never
choose one.

## Facts vs signals

One bus carries two grades of message:

|                   | Fact                                                                | Signal                                         |
| ----------------- | ------------------------------------------------------------------- | ---------------------------------------------- |
| Logged            | yes — durable, queryable, replayable                                | no — ephemeral                                 |
| Dispatched on bus | yes                                                                 | yes                                            |
| Consumers         | everyone (filtered by type)                                         | only attached subscribers (e.g. `stream:<id>`) |
| Examples          | `chat-ui.promptSubmitted`, `extension.approved`, `trigger.rejected` | stream chunks, cursor/typing indicators        |

The distinction is what keeps the log from exploding: a long provider reply writes **one**
completion fact, while its chunks travel as signals (see `docs/streaming.md`).
`emit` appends + dispatches a fact; `broadcast` dispatches a signal only.

## Dispatch

Dispatch is synchronous within the emitting operation: `emit` appends the fact through the gate
and then delivers it inline, so a live subscriber sees the fact before `emit` resolves; a
refusal dispatches the rejection fact instead of the refused one. The bus never awaits a
handler, so delivery never blocks on a slow subscriber.

Handlers are isolated — a handler that throws, or whose promise rejects later, is recorded as a
`bus.handlerError` fact under the originating trace while delivery continues. A subscriber that
falls behind by more than a fixed bound of in-flight async work is detached and recorded as
`bus.subscriberOverrun`. Bus failure facts are recorded, not re-dispatched, so errors cannot
cascade.

## Writing: one gate

All appends go through a single usecase (`RecordEventUsecase` → `EventLogPort.append`).
There is no direct table access from extensions or views. The renderer's door is the same
gate: `facts.record` over IPC writes through the bus under the registered source `view`, so
a recorded fact — or the rejection that stands in for it — reaches the renderer's live tail
like every other fact. At the gate:

- **Type registry** — every `type` must be declared (by an extension's manifest or shipped
  flows), with a description and default priority. Unknown type → the fact is refused and a
  `log.typeRejected` fact is appended instead.
- **Source registry** — every `source` must be registered. Unknown source →
  `log.sourceRejected`.
- **Schema validation** — declared types may carry a zod payload schema; invalid payloads
  are rejected the same way.

Rejected facts are facts, not silent drops — Monday's lesson, kept: the log records its own
refusals so nothing disappears unnoticed.

## Reading: the query port

`EventLogPort.query` is the primary read path, built for paged access from day one
(Monday's audit B9: full-log reads on every operation were a first-month failure):

```ts
interface EventQuery {
  types?: string[]; // filter by type(s), prefix matching allowed ("sensor.*")
  sources?: string[];
  traceId?: string;
  from?: string; // ISO time bounds
  to?: string;
  after?: number; // keyset cursor on seq — the pagination mechanism
  limit?: number; // bounded; default small; no unbounded reads
  order?: 'asc' | 'desc'; // read direction — desc answers for the latest rows
}
```

Pagination is **keyset on `seq`** (cursor = last seen seq), not OFFSET — stable under
concurrent appends and O(log n) at any depth. `order` picks the direction: `desc` reads
latest-first, so "the newest fact of this type" is one bounded query, not a walk to the end
of the log. Indexes: `seq` (primary), `time`, `type`, `source`, `trace_id`.

## Searching: the full-text port

`EventLogPort.search` is the second read path: a full-text match over each fact's type and
every string its payload carries, against an FTS5 index (`facts_fts`) the adapter keeps —
appends index as they land, and a process whose first read finds rows missing re-folds them
from the facts table, so the index repairs itself and facts stay the source. Words match as
an implicit AND; FTS syntax in the query is escaped to text, never parsed as a command. Hits
come back BM25-ranked with a snippet of the matching text — the conversation lives in
`session.prompt.submitted` and `session.reply.completed`, so those types find what was said.

## Projections

Derived state is never stored as a second source of truth; it is a **projection** — a pure
fold over facts, rebuilt or advanced incrementally from a remembered `lastSeq`:

- _Unprocessed inbox_ — facts addressed to a consumer with no handling fact yet.
- _Active model_ — last `model.selected` fact (Monday's B8 had three competing sources;
  here there is exactly one, and it is in the log).
- _Flow run waterfall_ — all facts under a `traceId`, ordered by `seq`.
- _Schedule queue_ — `schedule.fired` facts without a terminal run fact.

Projections are registered definitions, one per concept — Monday's audit found three to four
diverging thread projections; Anvil allows one definition per projection and the log explorer
renders them.

The mechanism ships with the first definition, `unprocessed`: it collects facts of the
addressed types into `pending` until a handling fact — any fact whose payload carries a
string `handledFactId` — removes the entry. Each projection remembers `(name, lastSeq,
state)` in `projection_checkpoints`; `ProjectionRunnerService.advance` pages the log from
the remembered seq and folds forward, `rebuild` resets and folds from zero. The checkpoint
is written once per pass: a crash mid-pass leaves the old position and the next run redoes
the pass, because the fold is deterministic. Stored state that does not match the
projection's shape fails loudly rather than silently resetting.

## Guarantees

- **Append-only.** Facts are never updated or deleted in v1. Retention/compaction is out of
  scope but the schema does not prevent it later.
- **Order.** Total order by `seq`; `time` is metadata.
- **Crash safety.** WAL mode; a fact is either appended or absent — no torn writes.
- **Replay.** Because everything durable is a fact, any state (including flow runs) can be
  reconstructed by folding the log — this is what makes the revision pointers in
  `docs/flows.md` sufficient for reproduction.
