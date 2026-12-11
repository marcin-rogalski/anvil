import type {
  ExtensionDefinition,
  ExtensionManifest,
  FactTypeContribution,
  Flow,
  ToolDeclaration,
} from '@anvil/sdk';

/**
 * An extension's folder as the application sees it: the exact bytes an approval pins,
 * and the load itself — approval-verified, buffered, registered.
 */
export interface ExtensionFolderPort {
  read(input: ExtensionFolderInput): Promise<FolderRead | FolderReadRefusal>;
  load(input: ExtensionFolderInput): Promise<FolderLoadResult>;
  /** True when the extension was loaded and is now unloaded. */
  unload(extensionId: string): Promise<boolean>;
  getLoaded(extensionId: string): Promise<LoadedExtension | undefined>;
  listLoaded(): Promise<LoadedExtension[]>;
}

export interface ExtensionFolderInput {
  readonly extensionId: string;
  readonly directory: string;
}

export interface FolderRead {
  // Undefined when the manifest does not parse; the hashes still pin the bytes.
  readonly manifest: ExtensionManifest | undefined;
  readonly manifestHash: string;
  readonly contentHash: string;
}

export interface FolderReadRefusal {
  readonly reason: string;
}

export type FolderLoadResult =
  | {
      readonly status: 'loaded';
      readonly definition: ExtensionDefinition;
      readonly tools: readonly ToolDeclaration[];
    }
  | {
      readonly status: 'refused';
      readonly reason: string;
      // The underlying error where one exists, so a refusal is debuggable in the field.
      readonly detail?: string | undefined;
    };

export interface LoadedExtension {
  readonly extensionId: string;
  readonly directory: string;
  readonly definition: ExtensionDefinition;
  // The manifest's shipped flows; deactivation takes them offline with the extension.
  readonly flows: readonly Flow[];
  // The manifest's declared fact types; unload takes them out of the registry with it.
  readonly factTypes: readonly FactTypeContribution[];
  // The manifest's declared tools; the directory hears about them on the loaded fact.
  readonly tools: readonly ToolDeclaration[];
}
