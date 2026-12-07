import { useCallback, useEffect, useRef, useState } from 'react';
import { getIpcClient } from './Ipc';
import type { FactDto, IpcRequest } from './Ipc';

export interface FactQuery {
  types?: readonly string[] | undefined;
  sources?: readonly string[] | undefined;
  traceId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface FactsState {
  facts: readonly FactDto[];
  hasMore: boolean;
  loading: boolean;
  error: string | undefined;
  loadMore: () => void;
  retry: () => void;
}

type FactsListRequest = IpcRequest<'facts.list'>;

// The client-side mirror of SqliteEventLog's filter semantics, so a pushed fact is
// only appended when the log itself would have returned it for the same query.
function matchesQuery(fact: FactDto, query: FactQuery): boolean {
  if (
    query.types !== undefined &&
    !query.types.some((pattern) =>
      pattern.endsWith('*') ? fact.type.startsWith(pattern.slice(0, -1)) : fact.type === pattern,
    )
  ) {
    return false;
  }
  if (query.sources !== undefined && !query.sources.includes(fact.source)) {
    return false;
  }
  if (query.traceId !== undefined && fact.traceId !== query.traceId) {
    return false;
  }
  if (query.from !== undefined && fact.time < query.from) {
    return false;
  }
  if (query.to !== undefined && fact.time > query.to) {
    return false;
  }
  return true;
}

function toListRequest(query: FactQuery, after: number | undefined): FactsListRequest {
  const request: FactsListRequest = {};
  if (query.types !== undefined) request.types = [...query.types];
  if (query.sources !== undefined) request.sources = [...query.sources];
  if (query.traceId !== undefined) request.traceId = query.traceId;
  if (query.from !== undefined) request.from = query.from;
  if (query.to !== undefined) request.to = query.to;
  if (after !== undefined) request.after = after;
  return request;
}

function lastSeqOf(facts: readonly FactDto[]): number {
  let last = 0;
  for (const fact of facts) {
    if (fact.seq > last) last = fact.seq;
  }
  return last;
}

/** Pages the fact log over IPC and appends pushed facts while the view sits at the tail. */
export function useFacts(query: FactQuery): FactsState {
  const queryKey = JSON.stringify(query);
  const [facts, setFacts] = useState<readonly FactDto[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);

  const cursorRef = useRef(0);
  const seenRef = useRef<Set<string>>(new Set());
  const requestIdRef = useRef(0);
  const atTailRef = useRef(false);
  // A fact pushed while a page is in flight may have missed the page's read.
  const pushedInFlightRef = useRef<FactDto[] | undefined>(undefined);

  const startRequest = (): number => {
    atTailRef.current = false;
    pushedInFlightRef.current = [];
    return ++requestIdRef.current;
  };

  const settleRequest = (hasMorePages: boolean): FactDto[] => {
    const pushed = pushedInFlightRef.current ?? [];
    pushedInFlightRef.current = undefined;
    atTailRef.current = !hasMorePages;
    if (hasMorePages) return [];
    const missed = pushed.filter((fact) => !seenRef.current.has(fact.id));
    for (const fact of missed) seenRef.current.add(fact.id);
    cursorRef.current = Math.max(cursorRef.current, lastSeqOf(missed));
    return missed;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKey covers every field of query; depending on the object itself would refetch on every render
  useEffect(() => {
    const requestId = startRequest();
    setLoading(true);
    setError(undefined);
    getIpcClient()
      .invoke('facts.list', toListRequest(query, undefined))
      .then((response) => {
        if (requestId !== requestIdRef.current) return;
        seenRef.current = new Set(response.facts.map((fact) => fact.id));
        cursorRef.current = lastSeqOf(response.facts);
        const missed = settleRequest(response.hasMore);
        setFacts([...response.facts, ...missed]);
        setHasMore(response.hasMore);
      })
      .catch((cause: unknown) => {
        if (requestId !== requestIdRef.current) return;
        settleRequest(true);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (requestId !== requestIdRef.current) return;
        setLoading(false);
      });
  }, [queryKey, reloadKey]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKey covers every field of query
  useEffect(() => {
    return getIpcClient().on('facts.appended', ({ fact }) => {
      if (seenRef.current.has(fact.id) || !matchesQuery(fact, query)) return;
      if (!atTailRef.current) {
        pushedInFlightRef.current?.push(fact);
        return;
      }
      seenRef.current.add(fact.id);
      setFacts((current) => [...current, fact]);
      cursorRef.current = Math.max(cursorRef.current, fact.seq);
    });
  }, [queryKey]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: queryKey covers every field of query
  const loadMore = useCallback(() => {
    const requestId = startRequest();
    setLoading(true);
    const after = cursorRef.current;
    getIpcClient()
      .invoke('facts.list', toListRequest(query, after))
      .then((response) => {
        if (requestId !== requestIdRef.current) return;
        const fresh = response.facts.filter((fact) => !seenRef.current.has(fact.id));
        for (const fact of fresh) seenRef.current.add(fact.id);
        cursorRef.current = Math.max(cursorRef.current, lastSeqOf(response.facts));
        const missed = settleRequest(response.hasMore);
        setFacts((current) => [...current, ...fresh, ...missed]);
        setHasMore(response.hasMore);
      })
      .catch((cause: unknown) => {
        if (requestId !== requestIdRef.current) return;
        settleRequest(true);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (requestId !== requestIdRef.current) return;
        setLoading(false);
      });
  }, [queryKey]);

  const retry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return { facts, hasMore, loading, error, loadMore, retry };
}
