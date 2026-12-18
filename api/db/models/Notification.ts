/**
 * Notification model — stores user notifications including direct PC invitations
 * sent to registered users by username/email, plus invite response alerts.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { PcRole } from "../../config";

export type NotificationType = "pc_invite" | "pc_invite_response" | "system";
export type NotificationStatus = "pending" | "accepted" | "rejected" | "cancelled" | "info";

export interface NotificationAttributes {
  id: string;
  recipientUid: number;
  recipientPrincipalId: string;
  senderUid: number | null;
  senderPrincipalId: string | null;
  senderName: string;
  type: NotificationType;
  title: string;
  message: string;
  containerName: string | null;
  containerId: string | null;
  role: PcRole | null;
  permissions: string | null; // JSON-encoded PcPermission[]
  osUser: string | null;
  createOsUser: boolean;
  status: NotificationStatus;
  readAt: Date | null;
  respondedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type NotificationCreationAttributes = Optional<
  NotificationAttributes,
  | "id"
  | "senderUid"
  | "senderPrincipalId"
  | "containerName"
  | "containerId"
  | "role"
  | "permissions"
  | "osUser"
  | "createOsUser"
  | "status"
  | "readAt"
  | "respondedAt"
  | "createdAt"
  | "updatedAt"
>;

/**
 * Sequelize model representing an in-app user notification stored in the `Notifications` table.
 * Covers direct PC collaboration invitations, invite response alerts, and system notices.
 *
 * @example
 * ```ts
 * const unread = await Notification.findAll({ where: { recipientUid: 1, readAt: null } });
 * ```
 */
export class Notification
  extends Model<NotificationAttributes, NotificationCreationAttributes>
  implements NotificationAttributes
{
  public id!: string;
  public recipientUid!: number;
  public recipientPrincipalId!: string;
  public senderUid!: number | null;
  public senderPrincipalId!: string | null;
  public senderName!: string;
  public type!: NotificationType;
  public title!: string;
  public message!: string;
  public containerName!: string | null;
  public containerId!: string | null;
  public role!: PcRole | null;
  public permissions!: string | null;
  public osUser!: string | null;
  public createOsUser!: boolean;
  public status!: NotificationStatus;
  public readAt!: Date | null;
  public respondedAt!: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Notification.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    recipientUid: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "UserAccounts", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    recipientPrincipalId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "Principals", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
    senderUid: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null,
      references: { model: "UserAccounts", key: "id" },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    senderPrincipalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    senderName: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    type: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "pc_invite",
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    containerName: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    containerId: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    role: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    permissions: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    osUser: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    createOsUser: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    status: {
      type: DataTypes.ENUM("pending", "accepted", "rejected", "cancelled", "info"),
      allowNull: false,
      defaultValue: "pending",
    },
    readAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
    respondedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    sequelize,
    modelName: "Notification",
    tableName: "Notifications",
    indexes: [
      { fields: ["recipientUid"] },
      { fields: ["recipientPrincipalId"] },
      { fields: ["containerName"] },
    ],
  },
);

export default Notification;
