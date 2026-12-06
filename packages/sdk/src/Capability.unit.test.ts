import { describe, expect, it } from 'vitest';
import { z, type ZodType } from 'zod';
import {
  defineCapability,
  type CapabilityDefinitionInput,
  type PermissionToken,
} from './Capability';

const input = z.object({ text: z.string() });
const output = z.object({ echoed: z.string() });

// The define-time checks guard callers TypeScript cannot catch; the shapes below are
// exactly the ones the generics reject at compile time.
function defineLoose(definition: Record<string, unknown>): void {
  defineCapability(definition as unknown as CapabilityDefinitionInput<ZodType, ZodType>);
}

describe('defineCapability', () => {
  it('registers the capability with its descriptor, run and declarations', () => {
    const capability = defineCapability({
      id: 'system.echo',
      description: 'Echoes the input back.',
      input,
      output,
      run: (received) => ({ echoed: received.text }),
    });

    expect(capability.descriptor).toMatchObject({
      id: 'system.echo',
      description: 'Echoes the input back.',
      permissions: [],
    });
    expect(capability.descriptor.inputSchema).toBe(input);
    expect(capability.descriptor.outputSchema).toBe(output);
    expect(capability.provides).toEqual([]);
    expect(capability.consumes).toEqual([]);
    expect(typeof capability.run).toBe('function');
  });

  it('keeps the declared permissions and declarations', () => {
    const capability = defineCapability({
      id: 'provider.chat',
      description: 'Streams a reply.',
      input,
      output,
      permissions: ['net.local'],
      provides: ['chat.reply'],
      consumes: ['session'],
      run: async () => ({ echoed: 'x' }),
    });

    expect(capability.descriptor.permissions).toEqual(['net.local']);
    expect(capability.provides).toEqual(['chat.reply']);
    expect(capability.consumes).toEqual(['session']);
  });

  it.each(['chat', 'Chat.room', 'provider.', 'no spaces.here', ''])('refuses the id "%s"', (id) => {
    expect(() =>
      defineCapability({ id, description: 'x', input, output, run: () => ({ echoed: 'x' }) }),
    ).toThrow(/invalid id/);
  });

  it('refuses non-zod schemas', () => {
    expect(() =>
      defineLoose({ id: 'system.x', description: 'x', input: {}, output, run: () => ({}) }),
    ).toThrow(/zod schemas/);
    expect(() =>
      defineLoose({ id: 'system.x', description: 'x', input, output: 'nope', run: () => ({}) }),
    ).toThrow(/zod schemas/);
  });

  it('refuses unknown permissions', () => {
    expect(() =>
      defineCapability({
        id: 'system.x',
        description: 'x',
        input,
        output,
        permissions: ['net.internet' as unknown as PermissionToken],
        run: () => ({ echoed: 'x' }),
      }),
    ).toThrow(/unknown permission/);
  });

  it('refuses a missing run', () => {
    expect(() =>
      defineCapability({
        id: 'system.x',
        description: 'x',
        input,
        output,
        run: undefined as unknown as () => { echoed: string },
      }),
    ).toThrow(/run must be a function/);
  });
});
