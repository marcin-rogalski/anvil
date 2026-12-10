import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { defineExtension, extensionManifestSchema, SDK_API_CONTRACT } from '@anvil/sdk';
import type { ExtensionDefinition, ExtensionDefinitionInput, ExtensionManifest } from '@anvil/sdk';
import type { ApprovalStorePort } from '../../application/ports/adapters/ApprovalStorePort';
import type { CapabilityRegistryPort } from '../../application/ports/adapters/CapabilityRegistryPort';
import type { ToolRegistryPort } from '../../application/ports/adapters/ToolRegistryPort';
import type { FactTypeRegistry } from '../../domain/FactTypeRegistry';
import type {
  ExtensionFolderInput,
  ExtensionFolderPort,
  FolderLoadResult,
  FolderRead,
  FolderReadRefusal,
  LoadedExtension,
} from '../../application/ports/adapters/ExtensionFolderPort';

export class FilesystemExtensionFolder implements ExtensionFolderPort {
  static readonly #manifestFilename = 'anvil.extension.json';
  static readonly #moduleFilename = 'index.js';
  static #sdkHooksRegistered = false;

  readonly #approvals: ApprovalStorePort;
  readonly #capabilityRegistry: CapabilityRegistryPort;
  readonly #factTypeRegistry: FactTypeRegistry;
  readonly #toolRegistry: ToolRegistryPort;
  readonly #loaded = new Map<string, LoadedExtension>();

  constructor(deps: {
    approvals: ApprovalStorePort;
    capabilityRegistry: CapabilityRegistryPort;
    factTypeRegistry: FactTypeRegistry;
    toolRegistry: ToolRegistryPort;
  }) {
    this.#approvals = deps.approvals;
    this.#capabilityRegistry = deps.capabilityRegistry;
    this.#factTypeRegistry = deps.factTypeRegistry;
    this.#toolRegistry = deps.toolRegistry;
  }

  async read(input: ExtensionFolderInput): Promise<FolderRead | FolderReadRefusal> {
    const bytes = await this.#readFolder(input.directory);
    if (bytes === undefined) {
      return { reason: 'unreadable' };
    }
    return {
      manifest: this.#parseManifest(bytes.manifest),
      manifestHash: this.#hash(bytes.manifest),
      contentHash: this.#hash(bytes.module),
    };
  }

