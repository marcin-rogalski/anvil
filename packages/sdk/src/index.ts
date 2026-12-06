/** Type-only placeholder: file-based extensions and their approving loader arrive in epic 10. */
export interface ExtensionDefinition {
  readonly id: string;
}

export declare function defineExtension<T extends ExtensionDefinition>(definition: T): T;

export * from './Capability';
export * from './CapabilityBus';
export * from './CapabilityStreams';
export * from './CallContext';
export * from './Flow';
