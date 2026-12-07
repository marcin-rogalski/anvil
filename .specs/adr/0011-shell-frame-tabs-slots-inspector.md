# 0011. The shell frame: workspace tabs, per-surface slots, an inspector drawer

- Date: 2026-12-07
- Status: Accepted

## Context

The v1 shell renders one flat left sidebar of every view every extension contributes, with
Settings pinned at the bottom. As extensions accumulate, that list mixes the product's working
surfaces with the core's own introspection — log, approvals, flow designer — so the person
operates the engine instead of the product. The internals are not transparent: a foundation
that is meant to carry different products on top (an Orca-shaped workspace, a chat product)
forces its machinery into every product's primary navigation.

## Decision

The shell frame is system-owned and the surfaces plug into it:

- **Frame.** A header, a horizontal tab strip below it (the workspace menu), a left sidebar
  slot, a content slot, a footer slot, and an inspector drawer. The Settings gear is pinned at
  the strip's end and never scrolls away.
- **One surface contribution per view.** `{ id, menu: {label, icon}, content: React,
  sidebar?: React, footer?: chips, region }`. `region: workspace` places it in the tab strip;
  `region: inspector` parks it in the drawer. The shell mounts the active surface's sidebar,
  content and footer chips and never interprets any of them.
- **The sidebar stays, filled by the active surface.** Switching tabs swaps the sidebar and
  the content together, because both belong to the active surface. A surface that declares no
  sidebar gets no column; the shell hides the gutter rather than leaving dead space. The shell
  owns the column's width and the design system; the surface owns what is inside it.
- **The engine is devtools.** Log explorer, approval history, flow designer and the extension
  registry declare `region: inspector` and live in the drawer, off by default, reached by a
  deliberate affordance. They are never in the tab strip.
- **Approvals are notifications.** A pending approval raises the tray state and an in-product
  prompt with a Decide action; the queue and its history live in the inspector. The Approvals
  nav tab goes away.
- **Settings stays configuration**, reached by the pinned gear.

## Consequences

Extensions own their sub-navigation and their status chips; visual consistency comes from the
shared design system, not from a privileged menu model, so "extensions have no kinds" holds —
region is a layout contract, not a taxonomy. A product built on the core owns the tab strip and
its sidebars while the core's introspection stays devtools, which is the transparency the frame
exists for. Because the shell unmounts a surface's sidebar on tab change, sub-nav state is the
surface's to persist. The tab strip scrolls once it overflows; the pinned gear keeps Settings
reachable.

## Alternatives considered

- **Flat sidebar with declared groups and ordering.** The first proposal. It loses because it
  organises the noise instead of removing it: the engine still sits in primary navigation.
- **Nest extension views under Settings.** Loses because there is no privileged main set — the
  log explorer is an extension too — so the app's working surfaces would hide behind a config
  button and Settings would become a second home screen.
- **Top-level tabs for everything, internals included.** Loses because tabs answer "what is
  open", not "what exists"; a tab bar overflows exactly when the inventory grows, and
  discoverability suffers.
- **Two-tier sidebar (pinned plus a collapsed "More").** Loses because it invents a
  primary/secondary split the no-kinds model resists, and the "More" bucket hides
  discoverability.
- **A mode or route that swaps the whole sidebar.** Loses because it changes the frame under
  the user and loses product context, for the same benefit the drawer gives without the
  mode-switching.
