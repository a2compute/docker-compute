/**
 * SharedFolderMount model — records which PCs have a SharedFolder mounted and in what mode.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface SharedFolderMountAttributes {
  id: string;
  shareId: string;
  containerName: string;
  mountPath: string;
  mode: "rw" | "ro";
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC where this share is mounted. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type SharedFolderMountCreationAttributes = Optional<
  SharedFolderMountAttributes,
  "id" | "mode" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a mount binding between a {@link SharedFolder} and a container
 * in the `SharedFolderMounts` table, tracking target path and read-write or read-only mode.
 *
 * @example
 * ```ts
 * const mounts = await SharedFolderMount.findAll({ where: { containerName: "dev-pc" } });
 * ```
 */
export class SharedFolderMount
  extends Model<SharedFolderMountAttributes, SharedFolderMountCreationAttributes>
  implements SharedFolderMountAttributes
{
  public id!: string;
  public shareId!: string;
  public containerName!: string;
  public mountPath!: string;
  public mode!: "rw" | "ro";
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

SharedFolderMount.init(
  {
    /** Primary key UUID for the share mount attachment. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Foreign key referencing SharedFolders.id. */
    shareId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    /** Canonical name of the PC container mounting this share. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Absolute mount point inside the container (default `/mnt/shared/<name>`). */
    mountPath: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Container mount access mode (`rw` read-write or `ro` read-only). */
    mode: {
      type: DataTypes.ENUM("rw", "ro"),
      allowNull: false,
      defaultValue: "rw",
    },
    /** Foreign key to UserAccounts.id of the PC owner where mounted. */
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
    modelName: "SharedFolderMount",
    indexes: [
      { fields: ["containerName"] },
      { fields: ["uid"] },
      { unique: true, fields: ["shareId", "containerName"] },
    ],
  },
);

export default SharedFolderMount;
