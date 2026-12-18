/**
 * UserAccount model — represents a registered human user account in SQLite.
 *
 * Uses an auto-incrementing integer primary key (`id`) linked 1:1 with an IAM
 * `Principal` and referenced by child resource tables via `uid` (FK with CASCADE).
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface UserAccountAttributes {
  /** Auto-incrementing integer primary key. */
  id: number;
  /** Optional linked IAM Principal UUID (nulled if the Principal row is deleted independently). */
  principalId: string | null;
  /** Unique normalized lowercase username (3-40 chars: a-z, 0-9, ., _, -). */
  username: string;
  /** Unique normalized lowercase email address. */
  email: string;
  /** Human-readable display name shown in profile, sidebar, and audit logs. */
  displayName: string;
  /** Optional profile bio / role description. */
  bio: string | null;
  /** Optional avatar dataURL or external image URL. */
  avatarUrl: string | null;
  /** Scrypt salted password hash formatted as `scrypt$<saltHex>$<derivedHex>`. */
  passwordHash: string;
  /** Timestamp of the most recent successful login. */
  lastLoginAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type UserAccountCreationAttributes = Optional<
  UserAccountAttributes,
  "id" | "principalId" | "bio" | "avatarUrl" | "lastLoginAt" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a registered human user account in the `UserAccounts` table.
 * Serves as the master ownership table referenced via `uid` foreign keys across fleet resources.
 *
 * @example
 * ```ts
 * const user = await UserAccount.findOne({ where: { username: "alice" } });
 * ```
 */
export class UserAccount
  extends Model<UserAccountAttributes, UserAccountCreationAttributes>
  implements UserAccountAttributes
{
  public id!: number;
  public principalId!: string | null;
  public username!: string;
  public email!: string;
  public displayName!: string;
  public bio!: string | null;
  public avatarUrl!: string | null;
  public passwordHash!: string;
  public lastLoginAt!: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

UserAccount.init(
  {
    /** Auto-incrementing integer primary key (`uid` FK target across child tables). */
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    /** Optional foreign key UUID linking to Principals.id (SET NULL if Principal is removed). */
    principalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
      unique: true,
      references: { model: "Principals", key: "id" },
      onDelete: "SET NULL",
      onUpdate: "CASCADE",
    },
    /** Unique normalized lowercase username handle. */
    username: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    /** Unique lowercase email address for login and account profile. */
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: { notEmpty: true },
    },
    /** Human-readable display name shown in the dashboard and audit history. */
    displayName: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Optional short bio or role summary on the profile page. */
    bio: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    /** Optional profile avatar image URL or base64 data URL. */
    avatarUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    /** Scrypt salted password hash formatted as `scrypt$<saltHex>$<derivedHex>`. */
    passwordHash: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    /** Timestamp of the user's most recent successful sign-in. */
    lastLoginAt: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null,
    },
  },
  {
    sequelize,
    modelName: "UserAccount",
    tableName: "UserAccounts",
    indexes: [{ unique: true, fields: ["username"] }, { unique: true, fields: ["email"] }],
  },
);

export default UserAccount;
