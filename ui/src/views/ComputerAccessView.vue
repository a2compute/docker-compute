<!--
  Computer Access & IAM Console (`/computer/:id/access`).
  Manages authorized human users, AI agents, direct registered-user invitations,
  and shareable invite links with granular role & permission scoping.
-->
<template>
  <div class="access-page" v-if="agent">
    <!-- Top Header -->
    <PageHeader
      :back-to="`/computer/${agent.id}`"
      back-title="Back to computer"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: agent.name, to: `/computer/${agent.id}` },
        { label: 'Access & Agents', icon: UserGroupIcon },
      ]"
      :status="`${grants.length + 1} member${grants.length + 1 === 1 ? '' : 's'}`"
      status-tone="live"
    >
      <template #actions>
        <button
          type="button"
          class="ui-circle-btn"
          @click="loadAll"
          :disabled="loading"
          title="Refresh access policies"
          aria-label="Refresh access policies"
        >
          <HugeiconsIcon
            :icon="Refresh01Icon"
            :size="14"
            :class="{ spinning: loading }"
          />
        </button>

        <button type="button" class="ui-pill-btn" @click="openGrantModal">
          <HugeiconsIcon :icon="Key01Icon" :size="13" />
          <span>Grant Direct</span>
        </button>

        <button type="button" class="ui-pill-btn" @click="openAddUserModal">
          <HugeiconsIcon :icon="UserAdd01Icon" :size="13" />
          <span>Add User</span>
        </button>

        <button type="button" class="ui-pill-btn primary" @click="openInviteModal">
          <HugeiconsIcon :icon="Link01Icon" :size="13" />
          <span>Create Invite Link</span>
        </button>
      </template>
    </PageHeader>

    <!-- Body Shell: Left Sidebar + Access Console -->
    <div class="acc-shell">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <main class="acc-main">
        <div class="acc-canvas-grid" aria-hidden="true" />

        <div class="acc-container">
          <!-- KPI Telemetry Strip -->
          <section class="acc-stats-strip" aria-label="Access summary">
            <div class="acc-stat-card">
              <div class="acc-stat-ico emerald">
                <HugeiconsIcon :icon="UserGroupIcon" :size="15" />
              </div>
              <div class="acc-stat-copy">
                <span class="acc-stat-val">{{ grants.length + 1 }}</span>
                <span class="acc-stat-label">
                  Authorized Members
                  <span class="acc-stat-sub">· {{ humanGrantCount + 1 }} human, {{ agentGrantCount }} agent</span>
                </span>
              </div>
            </div>

            <div class="acc-stat-card">
              <div class="acc-stat-ico indigo">
                <HugeiconsIcon :icon="CpuIcon" :size="15" />
              </div>
              <div class="acc-stat-copy">
                <span class="acc-stat-val">{{ agentGrantCount }}</span>
                <span class="acc-stat-label">Connected AI Agents</span>
              </div>
            </div>

            <div class="acc-stat-card">
              <div class="acc-stat-ico amber">
                <HugeiconsIcon :icon="Mail01Icon" :size="15" />
              </div>
              <div class="acc-stat-copy">
                <span class="acc-stat-val">{{ pendingUserInviteCount }}</span>
                <span class="acc-stat-label">Pending Invitations</span>
              </div>
            </div>

            <div class="acc-stat-card">
              <div class="acc-stat-ico sky">
                <HugeiconsIcon :icon="Link01Icon" :size="15" />
              </div>
              <div class="acc-stat-copy">
                <span class="acc-stat-val">{{ invites.length }}</span>
                <span class="acc-stat-label">Active Share Links</span>
              </div>
            </div>
          </section>

          <!-- Quick Share & Direct Invite Row -->
          <section class="acc-quick-grid" aria-label="Quick sharing">
            <!-- Share by Link Card -->
            <div class="acc-quick-card">
              <div class="acc-quick-head">
                <div class="acc-quick-copy">
                  <h3>Share by link</h3>
                  <p>Generate a one-time invite link or agent CLI token with scoped permissions.</p>
                </div>
                <button
                  type="button"
                  class="ui-pill-btn xs ghost"
                  @click="openInviteModal"
                  title="Configure expiry, max uses, and custom permissions"
                >
                  <HugeiconsIcon :icon="Setting06Icon" :size="12" />
                  <span>Options</span>
                </button>
              </div>

              <div v-if="quickLinkResult" class="acc-quick-result">
                <div class="acc-quick-link-box">
                  <HugeiconsIcon :icon="Link01Icon" :size="13" class="acc-link-ico" />
                  <span class="acc-quick-link-url" :title="quickLinkResult.inviteUrl">
                    {{ quickLinkResult.inviteUrl }}
                  </span>
                </div>
                <div class="acc-quick-result-actions">
                  <button
                    type="button"
                    class="ui-pill-btn primary sm"
                    @click="copyWithFeedback('quick-url', quickLinkResult.inviteUrl)"
                  >
                    <HugeiconsIcon
                      :icon="copiedKey === 'quick-url' ? Tick01Icon : Copy01Icon"
                      :size="12"
                    />
                    <span>{{ copiedKey === "quick-url" ? "Copied" : "Copy link" }}</span>
                  </button>
                  <button
                    type="button"
                    class="ui-pill-btn sm"
                    @click="
                      copyWithFeedback(
                        'quick-cli',
                        `a2compute invite-accept --token ${quickLinkResult.token} --agent-name my-agent --generate-key --save`,
                      )
                    "
                    title="Copy CLI command for AI agents"
                  >
                    <HugeiconsIcon
                      :icon="copiedKey === 'quick-cli' ? Tick01Icon : CommandLineIcon"
                      :size="12"
                    />
                    <span>{{ copiedKey === "quick-cli" ? "Copied" : "CLI" }}</span>
                  </button>
                  <button
                    type="button"
                    class="ui-circle-btn sm"
                    title="Dismiss"
                    aria-label="Dismiss generated link"
                    @click="quickLinkResult = null"
                  >
                    <HugeiconsIcon :icon="Cancel01Icon" :size="12" />
                  </button>
                </div>
              </div>

              <div v-else class="acc-quick-controls">
                <div class="acc-quick-selects">
                  <select
                    v-model="quickLinkRole"
                    class="acc-pill-select"
                    aria-label="Share link role"
                  >
                    <option value="viewer">Can view</option>
                    <option value="contributor">Can edit</option>
                    <option value="operator">Operator</option>
                    <option value="owner">Full access</option>
                  </select>
                  <select
                    v-model="quickLinkKind"
                    class="acc-pill-select"
                    aria-label="Principal kind"
                  >
                    <option value="user">For user</option>
                    <option value="agent">For AI agent</option>
                  </select>
                </div>
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  :disabled="quickLinkBusy"
                  @click="generateQuickLink"
                >
                  <HugeiconsIcon :icon="Link01Icon" :size="13" />
                  <span>{{ quickLinkBusy ? "Creating…" : "Copy link" }}</span>
                </button>
              </div>
            </div>

            <!-- Invite Registered User Card -->
            <form class="acc-quick-card" @submit.prevent="submitQuickUserInvite">
              <div class="acc-quick-head">
                <div class="acc-quick-copy">
                  <h3>Invite member</h3>
                  <p>Add a registered user by username or email via real-time notification.</p>
                </div>
                <button
                  type="button"
                  class="ui-pill-btn xs ghost"
                  @click="openAddUserModal"
                  title="Open full invite modal with custom permissions"
                >
                  <HugeiconsIcon :icon="Shield01Icon" :size="12" />
                  <span>Custom</span>
                </button>
              </div>

              <div class="acc-quick-controls">
                <div class="acc-quick-input-wrap">
                  <input
                    v-model="quickUserIdentifier"
                    type="text"
                    class="acc-pill-input"
                    placeholder="Username or email…"
                    @input="quickUserError = ''"
                  />
                  <select
                    v-model="quickUserRole"
                    class="acc-pill-select compact"
                    aria-label="Member role"
                  >
                    <option value="viewer">Viewer</option>
                    <option value="contributor">Contributor</option>
                    <option value="operator">Operator</option>
                    <option value="owner">Owner</option>
                  </select>
                </div>
                <button
                  type="submit"
                  class="ui-pill-btn primary"
                  :disabled="!quickUserIdentifier.trim() || quickUserBusy"
                >
                  <HugeiconsIcon :icon="UserAdd01Icon" :size="13" />
                  <span>{{ quickUserBusy ? "Sending…" : "Invite" }}</span>
                </button>
              </div>
              <p v-if="quickUserError" class="acc-quick-err">{{ quickUserError }}</p>
            </form>
          </section>

          <!-- Fetch Error Banner -->
          <div v-if="error" class="acc-global-error">
            <span>{{ error }}</span>
            <button type="button" class="ui-pill-btn xs danger" @click="loadAll">
              Retry
            </button>
          </div>

          <!-- Loading Skeleton -->
          <div v-if="loading && grants.length === 0 && userInvites.length === 0 && invites.length === 0" class="acc-skeleton-panel">
            <div class="acc-skeleton-row" v-for="i in 3" :key="i" />
          </div>

          <!-- Unified Directory Panel -->
          <section v-else class="acc-panel" aria-label="Access directory">
            <!-- Panel Header: Tabs + Search/Filters -->
            <div class="acc-panel-toolbar">
              <div class="ui-segmented" role="tablist" aria-label="Access sections">
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activeTab === 'members'"
                  class="ui-segmented-btn"
                  :class="{ active: activeTab === 'members' }"
                  @click="activeTab = 'members'"
                >
                  <span>Members</span>
                  <span class="acc-tab-badge">{{ grants.length + 1 }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activeTab === 'invitations'"
                  class="ui-segmented-btn"
                  :class="{ active: activeTab === 'invitations' }"
                  @click="activeTab = 'invitations'"
                >
                  <span>User Invitations</span>
                  <span
                    class="acc-tab-badge"
                    :class="{ highlight: pendingUserInviteCount > 0 }"
                  >
                    {{ userInvites.length }}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="activeTab === 'links'"
                  class="ui-segmented-btn"
                  :class="{ active: activeTab === 'links' }"
                  @click="activeTab = 'links'"
                >
                  <span>Share Links</span>
                  <span class="acc-tab-badge">{{ invites.length }}</span>
                </button>
              </div>

              <div class="acc-toolbar-right">
                <div v-if="activeTab === 'members'" class="acc-kind-filter">
                  <button
                    v-for="f in KIND_FILTERS"
                    :key="f.id"
                    type="button"
                    class="acc-filter-chip"
                    :class="{ active: kindFilter === f.id }"
                    @click="kindFilter = f.id"
                  >
                    {{ f.label }}
                  </button>
                </div>

                <div class="acc-search-wrap">
                  <HugeiconsIcon :icon="Search01Icon" :size="13" class="acc-search-ico" />
                  <input
                    v-model="searchQuery"
                    type="text"
                    class="acc-search-input"
                    placeholder="Filter members, roles…"
                  />
                  <button
                    v-if="searchQuery"
                    type="button"
                    class="acc-search-clear"
                    aria-label="Clear search"
                    @click="searchQuery = ''"
                  >
                    <HugeiconsIcon :icon="Cancel01Icon" :size="11" />
                  </button>
                </div>
              </div>
            </div>

            <!-- TAB 1: MEMBERS (Owner + Authorized Users & AI Agents) -->
            <div v-if="activeTab === 'members'" class="acc-list">
              <!-- Pinned System Owner Row -->
              <div
                v-if="showOwnerRow"
                class="acc-row acc-row-owner"
              >
                <div class="acc-row-identity">
                  <div class="acc-avatar owner">
                    <img
                      v-if="authStore.avatarUrl"
                      :src="authStore.avatarUrl"
                      alt=""
                    />
                    <span v-else>{{ ownerInitials }}</span>
                  </div>
                  <div class="acc-identity-copy">
                    <div class="acc-name-line">
                      <span class="acc-name">{{ ownerDisplayName }}</span>
                      <span class="acc-pill kind-owner">Owner</span>
                    </div>
                    <div class="acc-meta-line">
                      <span>Full system, desktop, terminal &amp; IAM administration</span>
                    </div>
                  </div>
                </div>

                <div class="acc-row-right">
                  <span class="acc-owner-tag">
                    <HugeiconsIcon :icon="SecurityLockIcon" :size="12" />
                    <span>Protected</span>
                  </span>
                </div>
              </div>

              <!-- Granted Principals -->
              <div
                v-for="g in filteredGrants"
                :key="g.id"
                class="acc-row"
              >
                <div class="acc-row-identity">
                  <div class="acc-avatar" :class="`kind-${g.kind}`">
                    <HugeiconsIcon
                      v-if="g.kind === 'agent'"
                      :icon="CpuIcon"
                      :size="16"
                    />
                    <span v-else>{{ initialsOf(g.name) }}</span>
                  </div>

                  <div class="acc-identity-copy">
                    <div class="acc-name-line">
                      <span class="acc-name">{{ g.name }}</span>
                      <span class="acc-pill" :class="`kind-${g.kind}`">
                        {{ g.kind === "agent" ? "AI Agent" : "User" }}
                      </span>
                      <span class="acc-pill key-pill" :class="{ active: g.hasPublicKey }">
                        <i class="acc-dot" />
                        {{ g.hasPublicKey ? "Public key" : "Session key" }}
                      </span>
                    </div>
                    <div class="acc-meta-line">
                      <span class="acc-os-chip">OS: {{ g.osUser || "root" }}</span>
                      <span class="acc-meta-sep">·</span>
                      <div class="acc-perms-inline" :title="g.permissions.join(', ')">
                        <span
                          v-for="p in g.permissions.slice(0, 4)"
                          :key="p"
                          class="acc-perm-chip"
                        >
                          {{ p }}
                        </span>
                        <span v-if="g.permissions.length > 4" class="acc-perm-more">
                          +{{ g.permissions.length - 4 }} more
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="acc-row-right">
                  <span class="acc-role-badge" :class="`role-${g.role}`">
                    {{ roleLabel(g.role) }}
                  </span>
                  <div class="acc-row-actions">
                    <button
                      type="button"
                      class="ui-pill-btn sm"
                      @click="openEditModal(g)"
                      title="Edit role & permissions"
                    >
                      <HugeiconsIcon :icon="PencilEdit01Icon" :size="12" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      class="ui-circle-btn sm danger"
                      @click="revokeGrant(g)"
                      title="Delete member"
                      aria-label="Delete member"
                    >
                      <HugeiconsIcon :icon="Delete01Icon" :size="13" />
                    </button>
                  </div>
                </div>
              </div>

              <!-- Empty State for Additional Grants -->
              <div v-if="filteredGrants.length === 0" class="acc-empty-box">
                <div class="acc-empty-ico">
                  <HugeiconsIcon :icon="UserGroupIcon" :size="20" />
                </div>
                <template v-if="searchQuery || kindFilter !== 'all'">
                  <h4>No matching members</h4>
                  <p>No authorized users or agents matched your current filter.</p>
                  <button
                    type="button"
                    class="ui-pill-btn sm"
                    @click="
                      searchQuery = '';
                      kindFilter = 'all';
                    "
                  >
                    Clear filters
                  </button>
                </template>
                <template v-else>
                  <h4>No collaborators or AI agents yet</h4>
                  <p>
                    Share a link above, invite a registered teammate, or grant direct session credentials to an AI agent.
                  </p>
                  <div class="acc-empty-actions">
                    <button type="button" class="ui-pill-btn sm" @click="openGrantModal">
                      <HugeiconsIcon :icon="Key01Icon" :size="12" />
                      <span>Grant Direct</span>
                    </button>
                    <button type="button" class="ui-pill-btn primary sm" @click="openInviteModal">
                      <HugeiconsIcon :icon="Link01Icon" :size="12" />
                      <span>Create Invite Link</span>
                    </button>
                  </div>
                </template>
              </div>
            </div>

            <!-- TAB 2: DIRECT REGISTERED-USER INVITATIONS -->
            <div v-else-if="activeTab === 'invitations'" class="acc-list">
              <div
                v-for="ui in filteredUserInvites"
                :key="ui.id"
                class="acc-row"
              >
                <div class="acc-row-identity">
                  <div class="acc-avatar kind-user">
                    <span>
                      {{
                        initialsOf(
                          ui.recipient?.displayName ||
                            ui.recipient?.username ||
                            "U",
                        )
                      }}
                    </span>
                  </div>

                  <div class="acc-identity-copy">
                    <div class="acc-name-line">
                      <span class="acc-name">
                        {{ ui.recipient?.displayName || ui.recipient?.username || "User" }}
                      </span>
                      <span class="acc-status-pill" :class="`status-${ui.status}`">
                        <i class="acc-dot" />
                        {{ ui.status }}
                      </span>
                    </div>
                    <div class="acc-meta-line">
                      <span v-if="ui.recipient">
                        @{{ ui.recipient.username }} · {{ ui.recipient.email }}
                      </span>
                      <span class="acc-meta-sep">·</span>
                      <span class="acc-ts">Sent {{ formatTs(ui.createdAt) }}</span>
                    </div>
                    <div
                      v-if="(ui.permissions || []).length > 0"
                      class="acc-perms-inline spaced"
                      :title="(ui.permissions || []).join(', ')"
                    >
                      <span
                        v-for="p in (ui.permissions || []).slice(0, 5)"
                        :key="p"
                        class="acc-perm-chip"
                      >
                        {{ p }}
                      </span>
                      <span v-if="(ui.permissions || []).length > 5" class="acc-perm-more">
                        +{{ ui.permissions.length - 5 }} more
                      </span>
                    </div>
                  </div>
                </div>

                <div class="acc-row-right">
                  <span class="acc-role-badge" :class="`role-${ui.role}`">
                    {{ roleLabel(ui.role) }}
                  </span>
                  <button
                    type="button"
                    class="ui-pill-btn sm danger"
                    @click="revokeUserInvite(ui)"
                    :title="ui.status === 'pending' ? 'Cancel invitation' : 'Remove entry'"
                  >
                    <HugeiconsIcon :icon="Delete01Icon" :size="12" />
                    <span>{{ ui.status === "pending" ? "Cancel" : "Remove" }}</span>
                  </button>
                </div>
              </div>

              <div v-if="filteredUserInvites.length === 0" class="acc-empty-box">
                <div class="acc-empty-ico">
                  <HugeiconsIcon :icon="Mail01Icon" :size="20" />
                </div>
                <h4>{{ searchQuery ? "No matching invitations" : "No user invitations sent" }}</h4>
                <p>
                  {{
                    searchQuery
                      ? `Nothing matched "${searchQuery}".`
                      : "Invited users receive an instant inbox notification and gain scoped access as soon as they accept."
                  }}
                </p>
                <button
                  v-if="searchQuery"
                  type="button"
                  class="ui-pill-btn sm"
                  @click="searchQuery = ''"
                >
                  Clear search
                </button>
                <button
                  v-else
                  type="button"
                  class="ui-pill-btn primary sm"
                  @click="openAddUserModal"
                >
                  <HugeiconsIcon :icon="UserAdd01Icon" :size="12" />
                  <span>Add User</span>
                </button>
              </div>
            </div>

            <!-- TAB 3: ACTIVE SHARE LINKS -->
            <div v-else class="acc-list">
              <div
                v-for="inv in filteredInvites"
                :key="inv.id"
                class="acc-row"
              >
                <div class="acc-row-identity">
                  <div class="acc-avatar link">
                    <HugeiconsIcon :icon="Link01Icon" :size="15" />
                  </div>

                  <div class="acc-identity-copy">
                    <div class="acc-name-line">
                      <span class="acc-name">Invite #{{ inv.id.slice(0, 8) }}</span>
                      <span class="acc-pill" :class="`kind-${inv.principalKind}`">
                        {{ inv.principalKind === "agent" ? "AI Agent" : "Human User" }}
                      </span>
                      <span class="acc-os-chip">
                        OS: {{ inv.osUser || (inv.createOsUser ? "auto user" : "root") }}
                      </span>
                    </div>
                    <div class="acc-meta-line">
                      <span class="acc-usage-wrap">
                        <span>Uses {{ inv.useCount }} / {{ inv.maxUses }}</span>
                        <span class="acc-usage-bar">
                          <span
                            class="acc-usage-fill"
                            :style="{
                              width: Math.min(100, Math.round((inv.useCount / Math.max(1, inv.maxUses)) * 100)) + '%',
                            }"
                          />
                        </span>
                      </span>
                      <span class="acc-meta-sep">·</span>
                      <span class="acc-ts">
                        <HugeiconsIcon :icon="Clock01Icon" :size="11" />
                        Expires {{ formatTs(inv.expiresAt) }}
                      </span>
                    </div>
                  </div>
                </div>

                <div class="acc-row-right">
                  <span class="acc-role-badge" :class="`role-${inv.role}`">
                    {{ roleLabel(inv.role) }}
                  </span>
                  <button
                    type="button"
                    class="ui-pill-btn sm danger"
                    @click="revokeInvite(inv)"
                  >
                    <HugeiconsIcon :icon="Delete01Icon" :size="12" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div v-if="filteredInvites.length === 0" class="acc-empty-box">
                <div class="acc-empty-ico">
                  <HugeiconsIcon :icon="Link01Icon" :size="20" />
                </div>
                <h4>{{ searchQuery ? "No matching share links" : "No active share links" }}</h4>
                <p>
                  {{
                    searchQuery
                      ? `Nothing matched "${searchQuery}".`
                      : "Create a time-limited invite link for browser users or CLI-authenticated AI agents."
                  }}
                </p>
                <button
                  v-if="searchQuery"
                  type="button"
                  class="ui-pill-btn sm"
                  @click="searchQuery = ''"
                >
                  Clear search
                </button>
                <button
                  v-else
                  type="button"
                  class="ui-pill-btn primary sm"
                  @click="openInviteModal"
                >
                  <HugeiconsIcon :icon="Link01Icon" :size="12" />
                  <span>Create Invite Link</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>

    <!-- Sidebar Modals -->
    <NewComputerModal
      v-if="authStore.isOwner"
      v-model="showNewComputerModal"
      @batch-start="onBatchStart"
    />
    <WorkspaceSettingsModal
      v-if="authStore.isOwner"
      v-model="showWsSettingsModal"
      :initial-tab="wsSettingsTab"
    />

    <!-- Create Invite Modal -->
    <Teleport to="body">
      <div
        v-if="showInviteModal"
        class="acc-modal-backdrop"
        @click.self="showInviteModal = false"
      >
        <div class="acc-modal" role="dialog" aria-modal="true" aria-label="Create Invitation Link">
          <div class="acc-modal-head">
            <div class="acc-modal-head-copy">
              <div class="acc-modal-ico">
                <HugeiconsIcon :icon="Link01Icon" :size="16" />
              </div>
              <div>
                <div class="acc-modal-title">Create Invitation Link</div>
                <div class="acc-modal-sub">Scoped access token for {{ agent.name }}</div>
              </div>
            </div>
            <button
              type="button"
              class="ui-circle-btn sm"
              @click="showInviteModal = false"
              aria-label="Close"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
            </button>
          </div>

          <div v-if="createdInviteResult" class="acc-modal-body">
            <p class="acc-success-banner">
              Invite created! Share this link or token once — it cannot be retrieved later.
            </p>
            <div class="acc-field">
              <label>Invite URL</label>
              <div class="acc-copy-row">
                <input :value="createdInviteResult.inviteUrl" readonly class="acc-input" />
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  @click="copyWithFeedback('modal-inv-url', createdInviteResult.inviteUrl)"
                >
                  <HugeiconsIcon
                    :icon="copiedKey === 'modal-inv-url' ? Tick01Icon : Copy01Icon"
                    :size="12"
                  />
                  <span>{{ copiedKey === "modal-inv-url" ? "Copied" : "Copy link" }}</span>
                </button>
              </div>
            </div>
            <div class="acc-field">
              <label>CLI Accept Command (AI Agent)</label>
              <div class="acc-copy-row">
                <input
                  :value="`a2compute invite-accept --token ${createdInviteResult.token} --agent-name my-agent --generate-key --save`"
                  readonly
                  class="acc-input"
                />
                <button
                  type="button"
                  class="ui-pill-btn"
                  @click="
                    copyWithFeedback(
                      'modal-inv-cli',
                      `a2compute invite-accept --token ${createdInviteResult.token} --agent-name my-agent --generate-key --save`,
                    )
                  "
                >
                  <HugeiconsIcon
                    :icon="copiedKey === 'modal-inv-cli' ? Tick01Icon : Copy01Icon"
                    :size="12"
                  />
                  <span>{{ copiedKey === "modal-inv-cli" ? "Copied" : "Copy" }}</span>
                </button>
              </div>
            </div>
            <div class="acc-modal-foot">
              <button type="button" class="ui-pill-btn primary" @click="showInviteModal = false">
                Done
              </button>
            </div>
          </div>

          <form v-else class="acc-modal-body" @submit.prevent="submitInvite">
            <div class="acc-field">
              <label>Target Principal</label>
              <div class="acc-choice-row">
                <button
                  type="button"
                  class="acc-choice-card"
                  :class="{ active: invForm.kind === 'agent' }"
                  @click="invForm.kind = 'agent'"
                >
                  <HugeiconsIcon :icon="CpuIcon" :size="15" />
                  <div class="acc-choice-text">
                    <span class="acc-choice-title">AI Agent</span>
                    <span class="acc-choice-desc">CLI token &amp; keypair auth</span>
                  </div>
                </button>
                <button
                  type="button"
                  class="acc-choice-card"
                  :class="{ active: invForm.kind === 'user' }"
                  @click="invForm.kind = 'user'"
                >
                  <HugeiconsIcon :icon="UserCircleIcon" :size="15" />
                  <div class="acc-choice-text">
                    <span class="acc-choice-title">Human User</span>
                    <span class="acc-choice-desc">Browser invite link</span>
                  </div>
                </button>
              </div>
            </div>

            <div class="acc-field">
              <label>Role</label>
              <div class="acc-role-grid">
                <button
                  v-for="r in ROLE_OPTIONS"
                  :key="r.id"
                  type="button"
                  class="acc-role-card"
                  :class="{ active: invForm.role === r.id }"
                  @click="invForm.role = r.id"
                >
                  <span class="acc-role-name">{{ r.label }}</span>
                  <span class="acc-role-desc">{{ r.desc }}</span>
                </button>
              </div>
            </div>

            <div v-if="invForm.role === 'custom'" class="acc-perms-grid">
              <label
                v-for="perm in availablePermissions"
                :key="perm"
                class="acc-perm-chk"
                :class="{ checked: invForm.permissions.includes(perm) }"
              >
                <input type="checkbox" :value="perm" v-model="invForm.permissions" />
                <span>{{ perm }}</span>
              </label>
            </div>

            <div class="acc-row-2">
              <div class="acc-field">
                <label>Max Uses</label>
                <input
                  v-model.number="invForm.maxUses"
                  type="number"
                  min="1"
                  max="100"
                  class="acc-input"
                />
              </div>
              <div class="acc-field">
                <label>Expires (hours)</label>
                <input
                  v-model.number="invForm.expiresInHours"
                  type="number"
                  min="1"
                  max="720"
                  class="acc-input"
                />
              </div>
            </div>

            <div class="acc-modal-foot">
              <button type="button" class="ui-pill-btn" @click="showInviteModal = false">
                Cancel
              </button>
              <button type="submit" class="ui-pill-btn primary" :disabled="submitting">
                {{ submitting ? "Generating…" : "Generate Invite" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Direct Grant Modal -->
    <Teleport to="body">
      <div
        v-if="showGrantModal"
        class="acc-modal-backdrop"
        @click.self="showGrantModal = false"
      >
        <div class="acc-modal" role="dialog" aria-modal="true" aria-label="Grant Direct Access">
          <div class="acc-modal-head">
            <div class="acc-modal-head-copy">
              <div class="acc-modal-ico">
                <HugeiconsIcon :icon="Key01Icon" :size="16" />
              </div>
              <div>
                <div class="acc-modal-title">Grant Direct Access</div>
                <div class="acc-modal-sub">Issue a session key immediately for {{ agent.name }}</div>
              </div>
            </div>
            <button
              type="button"
              class="ui-circle-btn sm"
              @click="showGrantModal = false"
              aria-label="Close"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
            </button>
          </div>

          <div v-if="createdGrantResult" class="acc-modal-body">
            <p class="acc-success-banner">
              Access granted to "{{ createdGrantResult.principal.name }}". Copy this one-time session key:
            </p>
            <div class="acc-field">
              <label>Session Key</label>
              <div class="acc-copy-row">
                <input :value="createdGrantResult.sessionKey" readonly class="acc-input" />
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  @click="copyWithFeedback('modal-grant-key', createdGrantResult.sessionKey)"
                >
                  <HugeiconsIcon
                    :icon="copiedKey === 'modal-grant-key' ? Tick01Icon : Copy01Icon"
                    :size="12"
                  />
                  <span>{{ copiedKey === "modal-grant-key" ? "Copied" : "Copy" }}</span>
                </button>
              </div>
            </div>
            <div class="acc-modal-foot">
              <button type="button" class="ui-pill-btn primary" @click="showGrantModal = false">
                Done
              </button>
            </div>
          </div>

          <form v-else class="acc-modal-body" @submit.prevent="submitGrant">
            <div class="acc-row-2">
              <div class="acc-field">
                <label>Agent / User Name</label>
                <input
                  v-model="grantForm.name"
                  placeholder="e.g. planner-agent"
                  required
                  class="acc-input"
                />
              </div>
              <div class="acc-field">
                <label>Kind</label>
                <select v-model="grantForm.kind" class="acc-select">
                  <option value="agent">AI Agent</option>
                  <option value="user">Human User</option>
                </select>
              </div>
            </div>

            <div class="acc-field">
              <label>Role</label>
              <div class="acc-role-grid four">
                <button
                  v-for="r in GRANT_ROLE_OPTIONS"
                  :key="r.id"
                  type="button"
                  class="acc-role-card"
                  :class="{ active: grantForm.role === r.id }"
                  @click="grantForm.role = r.id"
                >
                  <span class="acc-role-name">{{ r.label }}</span>
                  <span class="acc-role-desc">{{ r.desc }}</span>
                </button>
              </div>
            </div>

            <div class="acc-field">
              <label>Public Key PEM (optional)</label>
              <textarea
                v-model="grantForm.publicKey"
                rows="3"
                placeholder="-----BEGIN PUBLIC KEY-----"
                class="acc-textarea"
              />
            </div>

            <div class="acc-modal-foot">
              <button type="button" class="ui-pill-btn" @click="showGrantModal = false">
                Cancel
              </button>
              <button type="submit" class="ui-pill-btn primary" :disabled="submitting">
                {{ submitting ? "Granting…" : "Grant Access" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Add Registered User Modal -->
    <Teleport to="body">
      <div
        v-if="showAddUserModal"
        class="acc-modal-backdrop"
        @click.self="showAddUserModal = false"
      >
        <div class="acc-modal" role="dialog" aria-modal="true" aria-label="Add Registered User">
          <div class="acc-modal-head">
            <div class="acc-modal-head-copy">
              <div class="acc-modal-ico">
                <HugeiconsIcon :icon="UserAdd01Icon" :size="16" />
              </div>
              <div>
                <div class="acc-modal-title">Add Registered User</div>
                <div class="acc-modal-sub">Invite an existing user to {{ agent.name }}</div>
              </div>
            </div>
            <button
              type="button"
              class="ui-circle-btn sm"
              @click="showAddUserModal = false"
              aria-label="Close"
            >
              <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
            </button>
          </div>

          <form class="acc-modal-body" @submit.prevent="submitAddUser">
            <div class="acc-field">
              <label>Username or Email</label>
              <input
                v-model="addUserForm.identifier"
                placeholder="e.g. alice or alice@example.com"
                required
                class="acc-input"
                autofocus
              />
            </div>

            <div class="acc-field">
              <label>Role &amp; Privileges</label>
              <div class="acc-role-grid">
                <button
                  v-for="r in ROLE_OPTIONS"
                  :key="r.id"
                  type="button"
                  class="acc-role-card"
                  :class="{ active: addUserForm.role === r.id }"
                  @click="addUserForm.role = r.id"
                >
                  <span class="acc-role-name">{{ r.label }}</span>
                  <span class="acc-role-desc">{{ r.desc }}</span>
                </button>
              </div>
            </div>

            <div v-if="addUserForm.role === 'custom'" class="acc-perms-grid">
              <label
                v-for="perm in availablePermissions"
                :key="perm"
                class="acc-perm-chk"
                :class="{ checked: addUserForm.permissions.includes(perm) }"
              >
                <input type="checkbox" :value="perm" v-model="addUserForm.permissions" />
                <span>{{ perm }}</span>
              </label>
            </div>
            <div v-else-if="(rolesMap[addUserForm.role] || []).length" class="acc-role-preview">
              <span
                v-for="perm in rolesMap[addUserForm.role] || []"
                :key="perm"
                class="acc-perm-chip"
              >
                {{ perm }}
              </span>
            </div>

            <div v-if="addUserError" class="acc-inline-err">{{ addUserError }}</div>

            <div class="acc-modal-foot">
              <button type="button" class="ui-pill-btn" @click="showAddUserModal = false">
                Cancel
              </button>
              <button type="submit" class="ui-pill-btn primary" :disabled="submitting">
                {{ submitting ? "Sending Invite…" : "Add User" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- Edit Grant Privileges Modal -->
    <AccessEditGrantModal
      v-model="showEditModal"
      :form="editForm"
      :role-options="ROLE_OPTIONS"
      :roles-map="rolesMap"
      :available-permissions="availablePermissions"
      :error="editError"
      :submitting="submitting"
      @update:role="editForm.role = $event"
      @update:permissions="editForm.permissions = $event"
      @submit="submitEditGrant"
    />
  </div>

  <div v-else class="acc-not-found">
    <p>Computer not found.</p>
    <button type="button" class="ui-pill-btn" @click="router.back()">Go back</button>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from "vue";
import { useRouter } from "vue-router";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import { subscribeWs } from "../helpers/wsClient.js";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import AccessEditGrantModal from "../components/AccessEditGrantModal.vue";
import {
  fetchPcAccess,
  fetchPcInvites,
  fetchPcUserInvites,
  createPcInviteApi,
  createPcUserInviteApi,
  revokePcInviteApi,
  revokePcUserInviteApi,
  grantPcAccessApi,
  updatePcAccessApi,
  revokePcAccessApi,
} from "../helpers/fleetApi.js";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Cancel01Icon,
  Clock01Icon,
  CommandLineIcon,
  Copy01Icon,
  CpuIcon,
  Delete01Icon,
  Key01Icon,
  Link01Icon,
  Mail01Icon,
  PencilEdit01Icon,
  Refresh01Icon,
  Search01Icon,
  SecurityLockIcon,
  Setting06Icon,
  Shield01Icon,
  Tick01Icon,
  UserAdd01Icon,
  UserCircleIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

const props = defineProps({ id: String });
const router = useRouter();
const containerStore = useContainerStore();
const authStore = useAuthStore();
const toastStore = useToastStore();
const { show: confirmDialog } = useConfirm();

const agent = computed(() => containerStore.getContainer(props.id));
const identifier = computed(
  () => agent.value?.name || agent.value?.containerId || props.id,
);

// --- Sidebar & Shared Modals ---
const { isCollapsed: isSidebarCollapsed } = useSidebarStore();
const showNewComputerModal = ref(false);
const showWsSettingsModal = ref(false);
const wsSettingsTab = ref("workspace");

function openWsSettings(tab = "workspace") {
  wsSettingsTab.value = tab;
  showWsSettingsModal.value = true;
}

function openWsSettingsTab(tab) {
  openWsSettings(tab);
}

function onBatchStart({ total, name }) {
  toastStore.add({
    id: "creation-batch",
    title: name ? `Creating "${name}"` : "Creating computers",
    subtitle: `0 / ${total} ready`,
    type: "progress",
    duration: 5000,
  });
}

// --- Role Metadata ---
const ROLE_OPTIONS = [
  { id: "viewer", label: "Viewer", desc: "Read-only view" },
  { id: "contributor", label: "Contributor", desc: "Files, exec & GUI" },
  { id: "operator", label: "Operator", desc: "+ Snapshots & power" },
  { id: "owner", label: "Owner", desc: "Full IAM admin" },
  { id: "custom", label: "Custom", desc: "Pick exact scopes" },
];

const GRANT_ROLE_OPTIONS = ROLE_OPTIONS.filter((r) => r.id !== "custom");

const KIND_FILTERS = [
  { id: "all", label: "All" },
  { id: "user", label: "Users" },
  { id: "agent", label: "Agents" },
];

// --- Core IAM Data & UI State ---
const grants = ref([]);
const invites = ref([]);
const userInvites = ref([]);
const availablePermissions = ref([]);
const rolesMap = ref({});
const loading = ref(false);
const error = ref("");
const submitting = ref(false);

const activeTab = ref("members"); // "members" | "invitations" | "links"
const kindFilter = ref("all"); // "all" | "user" | "agent"
const searchQuery = ref("");

const copiedKey = ref("");
let copyTimer = null;

// --- Quick Share & Quick Invite State ---
const quickLinkRole = ref("contributor");
const quickLinkKind = ref("user");
const quickLinkBusy = ref(false);
const quickLinkResult = ref(null);

const quickUserIdentifier = ref("");
const quickUserRole = ref("contributor");
const quickUserBusy = ref(false);
const quickUserError = ref("");

// --- Modal States ---
const showInviteModal = ref(false);
const createdInviteResult = ref(null);
const invForm = ref({
  kind: "agent",
  role: "contributor",
  permissions: ["pc:view"],
  maxUses: 1,
  expiresInHours: 24,
  createOsUser: false,
});

const showGrantModal = ref(false);
const createdGrantResult = ref(null);
const grantForm = ref({
  name: "",
  kind: "agent",
  role: "contributor",
  publicKey: "",
  createOsUser: false,
});

const showAddUserModal = ref(false);
const addUserError = ref("");
const addUserForm = ref({
  identifier: "",
  role: "contributor",
  permissions: ["pc:view"],
  createOsUser: false,
});

const showEditModal = ref(false);
const editError = ref("");
const editForm = ref({
  principalId: "",
  name: "",
  role: "contributor",
  permissions: [],
  osUser: "",
});

// --- Computed Metrics & Filters ---
const ownerDisplayName = computed(
  () => authStore.principalName || authStore.username || "Workspace Owner",
);

const ownerInitials = computed(() => initialsOf(ownerDisplayName.value));

const humanGrantCount = computed(
  () => grants.value.filter((g) => g.kind === "user").length,
);

const agentGrantCount = computed(
  () => grants.value.filter((g) => g.kind === "agent").length,
);

const pendingUserInviteCount = computed(
  () => userInvites.value.filter((u) => u.status === "pending").length,
);

const showOwnerRow = computed(() => {
  if (kindFilter.value === "agent") return false;
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return true;
  return (
    ownerDisplayName.value.toLowerCase().includes(q) ||
    "owner".includes(q)
  );
});

const filteredGrants = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return grants.value.filter((g) => {
    if (kindFilter.value !== "all" && g.kind !== kindFilter.value) return false;
    if (!q) return true;
    return (
      (g.name || "").toLowerCase().includes(q) ||
      (g.role || "").toLowerCase().includes(q) ||
      (g.kind || "").toLowerCase().includes(q) ||
      (g.osUser || "").toLowerCase().includes(q) ||
      (g.permissions || []).some((p) => p.toLowerCase().includes(q))
    );
  });
});

const filteredUserInvites = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return userInvites.value;
  return userInvites.value.filter((ui) => {
    const r = ui.recipient || {};
    return (
      (r.displayName || "").toLowerCase().includes(q) ||
      (r.username || "").toLowerCase().includes(q) ||
      (r.email || "").toLowerCase().includes(q) ||
      (ui.role || "").toLowerCase().includes(q) ||
      (ui.status || "").toLowerCase().includes(q)
    );
  });
});

const filteredInvites = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return invites.value;
  return invites.value.filter(
    (inv) =>
      (inv.id || "").toLowerCase().includes(q) ||
      (inv.role || "").toLowerCase().includes(q) ||
      (inv.principalKind || "").toLowerCase().includes(q),
  );
});

