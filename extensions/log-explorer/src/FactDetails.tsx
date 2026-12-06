import type { FactDto } from '@anvil/sdk';

interface FactDetailsProps {
  fact: FactDto;
}

export function FactDetails({ fact }: FactDetailsProps) {
  const payloadText = JSON.stringify(fact.payload, null, 2) ?? String(fact.payload);
  return (
    <dl className="fact-details">
      <dt>Seq</dt>
      <dd>{fact.seq}</dd>
      <dt>Time</dt>
      <dd className="fact-details-mono">{fact.time}</dd>
      <dt>Type</dt>
      <dd className="fact-details-mono">{fact.type}</dd>
      <dt>Source</dt>
      <dd>{fact.source}</dd>
      <dt>Trace</dt>
      <dd className="fact-details-mono">{fact.traceId}</dd>
      {fact.spanId === undefined ? null : (
        <>
          <dt>Span</dt>
          <dd className="fact-details-mono">{fact.spanId}</dd>
        </>
      )}
      {fact.parentSpanId === undefined ? null : (
        <>
          <dt>Parent span</dt>
          <dd className="fact-details-mono">{fact.parentSpanId}</dd>
        </>
      )}
      {fact.priority === undefined ? null : (
        <>
          <dt>Priority</dt>
          <dd>{fact.priority}</dd>
        </>
      )}
      <dt>Payload</dt>
      <dd>
        <pre className="fact-details-payload">{payloadText}</pre>
      </dd>
    </dl>
  );
}
