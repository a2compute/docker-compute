/**
 * PcSchedule model.
 * Represents a cron-like, interval, or one-time automation schedule attached to a PC:
 *   - Start the PC at a scheduled time (or recurring cron / interval)
 *   - Optionally execute Bash, Python, or Node.js code once booted
 *   - Optionally shut down the PC after code completes, after a duration, or at a fixed time
 */

import {
  DataTypes,
  Model,
  InferAttributes,
  InferCreationAttributes,
  CreationOptional,
} from "sequelize";
import { sequelize } from "../index";

export type ScheduleType = "once" | "interval" | "cron";
export type ScheduleCodeLanguage = "none" | "bash" | "python" | "node";
export type ScheduleLastStatus = "idle" | "running" | "success" | "error";

/**
 * Sequelize model representing an automated PC lifecycle and script schedule in the `PcSchedules` table.
 * Supports one-time, fixed-interval, and 5-field cron triggers with optional Bash/Python/Node.js execution
 * and automatic container shutdown policies.
 *
 * @example
 * ```ts
 * const dueSchedules = await PcSchedule.findAll({ where: { enabled: true } });
 * ```
 */
export class PcSchedule extends Model<
  InferAttributes<PcSchedule>,
  InferCreationAttributes<PcSchedule>
> {
  declare id: CreationOptional<string>;
  declare uid: CreationOptional<number | null>;
  declare containerName: string;
  declare name: string;
  declare enabled: CreationOptional<boolean>;
  declare scheduleType: ScheduleType;
  /** Standard 5-field cron expression (minute hour dom month dow), used when scheduleType === "cron" */
  declare cronExpression: CreationOptional<string | null>;
  /** Interval in minutes, used when scheduleType === "interval" */
  declare intervalMinutes: CreationOptional<number | null>;
  /** Initial / one-time start timestamp */
  declare runAt: CreationOptional<Date | null>;
  /** Optional fixed shutdown timestamp (for one-time schedules) */
  declare shutdownAt: CreationOptional<Date | null>;
  /** Optional shutdown delay in minutes after the PC starts */
  declare shutdownAfterMinutes: CreationOptional<number | null>;
  /** Code runtime to execute after PC starts ("none" = start/stop only) */
  declare codeLanguage: CreationOptional<ScheduleCodeLanguage>;
  /** Script / command to run inside the container */
  declare code: CreationOptional<string | null>;
  /** When true, stop the PC immediately after the code finishes executing */
  declare shutdownAfterCode: CreationOptional<boolean>;
  /** Next computed start trigger timestamp */
  declare nextRunAt: CreationOptional<Date | null>;
  /** Pending scheduled shutdown timestamp for the current run */
  declare pendingShutdownAt: CreationOptional<Date | null>;
  declare lastRunAt: CreationOptional<Date | null>;
  declare lastStatus: CreationOptional<ScheduleLastStatus>;
  declare lastExitCode: CreationOptional<number | null>;
  declare lastOutput: CreationOptional<string | null>;
  declare lastError: CreationOptional<string | null>;
  declare runCount: CreationOptional<number>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

PcSchedule.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    uid: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "UserAccounts", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    enabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    scheduleType: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "once",
    },
    cronExpression: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    intervalMinutes: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    runAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    shutdownAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    shutdownAfterMinutes: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    codeLanguage: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "none",
    },
    code: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    shutdownAfterCode: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    nextRunAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    pendingShutdownAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    lastRunAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    lastStatus: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "idle",
    },
    lastExitCode: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    lastOutput: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    lastError: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    runCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: "PcSchedules",
    indexes: [
      { fields: ["containerName"] },
      { fields: ["uid"] },
      { fields: ["enabled", "nextRunAt"] },
      { fields: ["pendingShutdownAt"] },
    ],
  },
);
