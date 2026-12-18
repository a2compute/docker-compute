/**
 * Daily automatic snapshot scheduler.
 * Checks running PC containers on a periodic interval and triggers a daily
 * full-state snapshot for any PC whose last auto snapshot is >= 24 hours old.
 */

import {
  SNAPSHOT_DAILY_INTERVAL_MS,
  SNAPSHOT_MOUNT_PATH,
  SNAPSHOT_SCHEDULER_POLL_MS,
} from "../config";
import { execFilePromise } from "./docker";
import { SnapshotRepo } from "../db/models";
import { createSnapshot } from "./snapshotManager";

let schedulerTimer: NodeJS.Timeout | null = null;
let runningSweep = false;

/**
 * Sweeps all running Docker containers with an attached snapshot volume and triggers a daily
 * automatic restic snapshot for any container whose last automatic snapshot is at least 24 hours old.
 * Uses an in-memory guard so overlapping sweeps are skipped.
 *
 * @returns A promise that resolves once all eligible containers have been checked and processed.
 */
async function runDailySnapshotSweep(): Promise<void> {
  if (runningSweep) return;
  runningSweep = true;

  try {
    const out = await execFilePromise("docker", [
      "ps",
      "--filter",
      "status=running",
      "--format",
      "{{.Names}}",
    ]);
    const names = out
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    if (names.length === 0) return;

    const nowMs = Date.now();
    const dateTag = new Date(nowMs).toISOString().slice(0, 10);

    for (const name of names) {
      try {
        // Verify this container actually has the snapshot volume mounted
        const rawInspect = await execFilePromise("docker", ["inspect", name]);
        const inspected = JSON.parse(rawInspect) as Array<{
          Created?: string;
          Mounts?: Array<{ Type?: string; Name?: string; Destination?: string }>;
        }>;
        const entry = inspected[0];
        const snapMount = (entry?.Mounts ?? []).find(
          (m) => m.Type === "volume" && m.Destination === SNAPSHOT_MOUNT_PATH && m.Name,
        );
        if (!snapMount?.Name) continue;

        const repo = await SnapshotRepo.findOne({
          where: { volumeName: snapMount.Name },
        });
        const lastAt = repo?.lastAutoSnapshotAt
          ? repo.lastAutoSnapshotAt.getTime()
          : entry?.Created
            ? new Date(entry.Created).getTime()
            : 0;

        if (nowMs - lastAt < SNAPSHOT_DAILY_INTERVAL_MS) continue;

        await createSnapshot(name, {
          title: `daily-${dateTag}`,
          kind: "daily",
        });
        console.log(`[snapshots] Daily auto-snapshot completed for "${name}"`);
      } catch (err) {
        console.warn(
          `[snapshots] Daily auto-snapshot failed for "${name}": ${(err as Error).message}`,
        );
      }
    }
  } catch (err) {
    console.warn(
      `[snapshots] Scheduler sweep skipped: ${(err as Error).message}`,
    );
  } finally {
    runningSweep = false;
  }
}

/**
 * Starts the daily automatic snapshot background scheduler, performing an initial sweep
 * 60 seconds after startup and recurring sweeps every {@link SNAPSHOT_SCHEDULER_POLL_MS}.
 * Idempotent: subsequent calls after startup are no-ops.
 *
 * @returns Nothing.
 *
 * @example
 * ```ts
 * startSnapshotScheduler();
 * ```
 */
export function startSnapshotScheduler(): void {
  if (schedulerTimer) return;

  // Initial check 60s after boot, then every 15 minutes
  setTimeout(() => {
    void runDailySnapshotSweep();
  }, 60_000).unref();

  schedulerTimer = setInterval(() => {
    void runDailySnapshotSweep();
  }, SNAPSHOT_SCHEDULER_POLL_MS);
  schedulerTimer.unref();

  console.log("[snapshots] Daily auto-snapshot scheduler started");
}
