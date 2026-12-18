/**
 * SnapshotRepo model.
 * Persists host-side repository encryption keys and daily schedule metadata
 * for each PC's dedicated snapshot volume (`a2compute_<PC_NAME>`).
 * Keys are stored exclusively on the host and never baked into containers.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface SnapshotRepoAttributes {
  id: number;
  volumeName: string;
  containerName: string;
  repoPassword: string;
  lastAutoSnapshotAt: Date | null;
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC owning this snapshot repo. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type SnapshotRepoCreationAttributes = Optional<
  SnapshotRepoAttributes,
  "id" | "lastAutoSnapshotAt" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a per-PC restic repository configuration in the `SnapshotRepos` table.
 * Stores host-side encryption passwords and daily automatic snapshot timestamps for each volume.
 *
 * @example
 * ```ts
 * const repo = await SnapshotRepo.findOne({ where: { volumeName: "a2compute_dev-pc" } });
 * ```
 */
export class SnapshotRepo
  extends Model<SnapshotRepoAttributes, SnapshotRepoCreationAttributes>
  implements SnapshotRepoAttributes
{
  public id!: number;
  public volumeName!: string;
  public containerName!: string;
  public repoPassword!: string;
  public lastAutoSnapshotAt!: Date | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

SnapshotRepo.init(
  {
    /** Auto-incrementing internal SQLite row ID. */
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    /** Unique Docker snapshot volume name (`a2compute_<PC_NAME>`). */
    volumeName: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    /** Canonical name of the associated PC container. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Host-stored random restic encryption password for this repository. */
    repoPassword: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Timestamp of the last completed daily/initial automatic snapshot. */
    lastAutoSnapshotAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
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
    modelName: "SnapshotRepo",
    indexes: [{ fields: ["uid"] }],
  },
);

export default SnapshotRepo;
