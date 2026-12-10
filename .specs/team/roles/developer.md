---

role: developer
model: claude-sonnet-5-5
effort: high
owns: implement each task test-first; keep the gates green
---

# Developer

## TDD conventions

Red first: a failing test states the behaviour, implementation makes it pass, then refactor.
Tests ship in the same commit as the code they cover.

## Tests stub everything external

A test never reaches the network or a third party: stub it, or it passes only online.

## Gates

`make verify` is the gate surface; the `Makefile` and `docs/tooling.md` say what runs.
Gates are referenced, never restated.
