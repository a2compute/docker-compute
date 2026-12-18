---
title: Step-by-Step Flows
description: Simple animated walkthroughs showing how AI clicks, time-travel backups, and scheduled tasks work from start to finish.
---

Pick any of the three everyday stories below and press **Play** (or click **Next**) to watch each step happen in order.

## Interactive Walkthrough

:::widget{name="workflow-simulator"}
:::

## Why We Built Them This Way

- **No hidden remote-control app inside the PC** — Clicks and commands are sent from the host through Docker. Even if a shady website opens inside the virtual browser, it cannot reach A2Compute's control server.
- **Backups restore before apps open** — Restoring files while a browser or desktop is actively writing to disk can cause glitches. Restarting and restoring *first* keeps every rollback clean.
- **Idle PCs don't waste memory** — Scheduled tasks can wake up a stopped computer, run a script, save the output, and turn the computer right back off.
