/**
 * Workspace model.
 * A workspace groups one or more containers and maps to the workspace concept
 * used by the vncDash frontend.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { Container } from "./Container";

// --- Attribute interfaces ---

/** All fields that exist on a persisted Workspace row. */
export interface WorkspaceAttributes {
  /** UUID primary key (Sequelize UUIDV4 default). */
  id: string;
  /** Display name for this workspace. */
  name: string;
  /** Base64 dataURL or external URL for the workspace avatar. Null when not set. */
  icon: string | null;
  /** Principal UUID owning this workspace (multi-account isolation). */
  ownerPrincipalId: string | null;
  /** Owning UserAccount ID (`UserAccounts.id`). */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Fields that may be omitted on creation because Sequelize provides defaults.
 * Only `name` is required at creation time.
 */
type WorkspaceCreationAttributes = Optional<
  WorkspaceAttributes,
  "id" | "icon" | "ownerPrincipalId" | "uid" | "createdAt" | "updatedAt"
>;

// --- Model class ---

/**
 * Sequelize model representing a logical workspace grouping containers in the `Workspaces` table.
 * Owns zero or more {@link Container} records and tracks display metadata and account ownership.
 *
 * @example
 * ```ts
 * const workspaces = await Workspace.findAll({ where: { uid: 1 } });
 * ```
 */
export class Workspace
  extends Model<WorkspaceAttributes, WorkspaceCreationAttributes>
  implements WorkspaceAttributes
{
  public id!: string;
  public name!: string;
  public icon!: string | null;
  public ownerPrincipalId!: string | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;

  /**
   * Containers belonging to this workspace.
   * Populated only when the association is included in the query
   * (e.g. `findAll({ include: [{ model: Container, as: 'containers' }] })`).
   */
  public containers?: Container[];
}

// --- Schema definition ---

Workspace.init(
  {
    /** Primary key UUID for the workspace. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Human-readable workspace name displayed in the top switcher. */
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Optional workspace avatar image URL or base64 data URL. */
    icon: {
      type: DataTypes.TEXT,
      allowNull: true,
      defaultValue: null,
    },
    /** IAM Principal UUID of the account owning this workspace. */
    ownerPrincipalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Foreign key to UserAccounts.id of the account owning this workspace. */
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
    modelName: "Workspace",
    indexes: [{ fields: ["ownerPrincipalId"] }, { fields: ["uid"] }],
  },
);

export default Workspace;
