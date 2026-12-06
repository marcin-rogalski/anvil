# Naming

Two layers, two homes: `docs/glossary.md` pins _concepts_ (the nouns); this file pins
_identifiers_ (the molds). Every name follows a mold, so two authors naming one thing
pick the same name. A lint warning on a name means the name breaks a mold: fix the
name rather than silence it.

## Types

- `<Verb><Object>Usecase`: one business operation. Its port is `<Verb><Object>Port`,
  its one method `<verb><Object>`: `GetSellPriceForecastPort.getSellPriceForecast`.
  Never `execute`.
- `<Noun><Role>Port`: a driven port. Its adapter is `<Technology><Noun><Role>`:
  `UserStorePort` → `MongoUserStore`.
- `…Endpoint`, `…Cron`, `…Migration`, `…Middleware`, `…Dto`, `<Subject>Error`: the
  driving and infrastructure roles.
- `<Name>Service`: logic in `application/services` that several usecases share.
  `<Name>` says what it guards or decides: `EscalationGuardService`, `SellPricingService`.
- Domain types are named for what they are, from the glossary: `Tariff`, `Sampling`.

## Functions and methods

- Start with a verb. Mold: `<verb><Object>[<Preposition><Qualifier>]`:
  `getHourFromInstant`.
- British spelling: `normalise`, `analyse`, `serialise`.
- `use` starts a React hook and nothing else.
- A method drops the object when it is the receiver: `tariff.getPriceAt(at)`.
- Each preposition has one meaning: By = lookup key, From = the input it derives from,
  For = owner or scope, At = a moment, In = a unit or zone.
- These verbs are contracts:
  - `get` returns the value or throws, with no side effects. `find` may return undefined.
  - `list` returns a collection.
  - `fetch` calls a third party over the network.
  - `calculate` derives a value and is pure, maths included: `calculateMedian`.
  - `parse` turns text into a typed value and throws on bad input.
  - `is`, `has`, `can` return boolean and are pure.
  - `assert<Subject><Predicate>` returns void and throws when false:
    `assertWindowHasNotStarted`.
  - `record<Event>` reports an event or a metric: `recordConnectionLost`.
  - `create` builds a new instance. `save` and `delete` write to a store.
  - `to<Type>` converts the receiver, or its one argument. A static `from<Type>` builds
    from another type.
  - `with<Option>` sets an option on a builder and returns it: `withPublicAccess`.

## Values

- A noun phrase, qualifier first, unit last: `maxImportPowerKw`.
- Plural for a collection, singular for one value.
- A boolean reads as a statement: `isRevoked`, `hasCompleted`. Never negative.

## Forbidden as identifiers

Manager, Helper, Util, Provider, Resolver, Adapter, Repository, Data, Info. `Service`
only in `application/services`. "Provider", "agent", "chat" and "memory" are not Anvil
nouns at all (glossary, usage notes) — they are extensions built from capabilities.

## Review checklist

- [ ] Every domain noun used appears in `docs/glossary.md`, or is added there in the
      same change.
- [ ] Types match their role mold; a usecase port has exactly one method, named with
      the object verb.
- [ ] Driven adapters carry the technology prefix; driving adapters end in their role.
- [ ] Functions start with a contract verb; each preposition carries its one meaning.
- [ ] No forbidden identifier; no name that needs a comment to be understood — rename.

## Enforcement

No mechanical file-naming gate yet: Biome has no file-naming rule and no ESLint parser
reads TS 7 (ADR-0010). knip catches dead names, not misnamed ones. Review carries the
checklist above until a revisit trigger in ADR-0010 fires.
