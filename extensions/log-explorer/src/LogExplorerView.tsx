import { useEffect, useState } from 'react';
import {
  buildTraceTree,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  Spinner,
  Table,
  Tag,
  TraceWaterfall,
} from '@anvil/ui';
import type { FactDto } from '@anvil/sdk';
import { useFacts } from '@anvil/sdk/react';
import type { FactQuery } from '@anvil/sdk/react';
import { FactDetails } from './FactDetails';
import './logExplorer.css';

interface Filters {
  type: string;
  source: string;
  traceId: string;
  from: string;
  to: string;
}

const emptyFilters: Filters = { type: '', source: '', traceId: '', from: '', to: '' };

function toIso(value: string): string | undefined {
  if (value === '') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function toQuery(filters: Filters): FactQuery {
  const query: FactQuery = {};
  if (filters.type.trim() !== '') query.types = [filters.type.trim()];
  if (filters.source.trim() !== '') query.sources = [filters.source.trim()];
  if (filters.traceId.trim() !== '') query.traceId = filters.traceId.trim();
  const from = toIso(filters.from);
  if (from !== undefined) query.from = from;
  const to = toIso(filters.to);
  if (to !== undefined) query.to = to;
  return query;
}

export function LogExplorerView() {
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [applied, setApplied] = useState<FactQuery>(() => toQuery(emptyFilters));
  const [selected, setSelected] = useState<FactDto | undefined>(undefined);

  useEffect(() => {
    const timer = setTimeout(() => setApplied(toQuery(filters)), 300);
    return () => clearTimeout(timer);
  }, [filters]);

  const { facts, hasMore, loading, error, loadMore, retry } = useFacts(applied);
  const waterfallMode = applied.traceId !== undefined;
  const tree = waterfallMode ? buildTraceTree(facts) : [];

  const columns = [
    { header: 'Seq', render: (fact: FactDto) => fact.seq, align: 'right' as const },
    {
      header: 'Time',
      render: (fact: FactDto) => {
        const [date, time] = fact.time.split('T');
        return (
          <span className="log-time-cell log-mono" title={fact.time}>
            <span>{date}</span>
            {time !== undefined ? <span>{time}</span> : null}
          </span>
        );
      },
    },
    {
      header: 'Type',
      render: (fact: FactDto) =>
        fact.priority === 'critical' ? (
          <Tag tone="danger">{fact.type}</Tag>
        ) : (
          <span className="log-type-cell log-mono" title={fact.type}>
            {fact.type}
          </span>
        ),
    },
    { header: 'Source', render: (fact: FactDto) => fact.source },
    {
      header: 'Trace',
      render: (fact: FactDto) => (
        <button
          type="button"
          className="log-trace-link"
          title={fact.traceId}
          onClick={(event) => {
            event.stopPropagation();
            setFilters((current) => ({ ...current, traceId: fact.traceId }));
          }}
        >
          {fact.traceId}
        </button>
      ),
    },
  ];

  return (
    <section className="log-explorer">
      <div className="log-filters">
        <Input
          label="Type"
          value={filters.type}
          onChange={(type) => setFilters((current) => ({ ...current, type }))}
          placeholder="e.g. sensor.* or sensor.temp"
        />
        <Input
          label="Source"
          value={filters.source}
          onChange={(source) => setFilters((current) => ({ ...current, source }))}
          placeholder="e.g. webhook"
        />
        <Input
          label="Trace"
          value={filters.traceId}
          onChange={(traceId) => setFilters((current) => ({ ...current, traceId }))}
          placeholder="trace id"
        />
        <Input
          label="From"
          type="datetime-local"
          value={filters.from}
          onChange={(from) => setFilters((current) => ({ ...current, from }))}
        />
        <Input
          label="To"
          type="datetime-local"
          value={filters.to}
          onChange={(to) => setFilters((current) => ({ ...current, to }))}
        />
        <Button variant="ghost" onClick={() => setFilters(emptyFilters)}>
          Clear
        </Button>
      </div>
      {error !== undefined ? (
        <div className="log-state">
          <ErrorState title="The log could not be read" message={error} />
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : loading && facts.length === 0 ? (
        <div className="log-state">
          <Spinner label="Loading facts" />
        </div>
      ) : facts.length === 0 ? (
        <EmptyState
          title={waterfallMode ? 'No facts for this trace' : 'The log is empty'}
          hint={
            waterfallMode
              ? 'The trace filter matched no facts; clear it to browse the whole log.'
              : 'Facts appear as triggers and extensions record them.'
          }
        />
      ) : waterfallMode ? (
        <TraceWaterfall nodes={tree} onSelect={setSelected} />
      ) : (
        <Table
          columns={columns}
          rows={facts}
          rowKey={(fact) => fact.id}
          ariaLabel="Facts"
          onRowClick={setSelected}
        />
      )}
      {hasMore && error === undefined ? (
        <div className="log-more">
          <Button variant="secondary" loading={loading} onClick={loadMore}>
            Load more
          </Button>
        </div>
      ) : null}
      <Dialog
        open={selected !== undefined}
        onClose={() => setSelected(undefined)}
        title={selected?.type ?? 'Fact'}
        placement="side"
      >
        {selected === undefined ? null : <FactDetails fact={selected} />}
      </Dialog>
    </section>
  );
}
