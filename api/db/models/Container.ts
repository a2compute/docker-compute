/**
 * Container model.
 * Persists metadata for each VNC/terminal container that the API has created.
 * The dockerId field links this record to the actual running Docker container.
 */

import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../index";
import type { ContainerType } from "../../types";

// --- Attribute interfaces ---

/** All fields that exist on a persisted Container row. */
export interface ContainerAttributes {
  id: number;
  /** Stable UUID used by the frontend as the canonical container identity. */
  uuid: string | null;
  /** Short Docker container ID (first 12 chars). Null while pending. */
  dockerId: string | null;
  /** Human-readable container name used in Docker and API calls. */
  name: string;
  /** Hostname or IP of the Docker host this container is on. */
  hostname: string | null;
  /** Host port bound to the VNC WebSocket (default range starts at 6080). */
  port: number | null;
  /** Host port bound to the ttyd terminal service. */
  termPort: number | null;
  /** Host port bound to the WebSocket audio streaming server. */
  audioPort: number | null;
  /** VNC session password. */
  password: string | null;
  /** Container image type. */
  type: ContainerType;
  /** True while the container is still starting and not yet ready for VNC connections. */
  pending: boolean;
  /** Screen width in pixels (desktop containers only). */
  width: number | null;
  /** Screen height in pixels (desktop containers only). */
  height: number | null;
  /** Optional FK to the workspace this container belongs to. */
  workspaceId: string | null;
  /** Persistent Docker volume name attached for snapshots (`a2compute_<name>`). */
  snapshotVolume: string | null;
  /** Principal UUID owning this PC (multi-account isolation). */
  ownerPrincipalId: string | null;
  /** Owning UserAccount ID (`UserAccounts.id`). */
  uid: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Fields that may be omitted on creation because Sequelize provides defaults.
 * Everything except `name` and `type` can be left out.
 */
type ContainerCreationAttributes = Optional<
  ContainerAttributes,
  | "id"
  | "uuid"
  | "dockerId"
  | "hostname"
  | "port"
  | "termPort"
  | "audioPort"
  | "password"
  | "pending"
  | "width"
  | "height"
  | "workspaceId"
  | "snapshotVolume"
  | "ownerPrincipalId"
  | "uid"
  | "createdAt"
  | "updatedAt"
>;

// --- Model class ---

/**
 * Sequelize model representing a persisted desktop or terminal container record in the `Containers` table.
 * Tracks Docker identity, mapped host ports, screen geometry, snapshot volume, and ownership metadata.
 *
 * @example
 * ```ts
 * const pc = await Container.findOne({ where: { name: "dev-pc" } });
 * ```
 */
export class Container
  extends Model<ContainerAttributes, ContainerCreationAttributes>
  implements ContainerAttributes
{
  public id!: number;
  public uuid!: string | null;
  public dockerId!: string | null;
  public name!: string;
  public hostname!: string | null;
  public port!: number | null;
  public termPort!: number | null;
  public audioPort!: number | null;
  public password!: string | null;
  public type!: ContainerType;
  public pending!: boolean;
  public width!: number | null;
  public height!: number | null;
  public workspaceId!: string | null;
  public snapshotVolume!: string | null;
  public ownerPrincipalId!: string | null;
  public uid!: number | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

// --- Schema definition ---

Container.init(
  {
    /** Auto-incrementing internal SQLite row ID. */
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    /** Stable public UUID used by API routes and the UI. */
    uuid: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: true,
    },
    /** Short 12-character Docker container ID (`null` while initializing). */
    dockerId: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** Canonical unique Docker container name for this PC. */
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { notEmpty: true },
    },
    /** Hostname or IP where the container runtime is hosted. */
    hostname: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: "localhost",
    },
    /** Host TCP port mapped to the container's noVNC WebSocket (`6080`). */
    port: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    /** Host TCP port mapped to the container's ttyd terminal (`7080`). */
    termPort: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    /** Host TCP port mapped to the WebSocket audio stream (`5050`). */
    audioPort: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    /** VNC authentication password configured for the desktop container. */
    password: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    /** Runtime image mode (`desktop` with GUI/audio or `terminal` only). */
    type: {
      type: DataTypes.ENUM("desktop", "terminal"),
      allowNull: false,
      defaultValue: "desktop",
    },
    /** True while container startup/boot readiness is still in progress. */
    pending: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    /** Configured desktop framebuffer width in pixels. */
    width: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 1024,
    },
    /** Configured desktop framebuffer height in pixels. */
    height: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 768,
    },
    /** Foreign key referencing Workspaces.id (`null` if detached). */
    workspaceId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Attached persistent Docker snapshot volume (`a2compute_<name>`). */
    snapshotVolume: {
      type: DataTypes.STRING,
      allowNull: true,
      defaultValue: null,
    },
    /** IAM Principal UUID of the creator/owner of this PC. */
    ownerPrincipalId: {
      type: DataTypes.UUID,
      allowNull: true,
      defaultValue: null,
    },
    /** Foreign key to UserAccounts.id of the account owning this PC. */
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
    modelName: "Container",
    indexes: [{ fields: ["ownerPrincipalId"] }, { fields: ["uid"] }],
  },
);

export default Container;
