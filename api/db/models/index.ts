/**
 * Model registry.
 * Imports all models and declares associations between them.
 * Import this module once (in db/index.ts) before calling sequelize.sync().
 */

import { Workspace } from "./Workspace";
import { Container } from "./Container";
import { SnapshotRepo } from "./SnapshotRepo";
import { Snapshot } from "./Snapshot";
import { Principal } from "./Principal";
import { SessionCredential } from "./SessionCredential";
import { PcAccessGrant } from "./PcAccessGrant";
import { PcInvite } from "./PcInvite";
import { SharedFolder } from "./SharedFolder";
import { SharedFolderMount } from "./SharedFolderMount";
import { ResourceLease } from "./ResourceLease";
import { UserAccount } from "./UserAccount";
import { ApiKey } from "./ApiKey";
import { Notification, type NotificationType, type NotificationStatus } from "./Notification";
import { SsoAuthRequest, type SsoRequestStatus } from "./SsoAuthRequest";
import {
  PcSchedule,
  type ScheduleType,
  type ScheduleCodeLanguage,
  type ScheduleLastStatus,
} from "./PcSchedule";
import {
  PcScheduleRun,
  type ScheduleRunStatus,
  type ScheduleTriggerSource,
} from "./PcScheduleRun";

// --- Associations ---

/**
 * A workspace owns many containers.
 * When a workspace is deleted, containers' workspaceId is set to NULL
 * rather than deleting the containers themselves.
 */
Workspace.hasMany(Container, {
  foreignKey: "workspaceId",
  as: "containers",
  onDelete: "SET NULL",
});

/** A container belongs to exactly one workspace (or none). */
Container.belongsTo(Workspace, { foreignKey: "workspaceId", as: "workspace" });

Principal.hasMany(SessionCredential, { foreignKey: "principalId", as: "sessions", onDelete: "CASCADE" });
SessionCredential.belongsTo(Principal, { foreignKey: "principalId", as: "principal" });

Principal.hasMany(PcAccessGrant, { foreignKey: "principalId", as: "grants", onDelete: "CASCADE" });
PcAccessGrant.belongsTo(Principal, { foreignKey: "principalId", as: "principal" });

PcInvite.hasMany(PcAccessGrant, { foreignKey: "inviteId", as: "grants", onDelete: "SET NULL", onUpdate: "CASCADE" });
PcAccessGrant.belongsTo(PcInvite, { foreignKey: "inviteId", as: "invite", onDelete: "SET NULL", onUpdate: "CASCADE" });

SharedFolder.hasMany(SharedFolderMount, { foreignKey: "shareId", as: "mounts", onDelete: "CASCADE" });
SharedFolderMount.belongsTo(SharedFolder, { foreignKey: "shareId", as: "share" });

// UserAccounts is the master account table: deleting a UserAccount cascades to its Principal,
// while deleting a Principal row leaves UserAccounts intact (principalId set to NULL).
UserAccount.hasOne(Principal, { foreignKey: "uid", sourceKey: "id", as: "principal", onDelete: "CASCADE", onUpdate: "CASCADE" });
Principal.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

Principal.hasOne(UserAccount, { foreignKey: "principalId", as: "linkedAccount", onDelete: "SET NULL", onUpdate: "CASCADE" });
UserAccount.belongsTo(Principal, { foreignKey: "principalId", as: "linkedPrincipal", onDelete: "SET NULL", onUpdate: "CASCADE" });

// --- Account Ownership Associations (`uid` -> `UserAccounts.id`, CASCADE) ---

UserAccount.hasMany(Workspace, { foreignKey: "uid", sourceKey: "id", as: "workspaces", onDelete: "CASCADE", onUpdate: "CASCADE" });
Workspace.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(Container, { foreignKey: "uid", sourceKey: "id", as: "containers", onDelete: "CASCADE", onUpdate: "CASCADE" });
Container.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(SnapshotRepo, { foreignKey: "uid", sourceKey: "id", as: "snapshotRepos", onDelete: "CASCADE", onUpdate: "CASCADE" });
SnapshotRepo.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(Snapshot, { foreignKey: "uid", sourceKey: "id", as: "snapshots", onDelete: "CASCADE", onUpdate: "CASCADE" });
Snapshot.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(PcAccessGrant, { foreignKey: "uid", sourceKey: "id", as: "pcAccessGrants", onDelete: "CASCADE", onUpdate: "CASCADE" });
PcAccessGrant.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(PcInvite, { foreignKey: "uid", sourceKey: "id", as: "pcInvites", onDelete: "CASCADE", onUpdate: "CASCADE" });
PcInvite.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(SharedFolder, { foreignKey: "uid", sourceKey: "id", as: "sharedFolders", onDelete: "CASCADE", onUpdate: "CASCADE" });
SharedFolder.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(SharedFolderMount, { foreignKey: "uid", sourceKey: "id", as: "sharedFolderMounts", onDelete: "CASCADE", onUpdate: "CASCADE" });
SharedFolderMount.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(ResourceLease, { foreignKey: "uid", sourceKey: "id", as: "resourceLeases", onDelete: "CASCADE", onUpdate: "CASCADE" });
ResourceLease.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(ApiKey, { foreignKey: "uid", sourceKey: "id", as: "apiKeys", onDelete: "CASCADE", onUpdate: "CASCADE" });
ApiKey.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

Principal.hasMany(ApiKey, { foreignKey: "principalId", as: "apiKeys", onDelete: "SET NULL", onUpdate: "CASCADE" });
ApiKey.belongsTo(Principal, { foreignKey: "principalId", as: "principal", onDelete: "SET NULL", onUpdate: "CASCADE" });

UserAccount.hasMany(Notification, { foreignKey: "recipientUid", sourceKey: "id", as: "notifications", onDelete: "CASCADE", onUpdate: "CASCADE" });
Notification.belongsTo(UserAccount, { foreignKey: "recipientUid", targetKey: "id", as: "recipientAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

Principal.hasMany(Notification, { foreignKey: "recipientPrincipalId", as: "notifications", onDelete: "CASCADE", onUpdate: "CASCADE" });
Notification.belongsTo(Principal, { foreignKey: "recipientPrincipalId", as: "recipientPrincipal", onDelete: "CASCADE", onUpdate: "CASCADE" });

UserAccount.hasMany(PcSchedule, { foreignKey: "uid", sourceKey: "id", as: "pcSchedules", onDelete: "CASCADE", onUpdate: "CASCADE" });
PcSchedule.belongsTo(UserAccount, { foreignKey: "uid", targetKey: "id", as: "ownerAccount", onDelete: "CASCADE", onUpdate: "CASCADE" });

PcSchedule.hasMany(PcScheduleRun, { foreignKey: "scheduleId", as: "runs", onDelete: "CASCADE", onUpdate: "CASCADE" });
PcScheduleRun.belongsTo(PcSchedule, { foreignKey: "scheduleId", as: "schedule", onDelete: "CASCADE", onUpdate: "CASCADE" });

export {
  Workspace,
  Container,
  SnapshotRepo,
  Snapshot,
  Principal,
  SessionCredential,
  PcAccessGrant,
  PcInvite,
  SharedFolder,
  SharedFolderMount,
  ResourceLease,
  UserAccount,
  ApiKey,
  Notification,
  SsoAuthRequest,
  PcSchedule,
  PcScheduleRun,
  type NotificationType,
  type NotificationStatus,
  type SsoRequestStatus,
  type ScheduleType,
  type ScheduleCodeLanguage,
  type ScheduleLastStatus,
  type ScheduleRunStatus,
  type ScheduleTriggerSource,
};
