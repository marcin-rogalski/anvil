# Epic 13 — Design system & form engine

**Phase**: D — surfaces
**Depends on**: 02
**Delivers**: the visual foundation, working in full: three-layer tokens, base components,
the WCAG contrast gate over every pair, and the schema→form renderer that turns any zod
schema into design-system forms — the mechanism extension settings (epic 14), node params
(epic 17), and trigger editors all reuse. Doc: `docs/ui-shell.md`.

## Tasks

- [x] `packages/ui`: tokens in three layers — `primitives.css` (raw palette/spacing/typography
      scale), `semantic.css` (named roles: surface, text, accent, border, state colors —
      light + dark + high-contrast), `component.css` (component-level bindings); screens and
      components consume **semantic only** (boundaries lint enforces)
- [x] Base components, each in its own folder with tests: Button (variants + states incl.
      disabled/loading), Input, Textarea, Select, Toggle, NumberField, Tag/Badge, Card,
      List/ListItem, Table, Tabs, Dialog/Sheet, Tooltip, Spinner/ProgressBar, EmptyState,
      ErrorState — the states a design system is judged by
- [x] Theme switching: light/dark/high-contrast via semantic token swap; no component reads
      primitives directly
- [x] Contrast gate: `.scripts/check-contrast.mjs` extended to the real token set — every
      semantic pair used by components, all three modes, WCAG 2.2 AA; fails CI (wired in
      epic 02, now with real content)
- [x] **Schema→form renderer**: `SchemaForm` component — walks a zod schema via
      `z.toJSONSchema()`, emits design-system controls per type (string/number/boolean/enum/
      url/date/nested object/array-of-scalars), supports groups (zod object nesting), labels + descriptions from `.describe()`, validation display (zod issues → field errors),
      secret fields (keychain-referenced values, never inline), and `ui:` hints escape hatch
      (widget, order, width) via a documented annotation convention
- [x] Form state management: controlled values, dirty tracking, submit/cancel, schema
      re-validation on change — the renderer is stateful but schema-driven; one
      `useSchemaForm` hook (the only `use`-prefixed export)
- [x] Gallery: `#gallery` route rendering every component in every state + three sample
      schemas rendered as forms (the visual-assessment surface, Monday's pattern)
- [x] Tests: component tests (jsdom + testing-library) for every component's states;
      SchemaForm matrix test — one schema exercising every supported type renders the right
      control and validation; contrast gate green on the real palette
- [x] Docs: `docs/ui-shell.md` — design-system section matches reality; document the
      `ui:` hint convention (it becomes a contract for extension authors)

## Acceptance

- The gallery renders every component and state; a human pass confirms the calm aesthetic
  (few badges, no noise) from the docs.
- Any zod schema of the supported shapes renders a working, validated form without
  per-schema UI code — proven by the matrix test.
- Contrast gate passes on all three modes over the real token set.
- Components import semantic tokens only (lint-proven); dark and high-contrast modes are
  real, not nominal.

## Deviations

- The plan puts "spacing/typography scale" in the primitives layer; they live in
  `semantic.css` instead. They are mode-independent design roles, not palette values, and a
  1:1 alias from primitives would be ceremony with a second name to keep in sync.
  Primitives hold the raw colour palette only.
- Every semantic colour role is an opaque hex so `.scripts/check-contrast.mjs` can compute
  all 12 pairs × 3 modes arithmetically. Glass translucency (the desktop-ux aesthetic's
  default) is deferred until a pair needs it; the gate fails loudly on a non-hex role rather
  than skipping it.
- Dark is the `:root` default (`:root, [data-theme="dark"]`); light and high-contrast
  override. The first paint is dark with no flash before `ThemeProvider`'s effect runs.
- High-contrast is real, not nominal: pure black and white (the one deliberate exception to
  the no-pure-black rule), 2px borders, a 3px focus ring, taller controls, a bigger toggle
  and a yellow focus colour distinct from the accent.
- `Sheet` is not a component: a side-placed `Dialog` (`placement="side"`) is the sheet.
  `Badge` is not a component either: a `Tag` with a tone is the badge use. Two names for one
  mechanism would drift.
- The button loading indicator is CSS-only (`::after` spinner reusing the `anvil-spin`
  keyframes); `Spinner` is a separate component for standalone busy states.
- `Tooltip` wraps its trigger in a `fieldset` (satisfies biome's `noStaticElementInteractions`
  and `useSemanticElements` without a suppression); screen-reader association is
  best-effort — `aria-describedby` while shown.
- Field labels are the prettified schema key (camelCase split, capitalised); descriptions
  and hints are the `.describe()` text. There is no label registry to keep in sync with the
  schema.
- The array-of-scalars editor is rows of controls plus remove (×) and "Add {label}"; the
  index key suppression is reasoned (controlled rows, identity-less items).
- A `secret` field renders a masked `type="password"` input; keychain resolution of the
  reference lands with epic 14's settings storage. The renderer holds the reference, never
  the value.
- `Tabs` are controlled only (no internal state); `Table` has no row-click in v1 — row
  interactivity belongs to the surface that owns the row semantics.
- `useSchemaForm` is the package's only `use`-prefixed export; `getDescribedBy` and `getIn`
  are plain helpers, not hooks, and `getFieldIds` stayed module-private once knip proved no
  caller needed it exported.