  async load(input: ExtensionFolderInput): Promise<FolderLoadResult> {
    const bytes = await this.#readFolder(input.directory);
    if (bytes === undefined) {
      return { status: 'refused', reason: 'unreadable' };
    }
    const manifest = this.#parseManifest(bytes.manifest);
    if (manifest === undefined) {
      return { status: 'refused', reason: 'manifestInvalid' };
    }
    if (manifest.id !== input.extensionId) {
      return { status: 'refused', reason: 'idMismatch' };
    }
    // The manifest decides what an extension contributes; a module without capabilities
    // is fine when the manifest declares views, flows, fact types or settings.
    const contributions = manifest.contributions;
    if (
      contributions.capabilities.length === 0 &&
      (contributions.views?.length ?? 0) === 0 &&
      (contributions.flows?.length ?? 0) === 0 &&
      (contributions.factTypes?.length ?? 0) === 0 &&
      (contributions.settings?.length ?? 0) === 0
    ) {
      return { status: 'refused', reason: 'noContributions' };
    }
    const manifestHash = this.#hash(bytes.manifest);
    const contentHash = this.#hash(bytes.module);
    const approval = await this.#approvals.get(input.extensionId);
    if (approval === undefined) {
      return { status: 'refused', reason: 'notApproved' };
    }
    if (approval.manifestHash !== manifestHash) {
      return { status: 'refused', reason: 'manifestChanged' };
    }
    if (approval.contentHash !== contentHash) {
      return { status: 'refused', reason: 'contentChanged' };
    }
    if (!this.#apiMatches(manifest.api)) {
      return { status: 'refused', reason: 'apiMismatch' };
    }
    let imported: unknown;
    try {
      FilesystemExtensionFolder.#registerSdkHooks();
      const moduleUrl = `data:text/javascript;base64,${bytes.module.toString('base64')}`;
      imported = (await import(moduleUrl)).default;
    } catch (error) {
      return {
        status: 'refused',
        reason: 'importFailed',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
    let definition: ExtensionDefinition;
    try {
      definition = defineExtension(imported as ExtensionDefinitionInput);
    } catch {
      return { status: 'refused', reason: 'moduleInvalid' };
    }
    if (definition.id !== input.extensionId) {
      return { status: 'refused', reason: 'idMismatch' };
    }
    const declared = manifest.contributions.capabilities;
    const provided = definition.capabilities.map((capability) => capability.descriptor.id);
    if (provided.length !== declared.length || provided.some((id) => !declared.includes(id))) {
      return { status: 'refused', reason: 'capabilityMismatch' };
    }
    const granted = manifest.permissions ?? [];
    for (const capability of definition.capabilities) {
      for (const permission of capability.descriptor.permissions) {
        if (!granted.includes(permission)) {
          return { status: 'refused', reason: 'permissionsExceeded' };
        }
      }
    }
    const declaredFactTypes = manifest.contributions.factTypes ?? [];
    for (const capability of definition.capabilities) {
      if (this.#capabilityRegistry.get(capability.descriptor.id) !== undefined) {
        return { status: 'refused', reason: 'duplicateCapability' };
      }
    }
    // Every refusal is checked before anything registers, so a refused load leaves the
    // registry exactly as it was.
    for (const contribution of declaredFactTypes) {
      if (this.#factTypeRegistry.get(contribution.type) !== undefined) {
        return { status: 'refused', reason: 'duplicateFactType' };
      }
    }
    for (const capability of definition.capabilities) {
      this.#capabilityRegistry.register({ ...capability, extensionId: input.extensionId });
    }
    for (const contribution of declaredFactTypes) {
      this.#factTypeRegistry.register({
        type: contribution.type,
        description: contribution.description,
        defaultPriority: contribution.defaultPriority ?? 'normal',
      });
    }
    const declaredTools = manifest.contributions.tools ?? [];
    this.#loaded.set(input.extensionId, {
      extensionId: input.extensionId,
      directory: input.directory,
      definition,
      flows: manifest.contributions.flows ?? [],
      factTypes: declaredFactTypes,
      tools: declaredTools,
    });
    return { status: 'loaded', definition, tools: declaredTools };
  }

  async unload(extensionId: string): Promise<boolean> {
    const loaded = this.#loaded.get(extensionId);
    if (loaded === undefined) {
      return false;
    }
    for (const capability of loaded.definition.capabilities) {
      this.#capabilityRegistry.unregister(capability.descriptor.id);
    }
    for (const contribution of loaded.factTypes) {
      this.#factTypeRegistry.unregister(contribution.type);
    }
    // Tools are contributed at runtime, so unload withdraws by owner, not by a declared list.
    this.#toolRegistry.unregisterForExtension(extensionId);
    this.#loaded.delete(extensionId);
    return true;
  }

  async getLoaded(extensionId: string): Promise<LoadedExtension | undefined> {
    return this.#loaded.get(extensionId);
  }

  async listLoaded(): Promise<LoadedExtension[]> {
    return [...this.#loaded.values()];
  }

  async #readFolder(directory: string): Promise<{ manifest: Buffer; module: Buffer } | undefined> {
    try {
      const [manifestBytes, moduleBytes] = await Promise.all([
        readFile(join(directory, FilesystemExtensionFolder.#manifestFilename)),
        readFile(join(directory, FilesystemExtensionFolder.#moduleFilename)),
      ]);
      return { manifest: manifestBytes, module: moduleBytes };
    } catch {
      return undefined;
    }
  }

  #parseManifest(bytes: Buffer): ExtensionManifest | undefined {
    let json: unknown;
    try {
      json = JSON.parse(bytes.toString('utf8'));
    } catch {
      return undefined;
    }
    const parsed = extensionManifestSchema.safeParse(json);
    return parsed.success ? parsed.data : undefined;
  }

  #apiMatches(range: string): boolean {
    // Both ranges are "^N" (schema-validated); v1 compares the majors.
    return range.slice(1) === SDK_API_CONTRACT.slice(1);
  }

  #hash(bytes: Buffer): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  static #registerSdkHooks(): void {
    if (FilesystemExtensionFolder.#sdkHooksRegistered) {
      return;
    }
    FilesystemExtensionFolder.#sdkHooksRegistered = true;
    // The module arrives as buffered bytes at a data: URL, which has no directory to
    // resolve from; these hooks point its imports at the host's sdk instead.
    const sdkUrl = import.meta.resolve('@anvil/sdk');
    const sdkDirectory = sdkUrl.slice(0, sdkUrl.lastIndexOf('/') + 1);
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === '@anvil/sdk') {
          return { url: sdkUrl, shortCircuit: true };
        }
        if (
          specifier.startsWith('./') &&
          context.parentURL?.startsWith(sdkDirectory) &&
          !specifier.endsWith('.ts')
        ) {
          return nextResolve(`${specifier}.ts`, context);
        }
        return nextResolve(specifier, context);
      },
    });
  }
}
