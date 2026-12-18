/**
 * Principal model — represents a human user or an AI agent identity.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { PrincipalKind } from "../../types";

export interface PrincipalAttributes {
  id: string;
  name: string;
  kind: PrincipalKind;
  /** Optional Ed25519 SPKI PEM public key. */
  publicKey: string | null;
  /** True only for the host-level local bootstrap owner principal. */
  isSystemOwner: boolean;
  /** Lifecycle status (`active` or `revoked`). */
  status: "active" | "revoked";
  /** Foreign key to owning UserAccounts.id (null for standalone invited collaborators). */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type PrincipalCreationAttributes = Optional<
  PrincipalAttributes,
  "id" | "publicKey" | "isSystemOwner" | "status" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing an IAM identity (human user or AI agent) in the `Principals` table.
 * Stores optional Ed25519 public keys, system-owner status, lifecycle status, and optional account ownership.
 *
 * @example
 * ```ts
 * const principal = await Principal.findOne({ where: { name: "alice", status: "active" } });
 * ```
 */
export class Principal
  extends Model<PrincipalAttributes, PrincipalCreationAttributes>
  implements PrincipalAttributes
{
  public id!: string;
  public name!: string;
  public kind!: PrincipalKind;
  public publicKey!: string | null;
  public isSystemOwner!: boolean;
  public status!: "active" | "revoked";
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Principal.init(
  {
    /** Primary key UUID identifying this user or AI agent principal. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Globally unique slug/handle name for this principal. */
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    /** Principal category (`user` for human users, `agent` for AI agents). */
    kind: {
      type: DataTypes.ENUM("user", "agent"),
      allowNull: false,
      defaultValue: "agent",
    },
    /** Optional Ed25519 SPKI PEM public key used for signed requests and challenges. */
    publicKey: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    /** True only for the host-level local bootstrap owner principal. */
    isSystemOwner: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    /** Lifecycle status (`active` or `revoked`). */
    status: {
      type: DataTypes.ENUM("active", "revoked"),
      allowNull: false,
      defaultValue: "active",
    },
    /** Foreign key to UserAccounts.id (`null` for standalone invited agents/users). */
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
    modelName: "Principal",
    indexes: [{ fields: ["uid"] }],
  },
);

export default Principal;
