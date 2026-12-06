/**
 * The approval registry: which extension bytes are approved to load, hash-pinned. The
 * registry lives outside the extension folder, so editing a folder cannot forge approval.
 */
export interface ApprovalStorePort {
  get(extensionId: string): Promise<ApprovalRecord | undefined>;
  save(record: ApprovalRecord): Promise<void>;
  revoke(extensionId: string): Promise<void>;
}

export interface ApprovalRecord {
  readonly extensionId: string;
  readonly contentHash: string;
  readonly manifestHash: string;
  readonly approvedAt: string;
}
