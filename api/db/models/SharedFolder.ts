/**
 * SharedFolder model — persistent Docker volume shareable across one or more PCs.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";

export interface SharedFolderAttributes {
  id: string;
  name: string;
  volumeName: string;
  workspaceId: string | null;
  createdBy: string | null;
  /** Principal UUID owning this shared folder (multi-account isolation). */
  ownerPrincipalId: string | null;
  /** Owning UserAccount ID (`UserAccounts.id`). */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

type SharedFolderCreationAttributes = Optional<
  SharedFolderAttributes,
  "id" | "workspaceId" | "createdBy" | "ownerPrincipalId" | "uid" | "createdAt" | "updatedAt"
>;

/**
 * Sequelize model representing a persistent Docker-backed shared folder in the `SharedFolders` table.
 * Can be mounted across one or more PCs to share files via a named Docker volume.
 *
 * @example
 * ```ts
 * const share = await SharedFolder.findOne({ where: { name: "team-assets" } });
 * ```
 */
export class SharedFolder
  extends Model<SharedFolderAttributes, SharedFolderCreationAttributes>
  implements SharedFolderAttributes
{
  public id!: string;
  public name!: string;
  public volumeName!: string;
  public workspaceId!: string | null;
  public createdBy!: string | null;
  public ownerPrincipalId!: string | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

SharedFolder.init(
  {
    /** Primary key UUID for the shared folder. */
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    /** Unique slug name for the shared folder (`a2compute_share_<name>`). */
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    /** Backing Docker named volume identifier. */
    volumeName: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    /** Optional Workspaces.id this share is associated with. */
    workspaceId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Principal name that created the shared folder. */
    createdBy: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** IAM Principal UUID of the account owning this share. */
    ownerPrincipalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Foreign key to UserAccounts.id of the account owning this share. */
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
    modelName: "SharedFolder",
    indexes: [{ fields: ["ownerPrincipalId"] }, { fields: ["uid"] }],
  },
);

export default SharedFolder;
