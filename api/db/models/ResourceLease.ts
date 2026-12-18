/**
 * ResourceLease model — advisory mutexes for coordinating GUI/file access
 * when multiple agents collaborate on the same PC.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface ResourceLeaseAttributes {
  id: string;
  containerName: string;
  resource: string;
  holderPrincipalId: string;
  holderName: string;
  expiresAt: Date;
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC holding this resource lease. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type ResourceLeaseCreationAttributes = Optional<
  ResourceLeaseAttributes,
  "id" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing an advisory resource lock lease in the `ResourceLeases` table.
 * Coordinates exclusive GUI or file access among collaborating agents and users on a shared PC.
 *
 * @example
 * ```ts
 * const guiLease = await ResourceLease.findOne({ where: { containerName: "dev-pc", resource: "gui" } });
 * ```
 */
export class ResourceLease
  extends Model<ResourceLeaseAttributes, ResourceLeaseCreationAttributes>
  implements ResourceLeaseAttributes
{
  public id!: string;
  public containerName!: string;
  public resource!: string;
  public holderPrincipalId!: string;
  public holderName!: string;
  public expiresAt!: Date;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ResourceLease.init(
  {
    /** Primary key UUID for the resource lock lease. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Canonical name of the PC container whose resource is locked. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Locked resource identifier on the PC (e.g. `"gui"`). */
    resource: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Principal UUID currently holding the advisory lock. */
    holderPrincipalId: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Display/identity name of the current lock holder. */
    holderName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Timestamp when the advisory lease automatically expires. */
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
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
    modelName: "ResourceLease",
    indexes: [{ unique: true, fields: ["containerName", "resource"] }, { fields: ["uid"] }],
  },
);

export default ResourceLease;
