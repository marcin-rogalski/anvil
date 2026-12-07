import type { ComponentType, ReactNode } from 'react';
import { z } from 'zod';
import { NAMESPACED_ID_PATTERN } from './Capability';

/** The system icons a view may name; the shell draws them, so every theme stays consistent. */
export const VIEW_ICON_NAMES = [
  'alert',
  'blocks',
  'chat',
  'flow',
  'gear',
  'log',
  'pulse',
  'search',
  'shield',
  'webhook',
] as const;

export type ViewIconName = (typeof VIEW_ICON_NAMES)[number];

// The manifest half of a view: everything the shell needs to show its tab or drawer entry,
// and all an approved extension may declare without shipping renderer code.
export const viewContributionSchema = z.object({
  id: z.string().regex(NAMESPACED_ID_PATTERN),
  title: z.string().min(1),
  order: z.number().int(),
  icon: z.enum(VIEW_ICON_NAMES).optional(),
  region: z.enum(['workspace', 'inspector']).default('workspace'),
});

export type ViewContribution = z.infer<typeof viewContributionSchema>;

// The manifest half of a settings section: what the shell's sidebar needs to list the
// entry, before any renderer code is bundled or loaded.
export const settingsContributionSchema = z.object({
  id: z.string().regex(NAMESPACED_ID_PATTERN),
  title: z.string().min(1),
  order: z.number().int(),
  icon: z.enum(VIEW_ICON_NAMES).optional(),
});

export type SettingsContribution = z.infer<typeof settingsContributionSchema>;

export interface ViewSettings {
  readonly id: string;
  readonly component: ComponentType;
}

/** The renderer half of a view; its label and placement come from the manifest contribution. */
export interface ViewDefinition {
  readonly id: string;
  readonly component: ComponentType;
  readonly sidebar?: ComponentType | undefined;
  readonly footer?: ReactNode | undefined;
  readonly settings?: ViewSettings | undefined;
}

/**
 * A view's component, which the renderer bundles from the extension's `./view` entry. The
 * `id` pairs it with the manifest contribution of the same id.
 */
export function defineView(input: ViewDefinition): ViewDefinition {
  const { id, component, sidebar, footer, settings } = input;
  if (!NAMESPACED_ID_PATTERN.test(id)) {
    throw new Error(
      `view "${id}" has an invalid id: expected a namespaced lowercase id like "log.explorer"`,
    );
  }
  const isComponent =
    typeof component === 'function' || (typeof component === 'object' && component !== null);
  if (!isComponent) {
    throw new Error(`view "${id}": component must be a React component`);
  }
  if (sidebar !== undefined) {
    const isSidebar =
      typeof sidebar === 'function' || (typeof sidebar === 'object' && sidebar !== null);
    if (!isSidebar) {
      throw new Error(`view "${id}": sidebar must be a React component`);
    }
  }
  if (settings !== undefined) {
    if (!NAMESPACED_ID_PATTERN.test(settings.id)) {
      throw new Error(
        `view "${id}" has a settings id that is invalid: expected a namespaced lowercase id like "log.explorer.settings"`,
      );
    }
    const isSettingsComponent =
      typeof settings.component === 'function' ||
      (typeof settings.component === 'object' && settings.component !== null);
    if (!isSettingsComponent) {
      throw new Error(`view "${id}": settings component must be a React component`);
    }
  }
  return { id, component, sidebar, footer, settings };
}
