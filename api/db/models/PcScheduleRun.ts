/**
 * PcScheduleRun model.
 * Records every execution attempt of a PcSchedule (start, code output, exit code, shutdown).
 */

import {
  DataTypes,
  Model,
  InferAttributes,
  InferCreationAttributes,
  CreationOptional,
} from "sequelize";
import { sequelize } from "../index";

export type ScheduleRunStatus = "running" | "success" | "error";
export type ScheduleTriggerSource = "scheduler" | "manual";

/**
 * Sequelize model representing a single execution record of a {@link PcSchedule} in `PcScheduleRuns`.
 * Captures trigger source, start/shutdown actions, script stdout/stderr output, exit code, and timestamps.
 *
 * @example
 * ```ts
 * const runs = await PcScheduleRun.findAll({ where: { scheduleId }, order: [["startedAt", "DESC"]] });
 * ```
 */
export class PcScheduleRun extends Model<
  InferAttributes<PcScheduleRun>,
  InferCreationAttributes<PcScheduleRun>
> {
  declare id: CreationOptional<string>;
  declare scheduleId: string;
  declare uid: CreationOptional<number | null>;
  declare containerName: string;
  declare status: ScheduleRunStatus;
  declare triggeredBy: ScheduleTriggerSource;
  declare didStart: CreationOptional<boolean>;
  declare didShutdown: CreationOptional<boolean>;
  declare exitCode: CreationOptional<number | null>;
  declare output: CreationOptional<string | null>;
  declare error: CreationOptional<string | null>;
  declare startedAt: Date;
  declare finishedAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

PcScheduleRun.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    scheduleId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "PcSchedules", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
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
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "running",
    },
    triggeredBy: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "scheduler",
    },
    didStart: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    didShutdown: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    exitCode: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    output: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    error: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    startedAt: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    finishedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE,
  },
  {
    sequelize,
    tableName: "PcScheduleRuns",
    indexes: [
      { fields: ["scheduleId", "startedAt"] },
      { fields: ["containerName"] },
    ],
  },
);
