/**
 * SessionCredential model — stores SHA-256 hashes of API/session keys
 * issued to principals (optionally scoped to a single PC).
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface SessionCredentialAttributes {
  id: string;
  principalId: string;
  tokenHash: string;
  label: string;
  isSso: boolean;
  deviceType: string | null;
  scopedContainerName: string | null;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type SessionCredentialCreationAttributes = Optional<
  SessionCredentialAttributes,
  "id" | "label" | "isSso" | "deviceType" | "scopedContainerName" | "expiresAt" | "lastUsedAt" | "revokedAt" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing an issued bearer session token in the `SessionCredentials` table.
 * Stores only the SHA-256 hash of `a2c_sess_...` tokens along with optional container scoping,
 * SSO metadata, expiration, and revocation timestamps.
 *
 * @example
 * ```ts
 * const sessions = await SessionCredential.findAll({ where: { principalId, revokedAt: null } });
 * ```
 */
export class SessionCredential
  extends Model<SessionCredentialAttributes, SessionCredentialCreationAttributes>
  implements SessionCredentialAttributes
{
  public id!: string;
  public principalId!: string;
  public tokenHash!: string;
  public label!: string;
  public isSso!: boolean;
  public deviceType!: string | null;
  public scopedContainerName!: string | null;
  public expiresAt!: Date | null;
  public lastUsedAt!: Date | null;
  public revokedAt!: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

SessionCredential.init(
  {
    /** Primary key UUID for the session credential. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Foreign key referencing the authenticated Principals.id. */
    principalId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    /** SHA-256 hex digest of the raw `a2c_sess_...` bearer token. */
    tokenHash: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    /** Origin/purpose label (e.g. `web-session`, `invite:<pc>`, or SSO session name). */
    label: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "session",
    },
    /** True when created via CLI browser Single Sign-On (`a2compute login --sso`). */
    isSso: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    /** Normalized device type (e.g. `Windows`, `macOS`, `Linux`, `Mobile`) for SSO sessions. */
    deviceType: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Optional container name restricting this session to a single PC (`null` = unrestricted). */
    scopedContainerName: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Optional session expiration timestamp (`null` = non-expiring). */
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Timestamp of the most recent request authenticated with this session. */
    lastUsedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    /** Revocation timestamp (`null` while the session is valid). */
    revokedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    sequelize,
    modelName: "SessionCredential",
    indexes: [{ fields: ["principalId"] }],
  },
);

export default SessionCredential;
