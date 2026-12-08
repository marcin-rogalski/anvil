# Seam docs

One seam doc per change: `.specs/seams/<change>.md`. The lead writes it, and the owner
approves the seam task before implementation starts.

A seam doc holds four sections — `## Domain types`, `## Usecases`, `## Ports`,
`## Scenarios` — and the writer enforces them. Domain types are nouns; usecases are
`<Verb><Object>Usecase`; ports are `<Noun><Role>Port`; a scenario names a journey the
change must survive.
