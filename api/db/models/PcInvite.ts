/**
 * PcInvite model — invitation links/tokens for onboarding users or AI agents to a PC.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { PcRole } from "../../config";
import type { PrincipalKind } from "../../types";

export interface PcInviteAttributes {
  id: string;
  tokenHash: string;
  containerName: string;
  principalKind: PrincipalKind;
  role: PcRole;
  permissions: string; // JSON string[]
  osUser: string | null;
  createOsUser: boolean;
  maxUses: number;
  useCount: number;
  expiresAt: Date;
  createdBy: string | null;
  revokedAt: Date | null;
  /** Owner UserAccount ID (`UserAccounts.id`) of the PC for this invite. */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type PcInviteCreationAttributes = Optional<
  PcInviteAttributes,
  "id" | "osUser" | "createOsUser" | "maxUses" | "useCount" | "createdBy" | "revokedAt" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a shareable invitation token in the `PcInvites` table.
 * Stores hashed one-time or multi-use tokens that onboard human users or AI agents onto a PC.
 *
 * @example
 * ```ts
 * const invites = await PcInvite.findAll({ where: { containerName: "dev-pc", revokedAt: null } });
 * ```
 */
export class PcInvite
  extends Model<PcInviteAttributes, PcInviteCreationAttributes>
  implements PcInviteAttributes
{
  public id!: string;
  public tokenHash!: string;
  public containerName!: string;
  public principalKind!: PrincipalKind;
  public role!: PcRole;
  public permissions!: string;
  public osUser!: string | null;
  public createOsUser!: boolean;
  public maxUses!: number;
  public useCount!: number;
  public expiresAt!: Date;
  public createdBy!: string | null;
  public revokedAt!: Date | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

PcInvite.init(
  {
    /** Primary key UUID for the invitation record. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** SHA-256 hex digest of the raw one-time invite token (`a2c_inv_...`). */
    tokenHash: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    /** Canonical name of the PC container this invite grants access to. */
    containerName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Target collaborator type (`user` or `agent`). */
    principalKind: {
      type: DataTypes.ENUM("user", "agent"),
      allowNull: false,
      defaultValue: "agent",
    },
    /** Role granted upon accepting the invitation. */
    role: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "contributor",
    },
    /** JSON-encoded array of PcPermission scopes conferred by the invite. */
    permissions: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "[]",
    },
    /** Explicit Linux OS username to assign inside the container (if fixed). */
    osUser: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** When true, provisions a dedicated isolated non-root Linux user on acceptance. */
    createOsUser: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    /** Maximum number of times this invite link may be claimed. */
    maxUses: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    /** Number of times this invite has already been claimed. */
    useCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    /** Timestamp after which the invite can no longer be accepted. */
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    /** Principal name of the user/owner who created the invite. */
    createdBy: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Revocation timestamp (`null` while the invite remains valid). */
    revokedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Foreign key to UserAccounts.id of the PC owner issuing the invite. */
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
    modelName: "PcInvite",
    indexes: [{ fields: ["containerName"] }],
  },
);

export default PcInvite;
