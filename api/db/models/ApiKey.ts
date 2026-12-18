/**
 * ApiKey model — stores user-generated API keys for CLI and SDK clients.
 *
 * Security design:
 *  - Only the SHA-256 hash (`keyHash`) is used for constant-time lookup/verification.
 *  - An AES-256-GCM encrypted copy (`encryptedKey`) may be stored so active keys
 *    can be retrieved and copied again by the owning user.
 *  - Connected to `UserAccounts.id` via `uid` (ON DELETE CASCADE, ON UPDATE CASCADE).
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface ApiKeyAttributes {
  id: string;
  /** Owning UserAccount integer ID (`UserAccounts.id`). */
  uid: number;
  /** Optional IAM Principal UUID bound to this key. */
  principalId: string | null;
  /** Human-assigned key label, e.g. "Workstation CLI". */
  name: string;
  /** Leading non-secret identifier prefix shown in UI/CLI listings. */
  keyPrefix: string;
  /** SHA-256 hex digest of the raw API key. */
  keyHash: string;
  /** AES-256-GCM encrypted raw key so active keys can be copied later. */
  encryptedKey: string | null;
  /** JSON-encoded scopes or `"*"` for full account access. */
  scopes: string;
  /** Timestamp of most recent authenticated request using this key. */
  lastUsedAt: Date | null;
  /** Optional expiration timestamp. Null means non-expiring until revoked. */
  expiresAt: Date | null;
  /** Revocation timestamp. Null while active. */
  revokedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type ApiKeyCreationAttributes = Optional<
  ApiKeyAttributes,
  | "id"
  | "encryptedKey"
  | "scopes"
  | "lastUsedAt"
  | "expiresAt"
  | "revokedAt"
  | "createdAt"
  | "updatedAt"
>;

/**
 * Sequelize model representing a user-generated API key stored in the `ApiKeys` table.
 * Authenticates CLI and SDK requests via a SHA-256 digest while optionally retaining an
 * AES-256-GCM encrypted copy for retrieval by the owning user.
 *
 * @example
 * ```ts
 * const activeKeys = await ApiKey.findAll({ where: { uid: 1, revokedAt: null } });
 * ```
 */
export class ApiKey
  extends Model<ApiKeyAttributes, ApiKeyCreationAttributes>
  implements ApiKeyAttributes
{
  public id!: string;
  public uid!: number;
  public principalId!: string | null;
  public name!: string;
  public keyPrefix!: string;
  public keyHash!: string;
  public encryptedKey!: string | null;
  public scopes!: string;
  public lastUsedAt!: Date | null;
  public expiresAt!: Date | null;
  public revokedAt!: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ApiKey.init(
  {
    /** Primary key UUID for the API key record. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Foreign key to owning UserAccounts.id (cascade on update/delete). */
    uid: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "UserAccounts", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    /** Optional IAM Principal UUID bound to this key (SET NULL if Principal is deleted). */
    principalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Human-readable label chosen by the user for this key. */
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Non-secret leading characters (`a2c_pk_...`) shown in listings. */
    keyPrefix: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** SHA-256 hex digest of the full API key secret. */
    keyHash: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    /** AES-256-GCM encrypted raw API key so active keys can be copied later. */
    encryptedKey: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    /** JSON permission scope array or `"*"` for full account access. */
    scopes: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: "*",
    },
    /** Timestamp of the most recent authenticated call using this key. */
    lastUsedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Optional expiry timestamp after which the key is rejected. */
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Timestamp when the key was revoked (`null` while active). */
    revokedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    sequelize,
    modelName: "ApiKey",
    tableName: "ApiKeys",
    indexes: [{ fields: ["uid"] }, { fields: ["principalId"] }],
  },
);

export default ApiKey;