// --- Helpers ---
function initialsOf(name) {
  const clean = String(name || "?").trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function roleLabel(role) {
  const found = ROLE_OPTIONS.find((r) => r.id === role);
  return found ? found.label : role || "Member";
}

function copyWithFeedback(key, txt) {
  navigator.clipboard?.writeText(txt);
  copiedKey.value = key;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedKey.value = "";
  }, 1800);
  toastStore.add({
    id: `toast-copy-${Date.now()}`,
    title: "Copied to clipboard",
    type: "success",
    duration: 1800,
  });
}

function formatTs(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toISOString().replace("T", " ").slice(0, 16);
}

// --- Data Fetching ---
async function loadAll() {
  if (!agent.value) return;
  loading.value = true;
  error.value = "";
  try {
    const [acc, inv, uInv] = await Promise.all([
      fetchPcAccess(agent.value.hostname, identifier.value),
      fetchPcInvites(agent.value.hostname, identifier.value),
      fetchPcUserInvites(agent.value.hostname, identifier.value).catch(() => ({
        userInvites: [],
      })),
    ]);
    grants.value = acc.grants || [];
    availablePermissions.value = acc.availablePermissions || [];
    rolesMap.value = acc.roles || {};
    invites.value = inv.invites || [];
    userInvites.value = uInv.userInvites || [];
  } catch (err) {
    error.value = err.message || "Failed to load IAM data";
  } finally {
    loading.value = false;
  }
}

