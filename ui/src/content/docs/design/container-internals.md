---
title: Inside a Virtual PC
description: What runs inside each virtual computer, how desktop and terminal boxes differ, and how ports are assigned automatically.
---

When you create a new computer in A2Compute, you pick between two simple types:

- **Full Desktop** — A complete Linux screen with a web browser, editor, sound, and terminal.
- **Terminal Only** — A lighter command-line computer when you do not need a screen or mouse.

## Peek Inside a Computer

Switch between **Full Desktop** and **Terminal Only**, or pick a PC number to see how A2Compute gives every computer its own clean doors (ports) automatically.

:::widget{name="container-topology"}
:::

## How Automatic Doors (Ports) Work

Every computer needs separate "doors" for its screen, terminal, and sound so two PCs never bump into each other.

Instead of asking you to pick numbers by hand, A2Compute simply counts up automatically:

- **PC #1** gets Screen `6080`, Terminal `7080`, Sound `5050`
- **PC #2** gets Screen `6081`, Terminal `7081`, Sound `5051`
- **PC #3** gets Screen `6082`, Terminal `7082`, Sound `5052`

:::tip Self-Healing Screen
If someone accidentally clicks "Log Out" inside a virtual desktop, the screen restarts itself automatically in 2 seconds — your files and open container stay alive.
:::
