export interface BusFilter {
  readonly topic?: string | undefined;
  readonly types?: readonly string[] | undefined;
  readonly sources?: readonly string[] | undefined;
  readonly traceId?: string | undefined;
}

// One pattern rule for every type match in the system: a trailing * is a prefix, else exact.
export function matchesFactTypePattern(pattern: string, type: string): boolean {
  if (pattern.endsWith('*')) {
    return type.startsWith(pattern.slice(0, -1));
  }
  return pattern === type;
}
