import { z } from 'zod';
import type { ZodType } from 'zod';
import { isZodSchema, NAMESPACED_ID_PATTERN, PERMISSION_TOKENS } from './Capability';
import type { PermissionToken, RegisteredCapability } from './Capability';
import { flowSchema } from './Flow';
import { settingsContributionSchema, viewContributionSchema } from './View';

// The api contract range this sdk implements; an extension's `api` must satisfy it.
export const SDK_API_CONTRACT = '^1';

const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-.]+)?(?:\+[0-9A-Za-z-.]+)?$/;
const API_RANGE_PATTERN = /^\^\d+$/;

export interface ExtensionDefinitionInput {
  readonly id: string;
  readonly version: string;
  readonly api: string;
  readonly permissions?: readonly PermissionToken[] | undefined;
  readonly settings?: ZodType | undefined;
  readonly capabilities: readonly RegisteredCapability[];
}

export interface ExtensionDefinition {
  readonly id: string;
  readonly version: string;
  readonly api: string;
  readonly permissions: readonly PermissionToken[];
  readonly settings: ZodType | undefined;
  readonly capabilities: readonly RegisteredCapability[];
}

/**
 * What an extension module default-exports. Validated here so a bad definition is a
 * refused load, never a half-registered extension.
 */
export function defineExtension(definition: ExtensionDefinitionInput): ExtensionDefinition {
  const { id, version, api, permissions = [], settings, capabilities } = definition;
  if (!NAMESPACED_ID_PATTERN.test(id)) {
    throw new Error(
      `extension "${id}" has an invalid id: expected a namespaced lowercase id like "anvil.chat-ui"`,
    );
  }
  if (!SEMVER_PATTERN.test(version)) {
    throw new Error(`extension "${id}": version "${version}" is not semver`);
  }
  if (!API_RANGE_PATTERN.test(api)) {
    throw new Error(`extension "${id}": api "${api}" must be a caret range like "^1"`);
  }
  for (const permission of permissions) {
    if (!PERMISSION_TOKENS.includes(permission)) {
      throw new Error(`extension "${id}": unknown permission "${permission}"`);
    }
  }
  if (settings !== undefined && !isZodSchema(settings)) {
    throw new Error(`extension "${id}": settings must be a zod schema`);
  }
  for (const capability of capabilities) {
    if (typeof capability.run !== 'function' || typeof capability.descriptor.id !== 'string') {
      throw new Error(`extension "${id}": every capability must come from defineCapability`);
    }
  }
  return { id, version, api, permissions, settings, capabilities };
}

const factTypeContributionSchema = z.object({
  type: z.string().regex(NAMESPACED_ID_PATTERN),
  description: z.string().min(1),
  defaultPriority: z.enum(['critical', 'normal', 'low']).optional(),
});

/** A fact type an extension declares in its manifest; the runtime registers it on load. */
export type FactTypeContribution = z.infer<typeof factTypeContributionSchema>;

/**
 * A tool an extension declares in its manifest: the name a call resolves by, the
 * capability that runs it, and the trust class the directory gates it under.
 */
export const toolDeclarationSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  capabilityId: z.string().min(1),
  extras: z.record(z.string(), z.unknown()).optional(),
  trustClass: z.enum(['free', 'gated']),
});

/** The manifest's declarative half of a tool; the directory holds it as a contribution. */
export type ToolDeclaration = z.infer<typeof toolDeclarationSchema>;

/**
 * The manifest JSON a discovery pass parses before any code loads: the declarative half
 * of an extension. The module behind it carries the code (capabilities, settings schema).
 */
export const extensionManifestSchema = z.object({
  id: z.string().regex(NAMESPACED_ID_PATTERN),
  version: z.string().regex(SEMVER_PATTERN),
  api: z.string().regex(API_RANGE_PATTERN),
  permissions: z.array(z.enum(PERMISSION_TOKENS)).optional(),
  contributions: z.object({
    capabilities: z.array(z.string().min(1)),
    views: z.array(viewContributionSchema).optional(),
    settings: z.array(settingsContributionSchema).optional(),
    flows: z.array(flowSchema).optional(),
    factTypes: z.array(factTypeContributionSchema).optional(),
    tools: z.array(toolDeclarationSchema).optional(),
  }),
});

export type ExtensionManifest = z.infer<typeof extensionManifestSchema>;
