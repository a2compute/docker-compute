/**
 * SsoAuthRequest model — tracks pending browser-based CLI Single Sign-On
 * authorization requests initiated via `a2compute login --sso`.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export type SsoRequestStatus = "pending" | "approved" | "denied" | "consumed" | "expired";

export interface SsoAuthRequestAttributes {
  id: string;
  pollSecretHash: string;
  userCode: string;
  sessionName: string;
  deviceType: string;
  status: SsoRequestStatus;
  approvedByUid: number | null;
  approvedPrincipalId: string | null;
  sessionId: string | null;
  issuedToken: string | null;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

type SsoAuthRequestCreationAttributes = Optional<
  SsoAuthRequestAttributes,
  | "id"
  | "status"
  | "approvedByUid"
  | "approvedPrincipalId"
  | "sessionId"
  | "issuedToken"
  | "createdAt"
  | "updatedAt"
>;

/**
 * Sequelize model representing a browser-based CLI Single Sign-On request in `SsoAuthRequests`.
 * Tracks the pending device code, poll secret hash, approval status, and issued session token.
 *
 * @example
 * ```ts
 * const pending = await SsoAuthRequest.findOne({ where: { userCode: "ABCD-1234", status: "pending" } });
 * ```
 */
export class SsoAuthRequest
  extends Model<SsoAuthRequestAttributes, SsoAuthRequestCreationAttributes>
  implements SsoAuthRequestAttributes
{
  public id!: string;
  public pollSecretHash!: string;
  public userCode!: string;
  public sessionName!: string;
  public deviceType!: string;
  public status!: SsoRequestStatus;
  public approvedByUid!: number | null;
  public approvedPrincipalId!: string | null;
  public sessionId!: string | null;
  public issuedToken!: string | null;
  public expiresAt!: Date;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

SsoAuthRequest.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    pollSecretHash: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    userCode: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    sessionName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    deviceType: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "Other",
    },
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "pending",
    },
    approvedByUid: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
    },
    approvedPrincipalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    sessionId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    issuedToken: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
    },
  },
  {
    sequelize,
    modelName: "SsoAuthRequest",
    indexes: [{ fields: ["status"] }, { fields: ["expiresAt"] }],
  },
);

export default SsoAuthRequest;
