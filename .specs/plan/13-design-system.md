# Epic 13 — Design system & form engine

**Phase**: D — surfaces
**Depends on**: 02
**Delivers**: the visual foundation, working in full: three-layer tokens, base components,
the WCAG contrast gate over every pair, and the schema→form renderer that turns any zod
schema into design-system forms — the mechanism extension settings (epic 14), node params
(epic 17), and trigger editors all reuse. Doc: `docs/ui-shell.md`.

## Tasks

- [ ] `packages/ui`: tokens in three layers — `primitives.css` (raw palette/spacing/typography
      scale), `semantic.css` (named roles: surface, text, accent, border, state colors —
      light + dark + high-contrast), `component.css` (component-level bindings); screens and
      components consume **semantic only** (boundaries lint enforces)
- [ ] Base components, each in its own folder with tests: Button (variants + states incl.
      disabled/loading), Input, Textarea, Select, Toggle, NumberField, Tag/Badge, Card,
      List/ListItem, Table, Tabs, Dialog/Sheet, Tooltip, Spinner/ProgressBar, EmptyState,
      ErrorState — the states a design system is judged by
- [ ] Theme switching: light/dark/high-contrast via semantic token swap; no component reads
      primitives directly
- [ ] Contrast gate: `.scripts/check-contrast.mjs` extended to the real token set — every
      semantic pair used by components, all three modes, WCAG 2.2 AA; fails CI (wired in
      epic 02, now with real content)
- [ ] **Schema→form renderer**: `SchemaForm` component — walks a zod schema via
      `z.toJSONSchema()`, emits design-system controls per type (string/number/boolean/enum/
      url/date/nested object/array-of-scalars), supports groups (zod object nesting), labels
      + descriptions from `.describe()`, validation display (zod issues → field errors),
      secret fields (keychain-referenced values, never inline), and `ui:` hints escape hatch
      (widget, order, width) via a documented annotation convention
- [ ] Form state management: controlled values, dirty tracking, submit/cancel, schema
      re-validation on change — the renderer is stateful but schema-driven; one
      `useSchemaForm` hook (the only `use`-prefixed export)
- [ ] Gallery: `#gallery` route rendering every component in every state + three sample
      schemas rendered as forms (the visual-assessment surface, Monday's pattern)
- [ ] Tests: component tests (jsdom + testing-library) for every component's states;
      SchemaForm matrix test — one schema exercising every supported type renders the right
      control and validation; contrast gate green on the real palette
- [ ] Docs: `docs/ui-shell.md` — design-system section matches reality; document the
      `ui:` hint convention (it becomes a contract for extension authors)

## Acceptance

- The gallery renders every component and state; a human pass confirms the calm aesthetic
  (few badges, no noise) from the docs.
- Any zod schema of the supported shapes renders a working, validated form without
  per-schema UI code — proven by the matrix test.
- Contrast gate passes on all three modes over the real token set.
- Components import semantic tokens only (lint-proven); dark and high-contrast modes are
  real, not nominal.
