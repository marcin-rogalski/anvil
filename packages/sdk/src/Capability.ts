import type { z, ZodType } from 'zod';

import type { CallContext } from './CallContext';

export const PERMISSION_TOKENS = ['net.local', 'log.emit'] as const;

export type PermissionToken = (typeof PERMISSION_TOKENS)[number];

export interface CapabilityDescriptor {
  readonly id: string;
  readonly description: string;
  readonly inputSchema: ZodType;
  readonly outputSchema: ZodType;
  readonly permissions: readonly PermissionToken[];
}

export type CapabilityRun = (input: unknown, ctx: CallContext) => unknown;

export interface RegisteredCapability {
  readonly descriptor: CapabilityDescriptor;
  readonly run: CapabilityRun;
  readonly provides: readonly string[];
  readonly consumes: readonly string[];
  /** The extension that registered it; a built-in capability carries none. */
  readonly extensionId?: string | undefined;
}

export interface CapabilityDefinitionInput<TInput extends ZodType, TOutput extends ZodType> {
  readonly id: string;
  readonly description: string;
  readonly input: TInput;
  readonly output: TOutput;
  readonly permissions?: readonly PermissionToken[] | undefined;
  readonly provides?: readonly string[] | undefined;
  readonly consumes?: readonly string[] | undefined;
  readonly run: (
    input: z.infer<TInput>,
    ctx: CallContext,
  ) => z.infer<TOutput> | Promise<z.infer<TOutput>>;
}

// A namespaced lowercase id — the shape capability ids, flow ids and fact types carry.
export const NAMESPACED_ID_PATTERN = /^[a-z][a-zA-Z0-9-]*(\.[a-z][a-zA-Z0-9-]*)+$/;

export function defineCapability<TInput extends ZodType, TOutput extends ZodType>(
  definition: CapabilityDefinitionInput<TInput, TOutput>,
): RegisteredCapability {
  const {
    id,
    description,
    input,
    output,
    permissions = [],
    provides = [],
    consumes = [],
    run,
  } = definition;
  if (!NAMESPACED_ID_PATTERN.test(id)) {
    throw new Error(
      `capability "${id}" has an invalid id: expected a namespaced lowercase id like "provider.chat"`,
    );
  }
  if (!isZodSchema(input) || !isZodSchema(output)) {
    throw new Error(`capability "${id}": input and output must be zod schemas`);
  }
  for (const permission of permissions) {
    if (!PERMISSION_TOKENS.includes(permission)) {
      throw new Error(`capability "${id}": unknown permission "${permission}"`);
    }
  }
  if (typeof run !== 'function') {
    throw new Error(`capability "${id}": run must be a function`);
  }
  return {
    descriptor: { id, description, inputSchema: input, outputSchema: output, permissions },
    run: (input: unknown, ctx: CallContext) => run(input as z.infer<TInput>, ctx),
    provides,
    consumes,
  };
}

// Duck-typed so schemas from another zod instance still pass; only parse/safeParse matter.
export function isZodSchema(schema: unknown): boolean {
  if (typeof schema !== 'object' || schema === null) {
    return false;
  }
  return (
    'parse' in schema &&
    'safeParse' in schema &&
    typeof schema.parse === 'function' &&
    typeof schema.safeParse === 'function'
  );
}