// --- Quick Actions ---
async function generateQuickLink() {
  if (!agent.value || quickLinkBusy.value) return;
  quickLinkBusy.value = true;
  try {
    const res = await createPcInviteApi(agent.value.hostname, identifier.value, {
      kind: quickLinkKind.value,
      role: quickLinkRole.value,
      maxUses: 1,
      expiresInHours: 24,
      createOsUser: false,
    });
    quickLinkResult.value = res.invite;
    if (res.invite?.inviteUrl) {
      copyWithFeedback("quick-url", res.invite.inviteUrl);
    }
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-qlink-err-${Date.now()}`,
      title: "Failed to create invite link",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  } finally {
    quickLinkBusy.value = false;
  }
}

async function submitQuickUserInvite() {
  const idVal = quickUserIdentifier.value.trim();
  if (!agent.value || !idVal || quickUserBusy.value) return;
  quickUserError.value = "";
  quickUserBusy.value = true;
  try {
    const res = await createPcUserInviteApi(
      agent.value.hostname,
      identifier.value,
      {
        identifier: idVal,
        role: quickUserRole.value,
        createOsUser: false,
      },
    );
    quickUserIdentifier.value = "";
    toastStore.add({
      id: `toast-quser-${Date.now()}`,
      title: "User invitation sent",
      subtitle: res.message,
      type: "success",
      duration: 3500,
    });
    activeTab.value = "invitations";
    await loadAll();
  } catch (err) {
    quickUserError.value = err.message || "Could not send user invitation";
  } finally {
    quickUserBusy.value = false;
  }
}

// --- Modals & CRUD ---
function openInviteModal() {
  createdInviteResult.value = null;
  invForm.value = {
    kind: "agent",
    role: "contributor",
    permissions: ["pc:view"],
    maxUses: 1,
    expiresInHours: 24,
    createOsUser: false,
  };
  showInviteModal.value = true;
}

async function submitInvite() {
  if (!agent.value || submitting.value) return;
  submitting.value = true;
  try {
    const res = await createPcInviteApi(
      agent.value.hostname,
      identifier.value,
      invForm.value,
    );
    createdInviteResult.value = res.invite;
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-inv-err-${Date.now()}`,
      title: "Failed to create invite",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

function openGrantModal() {
  createdGrantResult.value = null;
  grantForm.value = {
    name: "",
    kind: "agent",
    role: "contributor",
    publicKey: "",
    createOsUser: false,
  };
  showGrantModal.value = true;
}

async function submitGrant() {
  if (!agent.value || submitting.value) return;
  submitting.value = true;
  try {
    const res = await grantPcAccessApi(
      agent.value.hostname,
      identifier.value,
      grantForm.value,
    );
    createdGrantResult.value = res;
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-grant-err-${Date.now()}`,
      title: "Failed to grant access",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

function openAddUserModal() {
  addUserError.value = "";
  addUserForm.value = {
    identifier: "",
    role: "contributor",
    permissions: ["pc:view"],
    createOsUser: false,
  };
  showAddUserModal.value = true;
}

async function submitAddUser() {
  if (!agent.value || submitting.value) return;
  addUserError.value = "";
  submitting.value = true;
  try {
    const payload = {
      identifier: addUserForm.value.identifier.trim(),
      role: addUserForm.value.role,
      createOsUser: addUserForm.value.createOsUser,
      ...(addUserForm.value.role === "custom"
        ? { permissions: addUserForm.value.permissions }
        : {}),
    };
    const res = await createPcUserInviteApi(
      agent.value.hostname,
      identifier.value,
      payload,
    );
    showAddUserModal.value = false;
    activeTab.value = "invitations";
    toastStore.add({
      id: `toast-add-user-${Date.now()}`,
      title: "User invitation sent",
      subtitle: res.message,
      type: "success",
      duration: 3500,
    });
    await loadAll();
  } catch (err) {
    addUserError.value = err.message || "Failed to send user invitation";
    toastStore.add({
      id: `toast-add-user-err-${Date.now()}`,
      title: "Could not add user",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

async function revokeUserInvite(ui) {
  if (!agent.value) return;
  try {
    await revokePcUserInviteApi(agent.value.hostname, identifier.value, ui.id);
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-uinv-rev-${Date.now()}`,
      title: "Action failed",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  }
}

function openEditModal(g) {
  editError.value = "";
  editForm.value = {
    principalId: g.principalId,
    name: g.name,
    role: g.role || "contributor",
    permissions: Array.isArray(g.permissions) ? [...g.permissions] : [],
    osUser: g.osUser || "",
  };
  showEditModal.value = true;
}

async function submitEditGrant() {
  if (!agent.value || submitting.value) return;
  editError.value = "";
  if (editForm.value.role === "custom" && editForm.value.permissions.length === 0) {
    editError.value = "Select at least one permission for a custom role.";
    return;
  }
  submitting.value = true;
  try {
    const payload = {
      role: editForm.value.role,
      osUser: editForm.value.osUser.trim() || null,
      ...(editForm.value.role === "custom"
        ? { permissions: editForm.value.permissions }
        : {}),
    };
    await updatePcAccessApi(
      agent.value.hostname,
      identifier.value,
      editForm.value.principalId,
      payload,
    );
    showEditModal.value = false;
    toastStore.add({
      id: `toast-edit-grant-${Date.now()}`,
      title: `Updated privileges for ${editForm.value.name}`,
      type: "success",
      duration: 2800,
    });
    await loadAll();
  } catch (err) {
    editError.value = err.message || "Failed to update privileges";
    toastStore.add({
      id: `toast-edit-grant-err-${Date.now()}`,
      title: "Update failed",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

async function revokeGrant(g) {
  if (!agent.value) return;
  const ok = await confirmDialog({
    title: "Delete member",
    message: `Delete "${g.name}" from "${agent.value.name}"? This removes their access, session keys, and associated principal.`,
    confirmLabel: "Delete",
  });
  if (!ok) return;
  try {
    const res = await revokePcAccessApi(
      agent.value.hostname,
      identifier.value,
      g.principalId,
    );
    toastStore.add({
      id: `toast-rev-${Date.now()}`,
      title: res?.message || `Deleted ${g.name}`,
      type: "success",
      duration: 2800,
    });
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-rev-err-${Date.now()}`,
      title: "Delete failed",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  }
}

async function revokeInvite(inv) {
  if (!agent.value) return;
  const memberNote =
    inv.useCount > 0
      ? ` This will also delete all members who joined through this link (${inv.useCount} use${inv.useCount === 1 ? "" : "s"}) and their associated principals.`
      : " Any members associated with this link and their associated principals will also be deleted.";
  const ok = await confirmDialog({
    title: "Delete invite link",
    message: `Delete invite #${inv.id.slice(0, 8)}?${memberNote}`,
    confirmLabel: "Delete",
  });
  if (!ok) return;
  try {
    const res = await revokePcInviteApi(agent.value.hostname, identifier.value, inv.id);
    toastStore.add({
      id: `toast-inv-rev-${Date.now()}`,
      title: res?.message || "Invite deleted",
      type: "success",
      duration: 3000,
    });
    await loadAll();
  } catch (err) {
    toastStore.add({
      id: `toast-inv-rev-${Date.now()}`,
      title: "Delete failed",
      subtitle: err.message,
      type: "error",
      duration: 4000,
    });
  }
}

watch(agent, (val) => {
  if (val) loadAll();
});

let unsubWs = null;

onMounted(() => {
  if (agent.value) loadAll();
  unsubWs = subscribeWs((msg) => {
    if (
      msg.type === "iam:updated" &&
      agent.value &&
      msg.data?.containerName === agent.value.name
    ) {
      loadAll();
    }
  });
});

onBeforeUnmount(() => {
  unsubWs?.();
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style src="../assets/css/ComputerAccessView.css"></style>
