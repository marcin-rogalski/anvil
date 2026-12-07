# Tempered Quiet

The design philosophy the surface-shell mock expresses. It decides the visual direction. The
tokens and components follow from it.

## Philosophy

Tempered Quiet treats an interface as worked metal that has finished cooling. Almost everything
sits at rest in a narrow band of graphite, iron and ash. The greys are tinted, not neutral, and
spaced like the steps of a careful annealing curve. Surfaces do not compete for attention.
They hold still so that the one thing that matters can be seen. Elevation is a change of
temperature, not of shadow: a raised surface is a shade warmer and lighter, as if it were still
holding heat. Every step of that scale is meticulously calibrated and measured, never guessed.
The calm is the product of painstaking attention, not of omission.

Heat is rare and it always means something. One ember tone appears only where a person's
decision is needed, and nowhere else. A cooler, steady blue marks what can be acted on. Those
two hues never trade places and never decorate. Everything else is form and weight. The rarity
of colour is what lets colour speak, so its placement is a master-level discipline: each use is
deliberate and earned.

Space is structural, and proximity carries the grouping. Things that belong together sit close.
Things that do not are held apart by generous, rhythmic intervals drawn from a strict scale of
fours and eights. Regions appear only where whitespace cannot separate on its own: the frame,
the work surface, the drawer that slides over it. Nothing is boxed for the sake of boxing. The
composition reads like a well-ordered workbench, where every tool has a place and the work
itself sits in the light. That order should look effortless and still be the product of deep
expertise and countless refinements.

Type is plain and exact. One sans-serif family carries every word, in sentence case, at a few
sizes. Weight, not colour, builds the hierarchy: regular for reading, medium for what you can
touch, semibold for what titles. Monospace is reserved for things that are literally machine
text, such as identifiers, event types and ports. Labels are short, active and human. The
typography should feel set by hand, with no line a pixel out of place.

There is one signature gesture: a single segmented band of choices, a pill split into its parts,
set just beneath the frame's edge. It is the only shape in the system that is purely rounded,
and the only place where selection shows as a solid raised piece of material. Everything else
defers to it. Motion exists only to show that something changed, and it stops entirely when
stillness is requested. The whole should look as though it was labored over by someone at the
top of the craft, refined until nothing could be removed.

## How the mock applies it

- **Graphite band.** The chrome, the work surface and the raised drawer are three steps of one
  tinted grey scale. In dark mode, elevation is lighter, not shadowed.
- **One ember.** `--anvil-attention` marks only a pending approval, as a badge, a prompt and a
  dialog icon. It is never used for decoration.
- **One cool action hue.** `--anvil-accent` marks primary actions, links, focus and selection
  tints.
- **The signature.** The surface tab strip is a segmented pill centred under the header, with
  the settings gear as its last segment.
- **Weight-led hierarchy.** Sentence case everywhere. Table headers drop the uppercase,
  letter-spaced style. Monospace is used only for machine text.
