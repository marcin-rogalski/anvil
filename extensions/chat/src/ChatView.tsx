import { useEffect, useState } from 'react';
import { getIpcClient, z } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import { Button, EmptyState, ErrorState, Select, Spinner, Tag, Textarea } from '@anvil/ui';
import { applyTurn, initialTurn, turnEventOf, type TurnState } from './turnTracking';
import { listThreads } from './threadList';
import { CHAT_MESSAGE_TYPES, toMessages } from './threadMessages';
import { getActiveThreadId, useChosenThreadId } from './threadSelection';
import './chat.css';

const profileSchema = z.object({
  model: z.string(),
  modelRef: z.string(),
  contextWindow: z.number(),
  capabilities: z.array(z.string()),
  preferences: z.object({}),
});

const modelListSchema = z.object({ models: z.array(profileSchema) });

type Profile = z.infer<typeof profileSchema>;

function toFailureText(error: string | undefined, reason: string | undefined): string {
  return error ?? reason ?? 'the call failed';
}

export function ChatView() {
  const [draft, setDraft] = useState('');
  const [profiles, setProfiles] = useState<readonly Profile[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | undefined>(undefined);
  const [selectedModel, setSelectedModel] = useState('');
  const [selected, setSelected] = useState<Profile | undefined>(undefined);
  const [turn, setTurn] = useState<TurnState>(initialTurn);
  // Undefined while the turn came from elsewhere: then it shows in whichever thread is open.
  const [turnThreadId, setTurnThreadId] = useState<string | undefined>(undefined);
  const [actionError, setActionError] = useState<string | undefined>(undefined);

  const {
    facts,
    loading: factsLoading,
    error: factsError,
  } = useFacts({ types: CHAT_MESSAGE_TYPES });
  const threadId = getActiveThreadId(useChosenThreadId(), listThreads(facts));
  const messages = toMessages(facts, threadId);

  useEffect(() => {
    const client = getIpcClient();
    void (async () => {
      try {
        const listed = await client.invoke('capabilities.invoke', {
          capabilityId: 'provider.listModels',
          input: {},
        });
        if (listed.status !== 'invoked') {
          setModelsError(toFailureText(listed.error, listed.reason));
          return;
        }
        const parsed = modelListSchema.safeParse(listed.output);
        if (!parsed.success) {
          setModelsError('the provider answered a shape this view does not know');
          return;
        }
        setProfiles(parsed.data.models);
        // The dropdown must agree with the log's source of truth: the last recorded
        // choice comes back when the provider still serves that model.
        const recorded = await client.invoke('facts.list', {
          types: ['model.selected'],
          limit: 500,
        });
        const last = recorded.facts.at(-1);
        const restored = last === undefined ? undefined : profileSchema.safeParse(last.payload);
        if (
          restored?.success === true &&
          parsed.data.models.some((profile) => profile.model === restored.data.model)
        ) {
          setSelected(restored.data);
          setSelectedModel(restored.data.model);
        }
      } catch (cause: unknown) {
        setModelsError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setModelsLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const client = getIpcClient();
    const stopFacts = client.on('facts.appended', ({ fact }) => {
      const event = turnEventOf(fact);
      if (event !== undefined) {
        setTurn((current) => applyTurn(current, event));
      }
    });
    const stopChunks = client.on('streams.chunk', ({ streamId, chunks }) => {
      setTurn((current) => applyTurn(current, { kind: 'chunks', streamId, text: chunks.join('') }));
    });
    return () => {
      stopFacts();
      stopChunks();
    };
  }, []);

  // Attach while the turn streams; the streamId clearing on a terminal fact runs the
  // cleanup, so a finished stream is detached.
  useEffect(() => {
    const streamId = turn.streamId;
    if (streamId === undefined) return;
    void getIpcClient().invoke('streams.attach', { streamId });
    return () => {
      void getIpcClient().invoke('streams.detach', { streamId });
    };
  }, [turn.streamId]);

  const chooseModel = async (model: string) => {
    const client = getIpcClient();
    const described = await client.invoke('capabilities.invoke', {
      capabilityId: 'provider.describeModel',
      input: { model },
    });
    if (described.status !== 'invoked') {
      setActionError(toFailureText(described.error, described.reason));
      return;
    }
    const parsed = profileSchema.safeParse(described.output);
    if (!parsed.success) {
      setActionError('the provider answered a shape this view does not know');
      return;
    }
    setSelectedModel(model);
    setSelected(parsed.data);
    const recorded = await client.invoke('facts.record', {
      type: 'model.selected',
      payload: parsed.data,
      traceId: crypto.randomUUID(),
    });
    if (recorded.status !== 'recorded') {
      setActionError(`the model choice was not recorded: ${recorded.reason ?? 'unknown'}`);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (text === '' || selected === undefined || turn.active) return;
    setActionError(undefined);
    // The turn opens before the record lands: the run's facts can arrive the moment the
    // prompt is in the log, and an idle turn would drop them.
    setTurn({ ...initialTurn(), active: true });
    setTurnThreadId(threadId);
    const result = await getIpcClient().invoke('facts.record', {
      type: 'chat.prompt',
      payload: { text, threadId, modelRef: selected.modelRef },
      traceId: crypto.randomUUID(),
    });
    if (result.status !== 'recorded') {
      setTurn(initialTurn());
      setActionError(`the prompt was not recorded: ${result.reason ?? 'unknown'}`);
      return;
    }
    setDraft('');
  };

  const stop = () => {
    if (turn.runId === undefined) return;
    void getIpcClient().invoke('flows.cancel', {
      runId: turn.runId,
      reason: 'stopped from the chat view',
    });
  };

  const isTurnHere = turnThreadId === undefined || turnThreadId === threadId;
  const showBubble =
    isTurnHere && (turn.active || (turn.outcome !== undefined && turn.outcome !== 'completed'));
  const canSend = draft.trim() !== '' && selected !== undefined && !turn.active;

  return (
    <section className="chat-view">
      <h2 className="chat-title">Chat</h2>
      <header className="chat-header">
        <Select
          label="Model"
          value={selectedModel}
          onChange={(model) => void chooseModel(model)}
          options={profiles.map((profile) => ({ value: profile.model, label: profile.model }))}
          placeholder={modelsLoading ? 'Loading models…' : 'Choose a model'}
          disabled={modelsLoading}
        />
        <Button
          variant="secondary"
          onClick={stop}
          disabled={!turn.active || turn.runId === undefined}
        >
          Stop
        </Button>
      </header>
      {modelsError !== undefined ? (
        <ErrorState title="The provider could not be reached" message={modelsError} />
      ) : null}
      {factsError !== undefined ? (
        <ErrorState title="The thread could not be read" message={factsError} />
      ) : (
        <div className="chat-messages" role="log" aria-label="Messages">
          {factsLoading && messages.length === 0 ? (
            <Spinner label="Loading messages" />
          ) : messages.length === 0 && !showBubble ? (
            <EmptyState
              title="No messages yet"
              hint="Choose a model and write the first message."
            />
          ) : (
            messages.map((message) => (
              <div key={message.id} className={`chat-message chat-${message.role}`}>
                <p className="chat-text">{message.text}</p>
                <time className="chat-time" dateTime={message.time}>
                  {message.time}
                </time>
              </div>
            ))
          )}
          {showBubble ? (
            <div className="chat-message chat-assistant">
              {turn.text === '' ? (
                <Spinner label="Thinking" />
              ) : (
                <p className="chat-text">{turn.text}</p>
              )}
              {turn.outcome === 'aborted' ? <Tag tone="neutral">stopped</Tag> : null}
              {turn.outcome === 'failed' ? <Tag tone="danger">failed</Tag> : null}
              {turn.error !== undefined ? <p className="chat-failure">{turn.error}</p> : null}
            </div>
          ) : null}
        </div>
      )}
      {actionError !== undefined ? <p className="chat-failure">{actionError}</p> : null}
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Textarea
          label="Message"
          value={draft}
          onChange={setDraft}
          placeholder="Write a message…"
          rows={2}
        />
        <Button type="submit" disabled={!canSend}>
          Send
        </Button>
      </form>
    </section>
  );
}
