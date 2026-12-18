---
title: How A2Compute Works
description: A simple, visual guide to how A2Compute runs safe virtual Linux computers for humans and AI agents.
---

Think of A2Compute like a **building full of mini Linux computers** running safely inside your machine.

Each virtual computer has its own screen, files, and browser. If an AI agent makes a mistake inside one computer, your real computer stays completely safe — and you can undo the mistake with a backup.

## The Big Picture

Click any of the four boxes below to see the simple role each part plays.

:::widget{name="system-schematic"}
:::

## 4 Simple Design Choices

- **Fast to start, safe to experiment** — We use lightweight Linux containers (`Docker`) instead of slow traditional virtual machines, so a brand-new desktop boots in seconds.
- **Direct video, guarded controls** — Screen video and sound stream straight to your browser so everything feels smooth, while terminal commands and clicks always pass through our security check first.
- **Built for humans and AI together** — You can watch an AI work live in your browser and take over the mouse or keyboard anytime.
- **Nothing extra to install** — Everything runs locally with just Node.js and Docker. There are no external database servers to configure.

## Explore Step by Step

:::cards{cols="2"}
::card{title="Inside a Virtual PC" description="See the four simple parts running inside each computer — screen, terminal, sound, and storage." href="/docs/design/container-internals"}
::card{title="Step-by-Step Flows" description="Watch animated walkthroughs of AI clicking, time-travel backups, and scheduled auto-runs." href="/docs/design/workflows"}
::card{title="Safety & Permissions" description="Try the interactive role picker to see how people and AI agents share a PC safely." href="/docs/design/security-and-iam"}
::card{title="Memory & PC Lifecycle" description="Compare Running, Paused, and Stopped states and see how files and backups stay organized." href="/docs/design/data-and-lifecycle"}
:::
