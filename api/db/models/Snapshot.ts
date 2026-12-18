/**
 * Snapshot model.
 * Caches snapshot metadata (title, change count, timestamp) alongside restic IDs
 * so snapshot listings are fast and survive container restarts.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { SnapshotKind, SnapshotScope } from "../../types";

export interface SnapshotAttributes {
  id: number;
  volumeName: string;
  containerName: string;
  snapshotId: string;
  fullId: string;
  title: string;
  kind: SnapshotKind;
  scope: SnapshotScope;
  changesCount: number | null;
  snapshotTime: Date;
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC that was snapshotted. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type SnapshotCreationAttributes = Optional<
  SnapshotAttributes,
  "id" | "scope" | "changesCount" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model caching restic snapshot metadata in the `Snapshots` table.
 * Stores short and full restic IDs, titles, capture kinds/scopes, change counts, and timestamps.
 *
 * @example
 * ```ts
 * const snapshots = await Snapshot.findAll({ where: { containerName: "dev-pc" }, order: [["snapshotTime", "DESC"]] });
 * ```
 */
export class Snapshot
  extends Model<SnapshotAttributes, SnapshotCreationAttributes>
  implements SnapshotAttributes
{
  public id!: number;
  public volumeName!: string;
  public containerName!: string;
  public snapshotId!: string;
  public fullId!: string;
  public title!: string;
  public kind!: SnapshotKind;
  public scope!: SnapshotScope;
  public changesCount!: number | null;
  public snapshotTime!: Date;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Snapshot.init(
  {
    /** Auto-incrementing internal SQLite row ID. */
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    /** Name of the backing Docker snapshot volume (`a2compute_<PC_NAME>`). */
    volumeName: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Canonical name of the snapshotted PC container. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Short 8-character restic snapshot ID shown in listings. */
    snapshotId: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Full 64-character restic snapshot hash. */
    fullId: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Human-readable snapshot title/label. */
    title: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "snapshot",
    },
    /** Snapshot trigger category (`initial`, `manual`, `daily`, `pre-restore`). */
    kind: {
      type: DataTypes.ENUM("initial", "manual", "daily", "pre-restore"),
      allowNull: false,
      defaultValue: "manual",
    },
    /** Captured filesystem coverage (`files-configs` or `full-system`). */
    scope: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "files-configs",
    },
    /** Number of changed items relative to the previous snapshot (`null` if baseline). */
    changesCount: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    },
    /** UTC timestamp recorded by restic when the snapshot was taken. */
    snapshotTime: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    /** Foreign key to UserAccounts.id of the PC owner. */
    uid: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
      references: { model: "UserAccounts", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  },
  {
    sequelize,
    modelName: "Snapshot",
    indexes: [
      { fields: ["volumeName"] },
      { unique: true, fields: ["volumeName", "snapshotId"] },
    ],
  },
);

export default Snapshot;
