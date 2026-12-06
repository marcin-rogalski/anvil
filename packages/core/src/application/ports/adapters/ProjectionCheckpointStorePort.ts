/** Where a projection stopped: the last seq it folded and the state it derived. */
export interface ProjectionCheckpointStorePort {
  find(name: string): Promise<ProjectionCheckpoint | undefined>;
  save(checkpoint: ProjectionCheckpoint): Promise<void>;
}

export interface ProjectionCheckpoint {
  readonly name: string;
  readonly lastSeq: number;
  readonly state: unknown;
}
