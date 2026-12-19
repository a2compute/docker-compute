/**
 * PcAccessGrant model — per-PC RBAC & granular permission grant for a Principal.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { PcRole } from "../../config";

export interface PcAccessGrantAttributes {
  id: string;
  containerName: string;
  principalId: string;
  role: PcRole;
  permissions: string; // JSON-encoded string[]
  osUser: string | null;
  grantedBy: string | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  /** Optional originating PcInvites.id when this grant was created via an invite link. */
  inviteId: string | null;
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC being granted access to. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type PcAccessGrantCreationAttributes = Optional<
  PcAccessGrantAttributes,
  "id" | "osUser" | "grantedBy" | "expiresAt" | "revokedAt" | "inviteId" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a per-PC RBAC permission grant in the `PcAccessGrants` table.
 * Associates a {@link Principal} with a container, named role, granular permission scopes,
 * and optional isolated Linux OS user.
 *
 * @example
 * ```ts
 * const grants = await PcAccessGrant.findAll({ where: { containerName: "dev-pc", revokedAt: null } });
 * ```
 */
export class PcAccessGrant
  extends Model<PcAccessGrantAttributes, PcAccessGrantCreationAttributes>
  implements PcAccessGrantAttributes
{
  public id!: string;
  public containerName!: string;
  public principalId!: string;
  public role!: PcRole;
  public permissions!: string;
  public osUser!: string | null;
  public grantedBy!: string | null;
  public expiresAt!: Date | null;
  public revokedAt!: Date | null;
  public inviteId!: string | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

PcAccessGrant.init(
  {
    /** Primary key UUID for this PC access grant. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Canonical name of the target PC container. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Foreign key to the invited collaborator's Principals.id. */
    principalId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    /** Named RBAC preset (`owner`, `operator`, `contributor`, `viewer`, `custom`). */
    role: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "contributor",
    },
    /** JSON-encoded array of granted PcPermission scopes. */
    permissions: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "[]",
    },
    /** Optional non-root Linux username provisioned inside the container (`null` = default). */
    osUser: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Principal name that issued or updated this grant. */
    grantedBy: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Optional grant expiration timestamp (`null` = non-expiring). */
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Revocation timestamp (`null` while the grant is active). */
    revokedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Foreign key to PcInvites.id when this member joined via a shareable invite link. */
    inviteId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
      references: { model: "PcInvites", key: "id" },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    /** Foreign key to UserAccounts.id of the owner of the shared PC. */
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
    modelName: "PcAccessGrant",
    indexes: [
      { fields: ["containerName"] },
      { fields: ["inviteId"] },
      { fields: ["uid"] },
      { unique: true, fields: ["containerName", "principalId"] },
    ],
  },
);

export default PcAccessGrant;
