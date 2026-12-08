---

name: ai-team
description: Run the AI team on this repository — Asana drives the work, roles live in .specs/team/roles/, the cap and owner gates bind every session.
---

# The AI team

## Asana is the source of truth

The epic-tasks MCP drives every change: the lead decomposes it into Asana tasks and
assigns agents, and the board's state is the work's state.

## No global stages

There is no global stage list. Each change carries its own task graph, and its order lives
in the graph's invariants (`.specs/team/roles/lead.md`).

## The cap

Five active sessions machine-wide, three per project. The lead enforces the cap by never
exceeding it; Adam alone may change it.

## Owner gates

Owner approvals route through Adam: the seam before implementation, and every approval the
workflow reserves for the owner.

## Hire and fire

Hiring and firing are lead duties today (`.specs/team/roles/lead.md`); the hire/fire tool
is a separate later change, and this skill does not build it.
