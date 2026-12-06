/** Type-only placeholder: there is no runtime behind it until epic 07 lands the extension engine. */
export interface ExtensionDefinition {
  readonly id: string;
}

export declare function defineExtension<T extends ExtensionDefinition>(definition: T): T;

export * from './Capability';
export * from './CapabilityBus';
export * from './CapabilityStreams';
export * from './CallContext';
