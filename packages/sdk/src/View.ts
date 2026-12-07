import type { ComponentType, ReactNode } from 'react';
import { z } from 'zod';
import { NAMESPACED_ID_PATTERN } from './Capability';

// The manifest half of a view: everything the shell's menu needs to show an entry,
// and all an approved extension may declare without shipping renderer code.
export const viewContributionSchema = z.object({
  id: z.string().regex(NAMESPACED_ID_PATTERN),
  title: z.string().min(1),
  order: z.number().int(),
  menuIcon: z.string().min(1).optional(),
  region: z.enum(['workspace', 'inspector']).default('workspace'),
});

export type ViewContribution = z.infer<typeof viewContributionSchema>;

export interface ViewDefinition extends ViewContribution {
  readonly component: ComponentType;
  readonly sidebar?: ComponentType | undefined;
  readonly footer?: ReactNode | undefined;
}

export interface ViewDefinitionInput {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly menuIcon?: string | undefined;
  readonly region?: 'workspace' | 'inspector' | undefined;
  readonly component: ComponentType;
  readonly sidebar?: ComponentType | undefined;
  readonly footer?: ReactNode | undefined;
}

/**
 * A view an extension contributes to the shell: the manifest declares the menu entry,
 * the renderer bundle carries the component behind it.
 */
export function defineView(input: ViewDefinitionInput): ViewDefinition {
  const { id, title, order, menuIcon, region, component, sidebar, footer } = input;
  if (!NAMESPACED_ID_PATTERN.test(id)) {
    throw new Error(
      `view "${id}" has an invalid id: expected a namespaced lowercase id like "log.explorer"`,
    );
  }
  if (title.length === 0) {
    throw new Error(`view "${id}": title must not be empty`);
  }
  if (!Number.isInteger(order)) {
    throw new Error(`view "${id}": order must be an integer`);
  }
  if (menuIcon !== undefined && menuIcon.length === 0) {
    throw new Error(`view "${id}": menuIcon must not be empty`);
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
  return { id, title, order, menuIcon, region: region ?? 'workspace', component, sidebar, footer };
}
