<!--
  Virtual Networks & Topology Console (`/network`).
  Provides Zone Cards and an interactive SVG Topology Map for managing Docker
  networks, inspecting subnets/gateways/IPs, and attaching or detaching PCs.
-->
<template>
  <div class="network-page">
    <!-- Top Header -->
    <PageHeader
      back-to="/dashboard"
      back-title="Back to computers"
      :crumbs="[
        { label: 'Computers', to: '/dashboard' },
        { label: 'Networks', icon: NetworkIcon },
      ]"
      :status="`${visibleNetworks.length} subnet${visibleNetworks.length === 1 ? '' : 's'}`"
      status-tone="live"
    >
      <template #actions>
        <!-- Search -->
        <div class="net-search-wrap">
          <HugeiconsIcon :icon="Search01Icon" :size="13" class="net-search-ico" />
          <input
            v-model="searchQuery"
            type="text"
            class="net-search-input"
            placeholder="Filter networks, IPs, PCs…"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="net-search-clear"
            aria-label="Clear filter"
            @click="searchQuery = ''"
          >
            <HugeiconsIcon :icon="Cancel01Icon" :size="11" />
          </button>
        </div>

        <!-- View Mode Switcher -->
        <div class="net-view-switch" role="tablist" aria-label="View mode">
          <div
            class="net-view-indicator"
            :class="{ right: viewMode === 'topology' }"
            aria-hidden="true"
          />
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'zones'"
            class="net-view-btn"
            :class="{ active: viewMode === 'zones' }"
            @click="viewMode = 'zones'"
          >
            <HugeiconsIcon :icon="GridViewIcon" :size="13" />
            <span>Zones</span>
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'topology'"
            class="net-view-btn"
            :class="{ active: viewMode === 'topology' }"
            @click="viewMode = 'topology'"
          >
            <HugeiconsIcon :icon="HierarchyIcon" :size="13" />
            <span>Topology</span>
          </button>
        </div>

        <!-- Refresh -->
        <button
          type="button"
          class="ui-circle-btn"
          :disabled="store.loading"
          title="Refresh networks"
          aria-label="Refresh networks"
          @click="refreshAll"
        >
          <HugeiconsIcon
            :icon="Refresh01Icon"
            :size="14"
            :class="{ spinning: store.loading }"
          />
        </button>

        <!-- Primary Create CTA -->
        <button type="button" class="ui-pill-btn primary" @click="openCreateModal">
          <HugeiconsIcon :icon="Add01Icon" :size="14" />
          <span>New Network</span>
        </button>
      </template>
    </PageHeader>

    <!-- Main Split Workspace -->
    <div class="net-body">
      <FleetSidebar
        v-model:collapsed="isSidebarCollapsed"
        @new-computer="showNewComputerModal = true"
        @open-ws-settings="openWsSettings()"
        @open-ws-settings-tab="openWsSettingsTab"
      />

      <div class="net-workspace">
      <!-- Left Canvas -->
      <main class="net-canvas" @click.self="selected = null">
        <div class="net-canvas-grid" aria-hidden="true" />

        <div class="net-canvas-inner">
          <!-- Telemetry Overview Strip -->
          <section class="net-stats-strip" aria-label="Network summary">
            <div class="net-stat-card">
              <div class="net-stat-ico indigo">
                <HugeiconsIcon :icon="Router01Icon" :size="30" />
              </div>
              <div class="net-stat-copy">
                <span class="net-stat-val">{{ visibleNetworks.length }}</span>
                <span class="net-stat-label">Active Networks</span>
              </div>
            </div>

            <div class="net-stat-card">
              <div class="net-stat-ico emerald">
                <HugeiconsIcon :icon="ComputerIcon" :size="30" />
              </div>
              <div class="net-stat-copy">
                <span class="net-stat-val">{{ uniqueConnectedCount }}</span>
                <span class="net-stat-label">Connected PCs</span>
              </div>
            </div>

            <div class="net-stat-card">
              <div class="net-stat-ico sky">
                <HugeiconsIcon :icon="Layers01Icon" :size="30" />
              </div>
              <div class="net-stat-copy">
                <span class="net-stat-val">{{ multiHomedCount }}</span>
                <span class="net-stat-label">Multi-Homed PCs</span>
              </div>
            </div>

            <div class="net-stat-card">
              <div class="net-stat-ico amber">
                <HugeiconsIcon :icon="Shield01Icon" :size="30" />
              </div>
              <div class="net-stat-copy">
                <span class="net-stat-val">{{ customNetworkCount }}</span>
                <span class="net-stat-label">Custom Subnets</span>
              </div>
            </div>
          </section>

          <!-- Fetch Error Banner -->
          <div v-if="store.error" class="net-global-error">
            <span>{{ store.error }}</span>
            <button type="button" class="ui-pill-btn xs danger" @click="refreshAll">
              Retry
            </button>
          </div>

          <!-- Loading Skeleton -->
          <div
            v-if="store.loading && visibleNetworks.length === 0"
            class="net-skeleton-list"
          >
            <div v-for="i in 2" :key="i" class="net-skeleton-card" />
          </div>

          <!-- Empty Workspace State -->
          <div
            v-else-if="filteredNetworks.length === 0"
            class="net-canvas-empty"
          >
            <div class="net-empty-badge">
              <HugeiconsIcon :icon="NetworkIcon" :size="24" />
            </div>
            <h2>
              {{
                searchQuery
                  ? "No matching networks or computers"
                  : "No virtual networks found"
              }}
            </h2>
            <p>
              {{
                searchQuery
                  ? `Nothing matched "${searchQuery}". Try a different name, IP, or subnet.`
                  : "Create an isolated bridge network to connect agents and computers on a private subnet."
              }}
            </p>
            <button
              v-if="searchQuery"
              type="button"
              class="ui-pill-btn"
              @click="searchQuery = ''"
            >
              Clear filter
            </button>
            <button
              v-else
              type="button"
              class="ui-pill-btn primary"
              @click="openCreateModal"
            >
              <HugeiconsIcon :icon="Add01Icon" :size="14" />
              <span>Create first network</span>
            </button>
          </div>

          <!-- MODE A: ZONES VIEW -->
          <div v-else-if="viewMode === 'zones'" class="net-zones-list">
            <article
              v-for="network in filteredNetworks"
              :key="network.name"
              class="net-zone"
              :class="[
                networkAccentClass(network),
                {
                  selected:
                    selected?.type === 'network' &&
                    selected.data.name === network.name,
                  dimmed:
                    hoveredComputer &&
                    !network.containers.some((c) => c.name === hoveredComputer),
                },
              ]"
              @click="selectNetwork(network)"
            >
              <!-- Zone Header -->
              <div class="net-zone-header">
                <div class="net-zone-title-wrap">
                  <div class="net-zone-icon" :class="networkAccentClass(network)">
                    <HugeiconsIcon :icon="Router01Icon" :size="30" />
                  </div>
                  <div class="net-zone-identity">
                    <div class="net-zone-name-row">
                      <span class="net-zone-name">{{ network.name }}</span>
                      <span
                        v-if="network.name === 'bridge'"
                        class="net-badge badge-default"
                        >Default</span
                      >
                      <span class="net-badge badge-driver">{{
                        network.driver
                      }}</span>
                      <span
                        v-if="network.internal"
                        class="net-badge badge-internal"
                      >
                        <HugeiconsIcon :icon="LockIcon" :size="10" />
                        Internal
                      </span>
                    </div>
                    <div class="net-zone-meta">
                      <button
                        v-if="network.subnet"
                        type="button"
                        class="net-meta-chip"
                        title="Copy subnet CIDR"
                        @click.stop="copyValue('sub:' + network.name, network.subnet)"
                      >
                        <span class="meta-k">CIDR</span>
                        <code>{{ network.subnet }}</code>
                        <HugeiconsIcon
                          :icon="copiedKey === 'sub:' + network.name ? Tick01Icon : Copy01Icon"
                          :size="10"
                          class="meta-copy-ico"
                        />
                      </button>
                      <button
                        v-if="network.gateway"
                        type="button"
                        class="net-meta-chip"
                        title="Copy gateway IP"
                        @click.stop="copyValue('gw:' + network.name, network.gateway)"
                      >
                        <span class="meta-k">GW</span>
                        <code>{{ network.gateway }}</code>
                        <HugeiconsIcon
                          :icon="copiedKey === 'gw:' + network.name ? Tick01Icon : Copy01Icon"
                          :size="10"
                          class="meta-copy-ico"
                        />
                      </button>
                      <span v-if="network.id" class="net-meta-id">
                        #{{ network.id }}
                      </span>
                    </div>
                  </div>
                </div>

                <div class="net-zone-right">
                  <span class="net-zone-count">
                    {{ network.containers.length }}
                    {{ network.containers.length === 1 ? "computer" : "computers" }}
                  </span>
                  <button
                    v-if="availableContainersForNetwork(network).length > 0"
                    type="button"
                    class="ui-pill-btn sm"
                    title="Attach a computer to this network"
                    @click.stop="focusAttachForNetwork(network)"
                  >
                    <HugeiconsIcon :icon="Plug01Icon" :size="12" />
                    <span>Attach</span>
                  </button>
                </div>
              </div>

              <!-- Zone Body: Nodes Grid -->
              <div class="net-zone-body">
                <div
                  v-if="network.containers.length === 0"
                  class="net-empty-zone"
                >
                  <span>No computers attached to this subnet yet.</span>
                  <button
                    v-if="availableContainersForNetwork(network).length > 0"
                    type="button"
                    class="ui-pill-btn sm"
                    @click.stop="focusAttachForNetwork(network)"
                  >
                    <HugeiconsIcon :icon="Link01Icon" :size="12" />
                    Attach computer
                  </button>
                </div>

                <div v-else class="net-nodes-grid">
                  <div
                    v-for="node in network.containers"
                    :key="node.id"
                    class="net-node-card"
                    :class="[
                      nodeStatusClass(node),
                      {
                        selected:
                          selected?.type === 'node' &&
                          selected.data.name === node.name &&
                          selected.network === network.name,
                        'peer-highlight':
                          (hoveredComputer && hoveredComputer === node.name) ||
                          (selected?.type === 'node' &&
                            selected.data.name === node.name &&
                            selected.network !== network.name),
                      },
                    ]"
                    @mouseenter="hoveredComputer = node.name"
                    @mouseleave="hoveredComputer = null"
                    @click.stop="selectNode(node, network)"
                  >
                    <div class="net-node-top">
                      <div class="net-node-ico-wrap">
                        <HugeiconsIcon
                          :icon="nodeIsTerminal(node) ? TerminalIcon : ComputerIcon"
                          :size="20"
                        />
                        <span class="net-status-dot" :class="nodeStatusClass(node)" />
                      </div>
                      <div class="net-node-title-col">
                        <span class="net-node-name" :title="node.name">
                          {{ node.name }}
                        </span>
                        <span class="net-node-kind">
                          {{ nodeIsTerminal(node) ? "Terminal" : "Desktop" }}
                          <span v-if="isNodeStopped(node)" class="net-node-offline-tag">
                            · Offline
                          </span>
                        </span>
                      </div>
                      <span
                        v-if="networksForContainer(node.name).length > 1"
                        class="net-multihome-pill"
                        :title="`Connected to ${networksForContainer(node.name).length} networks`"
                      >
                        {{ networksForContainer(node.name).length }} nets
                      </span>
                    </div>

                    <div class="net-node-foot">
                      <button
                        type="button"
                        class="net-ip-copy"
                        :title="
                          stripCidr(node.ipv4)
                            ? 'Copy IPv4 address'
                            : isNodeStopped(node)
                              ? 'Computer is stopped (offline)'
                              : 'No IPv4 assigned'
                        "
                        @click.stop="
                          stripCidr(node.ipv4) &&
                          copyValue(
                            `ip:${network.name}:${node.name}`,
                            stripCidr(node.ipv4),
                          )
                        "
                      >
                        <code>{{
                          stripCidr(node.ipv4) ||
                          (isNodeStopped(node) ? "Offline" : "No IP")
                        }}</code>
                        <HugeiconsIcon
                          v-if="stripCidr(node.ipv4)"
                          :icon="
                            copiedKey === `ip:${network.name}:${node.name}`
                              ? Tick01Icon
                              : Copy01Icon
                          "
                          :size="11"
                          class="net-ip-copy-ico"
                          :class="{
                            copied:
                              copiedKey === `ip:${network.name}:${node.name}`,
                          }"
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <!-- MODE B: INTERACTIVE TOPOLOGY MAP -->
          <section v-else class="net-topo-shell">
            <div class="net-topo-toolbar">
              <div class="net-topo-legend">
                <span class="legend-item">
                  <i class="dot-emerald" /> Default Bridge
                </span>
                <span class="legend-item">
                  <i class="dot-indigo" /> Custom Subnet
                </span>
                <span class="legend-item">
                  <i class="dot-sky" /> Multi-Homed PC
                </span>
                <span class="legend-item">
                  <i class="dot-offline" /> Offline / Stopped PC
                </span>
              </div>
              <span class="net-topo-hint">
                Hover or click any network, computer, or cable to trace paths
              </span>
            </div>

            <div class="net-topo-scroll">
              <div
                class="net-topo-stage"
                :style="{
                  width: topoLayout.width + 'px',
                  height: topoLayout.height + 'px',
                }"
              >
                <!-- Column Headers -->
                <div class="topo-col-label" style="left: 16px">
                  NETWORKS ({{ topoLayout.nets.length }})
                </div>
                <div class="topo-col-label" style="left: 548px">
                  COMPUTERS ({{ topoLayout.pcs.length }})
                </div>

                <!-- SVG Connections Layer -->
                <svg
                  class="net-topo-svg"
                  :width="topoLayout.width"
                  :height="topoLayout.height"
                  :viewBox="`0 0 ${topoLayout.width} ${topoLayout.height}`"
                >
                  <g
                    v-for="link in topoLayout.links"
                    :key="link.key"
                    class="topo-link-group"
                    :class="{
                      active: isTopoLinkActive(link),
                      dimmed: hasTopoFocus && !isTopoLinkActive(link),
                      'link-emerald': link.networkName === 'bridge',
                      'link-offline': isNodeStopped(link.node),
                    }"
                    @mouseenter="hoveredLinkKey = link.key"
                    @mouseleave="hoveredLinkKey = null"
                    @click.stop="selectTopoLink(link)"
                  >
                    <!-- Invisible wider hit target -->
                    <path :d="link.path" class="topo-link-hit" />
                    <!-- Base wire -->
                    <path :d="link.path" class="topo-link-base" />
                    <!-- Animated pulse wire when active (online only) -->
                    <path
                      v-if="isTopoLinkActive(link) && !isNodeStopped(link.node)"
                      :d="link.path"
                      class="topo-link-flow"
                    />
                    <!-- Endpoint ports -->
                    <circle :cx="link.x1" :cy="link.y1" r="3.5" class="topo-port" />
                    <circle :cx="link.x2" :cy="link.y2" r="3.5" class="topo-port" />
                  </g>
                </svg>

                <!-- Floating IP labels for active links -->
                <div
                  v-for="link in activeTopoLinksWithIp"
                  :key="'lbl-' + link.key"
                  class="topo-ip-pill"
                  :class="{ emerald: link.networkName === 'bridge' }"
                  :style="{
                    left: link.mx + 'px',
                    top: link.my + 'px',
                  }"
                >
                  {{ link.ip }}
                </div>

                <!-- Left Column: Network Hub Cards -->
                <button
                  v-for="item in topoLayout.nets"
                  :key="item.network.name"
                  type="button"
                  class="topo-net-card"
                  :class="[
                    networkAccentClass(item.network),
                    {
                      selected:
                        selected?.type === 'network' &&
                        selected.data.name === item.network.name,
                      highlighted: isTopoNetworkHighlighted(item.network.name),
                      dimmed:
                        hasTopoFocus &&
                        !isTopoNetworkHighlighted(item.network.name),
                    },
                  ]"
                  :style="{
                    left: item.x + 'px',
                    top: item.y + 'px',
                    width: item.w + 'px',
                    height: item.h + 'px',
                  }"
                  @mouseenter="hoveredNetwork = item.network.name"
                  @mouseleave="hoveredNetwork = null"
                  @click.stop="selectNetwork(item.network)"
                >
                  <div class="topo-card-head">
                    <div class="net-zone-icon sm" :class="networkAccentClass(item.network)">
                      <HugeiconsIcon :icon="Router01Icon" :size="13" />
                    </div>
                    <span class="topo-card-name">{{ item.network.name }}</span>
                    <span class="net-badge badge-driver">{{ item.network.driver }}</span>
                  </div>
                  <div class="topo-card-meta">
                    <code>{{ item.network.subnet || "Auto subnet" }}</code>
                    <span>·</span>
                    <span>{{ item.network.containers.length }} PC{{ item.network.containers.length === 1 ? "" : "s" }}</span>
                  </div>
                </button>

                <!-- Right Column: Computer Nodes -->
                <button
                  v-for="item in topoLayout.pcs"
                  :key="item.name"
                  type="button"
                  class="topo-pc-card"
                  :class="[
                    nodeStatusClass(item.primaryNode),
                    {
                      selected:
                        selected?.type === 'node' &&
                        selected.data.name === item.name,
                      highlighted: isTopoPcHighlighted(item.name),
                      dimmed: hasTopoFocus && !isTopoPcHighlighted(item.name),
                    },
                  ]"
                  :style="{
                    left: item.x + 'px',
                    top: item.y + 'px',
                    width: item.w + 'px',
                    height: item.h + 'px',
                  }"
                  @mouseenter="hoveredComputer = item.name"
                  @mouseleave="hoveredComputer = null"
                  @click.stop="selectNode(item.primaryNode, item.primaryNetwork)"
                >
                  <div class="topo-card-head">
                    <div class="net-node-ico-wrap sm">
                      <HugeiconsIcon
                        :icon="nodeIsTerminal(item.primaryNode) ? TerminalIcon : ComputerIcon"
                        :size="13"
                      />
                      <span
                        class="net-status-dot"
                        :class="nodeStatusClass(item.primaryNode)"
                      />
                    </div>
                    <span class="topo-card-name">{{ item.name }}</span>
                    <span
                      v-if="item.networkCount > 1"
                      class="net-multihome-pill"
                    >
                      {{ item.networkCount }} nets
                    </span>
                  </div>
                  <div class="topo-card-meta">
                    <code>{{
                      item.primaryIp ||
                      (isNodeStopped(item.primaryNode) ? "Offline" : "No IP")
                    }}</code>
                    <span v-if="item.networkCount > 1" class="topo-extra">
                      +{{ item.networkCount - 1 }} more
                    </span>
                  </div>
                </button>

                <!-- Empty PCs placeholder inside topology -->
                <div
                  v-if="topoLayout.pcs.length === 0"
                  class="topo-no-pcs"
                >
                  <HugeiconsIcon :icon="ComputerIcon" :size="20" />
                  <span>No computers connected yet.<br />Select a network on the left to attach one.</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      <!-- Right Inspector Drawer -->
      <aside class="net-detail" aria-label="Inspector">
        <Transition name="inspector-fade" mode="out-in">
          <!-- Nothing Selected: Overview & CLI Quick Guide -->
          <div v-if="!selected" key="empty" class="net-detail-empty">
            <div class="inspector-empty-icon">
              <HugeiconsIcon :icon="NetworkIcon" :size="22" />
            </div>
            <h3>Network Inspector</h3>
            <p>
              Select any network zone or computer node to view subnets,
              interfaces, IPv4/MAC addresses, and manage connections.
            </p>

            <!-- <div class="inspector-tips">
              <div class="inspector-tip-title">CLI Shortcuts</div>
              <button
                type="button"
                class="inspector-cli-btn"
                title="Copy command"
                @click="copyValue('cli:ls', 'a2compute network ls')"
              >
                <HugeiconsIcon :icon="CommandLineIcon" :size="13" class="cli-ico" />
                <code>a2compute network ls</code>
                <HugeiconsIcon
                  :icon="copiedKey === 'cli:ls' ? Tick01Icon : Copy01Icon"
                  :size="12"
                  class="cli-copy"
                />
              </button>
              <button
                type="button"
                class="inspector-cli-btn"
                title="Copy command"
                @click="copyValue('cli:create', 'a2compute network create --name agent-net')"
              >
                <HugeiconsIcon :icon="CommandLineIcon" :size="13" class="cli-ico" />
                <code>a2compute network create --name agent-net</code>
                <HugeiconsIcon
                  :icon="copiedKey === 'cli:create' ? Tick01Icon : Copy01Icon"
                  :size="12"
                  class="cli-copy"
                />
              </button>
            </div> -->
          </div>

          <!-- Network Inspector -->
          <div
            v-else-if="selected.type === 'network'"
            :key="'net:' + selected.data.name"
            class="net-detail-pane"
          >
            <div class="net-detail-header">
              <div class="net-detail-head-top">
                <span class="net-detail-type">
                  <HugeiconsIcon :icon="Router01Icon" :size="12" />
                  Network
                </span>
                <button
                  type="button"
                  class="ui-circle-btn sm"
                  title="Close inspector"
                  aria-label="Close inspector"
                  @click="selected = null"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
                </button>
              </div>
              <div class="net-detail-name-row">
                <div class="net-detail-name">{{ selected.data.name }}</div>
                <span
                  v-if="selected.data.name === 'bridge'"
                  class="net-badge badge-default"
                  >Default</span
                >
              </div>
              <button
                v-if="selected.data.id"
                type="button"
                class="net-detail-id"
                title="Copy network ID"
                @click="copyValue('nid:' + selected.data.id, selected.data.id)"
              >
                <span>ID: {{ selected.data.id }}</span>
                <HugeiconsIcon
                  :icon="copiedKey === 'nid:' + selected.data.id ? Tick01Icon : Copy01Icon"
                  :size="11"
                />
              </button>
            </div>

            <div class="net-detail-body">
              <div v-if="actionError" class="net-error-banner">
                {{ actionError }}
              </div>

              <!-- 2x2 Spec Grid -->
              <div class="net-spec-grid">
                <div class="net-spec-cell">
                  <span class="net-spec-k">Driver</span>
                  <span class="net-spec-v">{{ selected.data.driver }}</span>
                </div>
                <div class="net-spec-cell">
                  <span class="net-spec-k">Scope</span>
                  <span class="net-spec-v">{{ selected.data.scope }}</span>
                </div>
                <div class="net-spec-cell">
                  <span class="net-spec-k">Subnet</span>
                  <button
                    v-if="selected.data.subnet"
                    type="button"
                    class="net-spec-copy"
                    @click="copyValue('spec:sub', selected.data.subnet)"
                  >
                    <code>{{ selected.data.subnet }}</code>
                    <HugeiconsIcon
                      :icon="copiedKey === 'spec:sub' ? Tick01Icon : Copy01Icon"
                      :size="11"
                    />
                  </button>
                  <span v-else class="net-spec-v muted">—</span>
                </div>
                <div class="net-spec-cell">
                  <span class="net-spec-k">Gateway</span>
                  <button
                    v-if="selected.data.gateway"
                    type="button"
                    class="net-spec-copy"
                    @click="copyValue('spec:gw', selected.data.gateway)"
                  >
                    <code>{{ selected.data.gateway }}</code>
                    <HugeiconsIcon
                      :icon="copiedKey === 'spec:gw' ? Tick01Icon : Copy01Icon"
                      :size="11"
                    />
                  </button>
                  <span v-else class="net-spec-v muted">—</span>
                </div>
              </div>

              <!-- Connected Computers -->
              <div class="net-detail-section">
                <div class="net-detail-section-head">
                  <span class="net-detail-section-title">Connected Computers</span>
                  <span class="net-section-pill">{{
                    selected.data.containers.length
                  }}</span>
                </div>

                <div
                  v-if="selected.data.containers.length === 0"
                  class="net-detail-none"
                >
                  No computers connected to this network.
                </div>

                <div v-else class="net-detail-list">
                  <div
                    v-for="c in selected.data.containers"
                    :key="c.id"
                    class="net-detail-item"
                  >
                    <button
                      type="button"
                      class="net-item-main"
                      title="Inspect computer"
                      @click="selectNode(c, selected.data)"
                    >
                      <span class="net-item-ico-wrap">
                        <HugeiconsIcon
                          :icon="nodeIsTerminal(c) ? TerminalIcon : ComputerIcon"
                          :size="13"
                          class="net-item-ico"
                        />
                        <span
                          class="net-status-dot xs"
                          :class="nodeStatusClass(c)"
                          :title="nodeStatusLabel(c)"
                        />
                      </span>
                      <div class="net-item-text">
                        <span class="net-item-name">{{ c.name }}</span>
                        <code class="net-item-ip">{{
                          stripCidr(c.ipv4) || (isNodeStopped(c) ? "Offline" : "—")
                        }}</code>
                      </div>
                    </button>

                    <button
                      v-if="
                        selected.data.name !== 'bridge' ||
                        networksForContainer(c.name).length > 1
                      "
                      type="button"
                      class="ui-circle-btn sm danger"
                      :disabled="
                        actionLoading || selected.data.name === 'bridge'
                      "
                      :title="
                        selected.data.name === 'bridge'
                          ? 'Default bridge is required for VNC & terminal ports'
                          : `Disconnect ${c.name}`
                      "
                      @click="doDisconnect(selected.data.name, c.name)"
                    >
                      <HugeiconsIcon
                        :icon="selected.data.name === 'bridge' ? LockIcon : Unlink01Icon"
                        :size="12"
                      />
                    </button>
                    <span
                      v-else
                      class="net-lock-chip"
                      title="Default bridge is required for VNC, terminal & audio ports"
                    >
                      <HugeiconsIcon :icon="LockIcon" :size="11" />
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Footer Actions -->
            <div class="net-detail-footer">
              <div class="net-detail-section-title">Attach Computer</div>
              <div
                v-if="availableContainersForNetwork(selected.data).length === 0"
                class="net-detail-none compact"
              >
                All owned computers are already attached.
              </div>
              <div v-else class="net-connect-row">
                <select
                  ref="attachSelectRef"
                  v-model="connectTarget"
                  class="net-connect-select"
                >
                  <option value="" disabled>Select computer…</option>
                  <option
                    v-for="c in availableContainersForNetwork(selected.data)"
                    :key="c.name"
                    :value="c.name"
                  >
                    {{ c.name }}
                  </option>
                </select>
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  :disabled="!connectTarget || actionLoading"
                  @click="doConnect(selected.data.name, connectTarget)"
                >
                  <HugeiconsIcon :icon="Link01Icon" :size="13" />
                  Connect
                </button>
              </div>

              <button
                type="button"
                class="ui-pill-btn full danger"
                :disabled="
                  actionLoading ||
                  selected.data.name === 'bridge' ||
                  selected.data.containers.length > 0
                "
                :title="
                  selected.data.name === 'bridge'
                    ? 'Built-in Docker bridge cannot be deleted'
                    : selected.data.containers.length > 0
                      ? 'Disconnect all computers before deleting this network'
                      : 'Delete network'
                "
                @click="doDeleteNetwork(selected.data.name)"
              >
                <HugeiconsIcon :icon="Delete02Icon" :size="13" />
                <span>
                  {{
                    selected.data.name === "bridge"
                      ? "Built-in Network (Protected)"
                      : selected.data.containers.length > 0
                        ? `Disconnect ${selected.data.containers.length} PC${selected.data.containers.length === 1 ? "" : "s"} to Delete`
                        : "Delete Network"
                  }}
                </span>
              </button>
            </div>
          </div>

          <!-- Computer Node Inspector -->
          <div
            v-else-if="selected.type === 'node'"
            :key="'node:' + selected.data.name + ':' + selected.network"
            class="net-detail-pane"
          >
            <div class="net-detail-header">
              <div class="net-detail-head-top">
                <span class="net-detail-type">
                  <HugeiconsIcon
                    :icon="nodeIsTerminal(selected.data) ? TerminalIcon : ComputerIcon"
                    :size="12"
                  />
                  Computer Interface
                </span>
                <button
                  type="button"
                  class="ui-circle-btn sm"
                  title="Close inspector"
                  aria-label="Close inspector"
                  @click="selected = null"
                >
                  <HugeiconsIcon :icon="Cancel01Icon" :size="13" />
                </button>
              </div>

              <div class="net-detail-name-row">
                <span
                  class="net-status-dot lg"
                  :class="nodeStatusClass(selected.data)"
                  :title="nodeStatusLabel(selected.data)"
                />
                <div class="net-detail-name">{{ selected.data.name }}</div>
                <span
                  class="net-badge"
                  :class="isNodeStopped(selected.data) ? 'badge-offline' : 'badge-online'"
                >
                  {{ nodeStatusLabel(selected.data) }}
                </span>
              </div>

              <button
                v-if="selectedAgent"
                type="button"
                class="ui-pill-btn primary sm full"
                @click="router.push(`/computer/${selectedAgent.id}`)"
              >
                <span>Open Workspace</span>
                <HugeiconsIcon :icon="ArrowUpRight01Icon" :size="13" />
              </button>
            </div>

            <div class="net-detail-body">
              <div v-if="actionError" class="net-error-banner">
                {{ actionError }}
              </div>

              <!-- Interface Spec Grid -->
              <div class="net-spec-grid">
                <div class="net-spec-cell">
                  <span class="net-spec-k">Active Subnet</span>
                  <span class="net-spec-v">{{ selected.network }}</span>
                </div>
                <div class="net-spec-cell">
                  <span class="net-spec-k">IPv4 Address</span>
                  <button
                    v-if="stripCidr(selected.data.ipv4)"
                    type="button"
                    class="net-spec-copy"
                    @click="copyValue('node:ip', stripCidr(selected.data.ipv4))"
                  >
                    <code>{{ stripCidr(selected.data.ipv4) }}</code>
                    <HugeiconsIcon
                      :icon="copiedKey === 'node:ip' ? Tick01Icon : Copy01Icon"
                      :size="11"
                    />
                  </button>
                  <span v-else class="net-spec-v muted">—</span>
                </div>
                <div v-if="selected.data.mac" class="net-spec-cell span-2">
                  <span class="net-spec-k">MAC Address</span>
                  <button
                    type="button"
                    class="net-spec-copy"
                    @click="copyValue('node:mac', selected.data.mac)"
                  >
                    <code>{{ selected.data.mac }}</code>
                    <HugeiconsIcon
                      :icon="copiedKey === 'node:mac' ? Tick01Icon : Copy01Icon"
                      :size="11"
                    />
                  </button>
                </div>
                <div v-if="selected.data.ipv6" class="net-spec-cell span-2">
                  <span class="net-spec-k">IPv6 Address</span>
                  <button
                    type="button"
                    class="net-spec-copy"
                    @click="copyValue('node:ip6', stripCidr(selected.data.ipv6))"
                  >
                    <code>{{ stripCidr(selected.data.ipv6) }}</code>
                    <HugeiconsIcon
                      :icon="copiedKey === 'node:ip6' ? Tick01Icon : Copy01Icon"
                      :size="11"
                    />
                  </button>
                </div>
              </div>

              <!-- All Attached Networks -->
              <div class="net-detail-section">
                <div class="net-detail-section-head">
                  <span class="net-detail-section-title">Attached Networks</span>
                  <span class="net-section-pill">{{
                    networksForContainer(selected.data.name).length
                  }}</span>
                </div>

                <div class="net-detail-list">
                  <div
                    v-for="net in networksForContainer(selected.data.name)"
                    :key="net.name"
                    class="net-detail-item"
                    :class="{ current: net.name === selected.network }"
                  >
                    <button
                      type="button"
                      class="net-item-main"
                      title="Inspect this network"
                      @click="jumpToNetwork(net.name)"
                    >
                      <HugeiconsIcon
                        :icon="Router01Icon"
                        :size="13"
                        class="net-item-ico"
                      />
                      <div class="net-item-text">
                        <span class="net-item-name">{{ net.name }}</span>
                        <code class="net-item-ip">{{
                          stripCidr(net.ipv4) || "—"
                        }}</code>
                      </div>
                    </button>

                    <button
                      v-if="
                        net.name !== 'bridge' &&
                        networksForContainer(selected.data.name).length > 1
                      "
                      type="button"
                      class="ui-circle-btn sm danger"
                      :disabled="actionLoading"
                      :title="`Disconnect from ${net.name}`"
                      @click="doDisconnect(net.name, selected.data.name)"
                    >
                      <HugeiconsIcon :icon="Unlink01Icon" :size="12" />
                    </button>
                    <span
                      v-else-if="net.name === 'bridge'"
                      class="net-lock-chip"
                      title="VNC, terminal, and audio port mappings require this network"
                    >
                      <HugeiconsIcon :icon="LockIcon" :size="11" />
                      <span>Ports</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div class="net-detail-footer">
              <div class="net-detail-section-title">Connect to Another Network</div>
              <div
                v-if="
                  availableNetworksForContainer(selected.data.name).length === 0
                "
                class="net-detail-none compact"
              >
                Connected to all available networks.
              </div>
              <div v-else class="net-connect-row">
                <select v-model="connectTarget" class="net-connect-select">
                  <option value="" disabled>Select network…</option>
                  <option
                    v-for="net in availableNetworksForContainer(
                      selected.data.name,
                    )"
                    :key="net.name"
                    :value="net.name"
                  >
                    {{ net.name }}
                  </option>
                </select>
                <button
                  type="button"
                  class="ui-pill-btn primary"
                  :disabled="!connectTarget || actionLoading"
                  @click="doConnect(connectTarget, selected.data.name)"
                >
                  <HugeiconsIcon :icon="Link01Icon" :size="13" />
                  Connect
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </aside>
      </div>
    </div>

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

    <!-- Create Network Modal -->
    <NetworkCreateModal
      v-model="showAddModal"
      :loading="actionLoading"
      :error="modalError"
      @submit="submitCreate"
      @clear-error="modalError = ''"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from "vue";
import { useRouter } from "vue-router";
import { useNetworkStore } from "../stores/useNetworkStore.js";
import { useConfirm } from "../helpers/useConfirm.js";
import { subscribeWs } from "../helpers/wsClient.js";
import { useContainerStore } from "../stores/useContainerStore.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useToastStore } from "../stores/useToastStore.js";
import { useSidebarStore } from "../stores/useSidebarStore.js";
import PageHeader from "../components/PageHeader.vue";
import FleetSidebar from "../components/FleetSidebar.vue";
import NewComputerModal from "../components/NewComputerModal.vue";
import WorkspaceSettingsModal from "../components/WorkspaceSettingsModal.vue";
import NetworkCreateModal from "../components/NetworkCreateModal.vue";
import { HugeiconsIcon } from "@hugeicons/vue";
import {
  Add01Icon,
  ArrowUpRight01Icon,
  Cancel01Icon,
  ComputerIcon,
  Copy01Icon,
  Delete02Icon,
  GridViewIcon,
  HierarchyIcon,
  Layers01Icon,
  Link01Icon,
  LockIcon,
  NetworkIcon,
  Plug01Icon,
  Refresh01Icon,
  Router01Icon,
  Search01Icon,
  Shield01Icon,
  TerminalIcon,
  Tick01Icon,
  Unlink01Icon,
} from "@hugeicons/core-free-icons";

const router = useRouter();
const store = useNetworkStore();
const { show: confirmDialog } = useConfirm();
const containerStore = useContainerStore();
const authStore = useAuthStore();
const toastStore = useToastStore();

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

// --- UI State ---
const viewMode = ref("topology"); // "zones" | "topology"
const searchQuery = ref("");
const selected = ref(null); // { type: 'network'|'node', data, network? }
const hoveredComputer = ref(null);
const hoveredNetwork = ref(null);
const hoveredLinkKey = ref(null);

const connectTarget = ref("");
const attachSelectRef = ref(null);
const actionLoading = ref(false);
const actionError = ref("");
const copiedKey = ref("");
let copyTimer = null;

// --- Create Network Modal ---
const showAddModal = ref(false);
const modalError = ref("");

function openCreateModal() {
  modalError.value = "";
  showAddModal.value = true;
}

async function submitCreate({ name, driver }) {
  if (!name) {
    modalError.value = "Network name is required.";
    return;
  }
  actionLoading.value = true;
  try {
    await store.create(name, driver);
    showAddModal.value = false;
    modalError.value = "";
    const created = visibleNetworks.value.find((n) => n.name === name);
    if (created) selectNetwork(created);
  } catch (e) {
    modalError.value = e.message;
  } finally {
    actionLoading.value = false;
  }
}

// --- Selection & Copy helpers ---
function selectNetwork(network) {
  selected.value = { type: "network", data: network };
  connectTarget.value = "";
  actionError.value = "";
}

function selectNode(node, network) {
  selected.value = { type: "node", data: node, network: network.name };
  connectTarget.value = "";
  actionError.value = "";
}

function focusAttachForNetwork(network) {
  selectNetwork(network);
  nextTick(() => attachSelectRef.value?.focus());
}

function jumpToNetwork(networkName) {
  const net = visibleNetworks.value.find((n) => n.name === networkName);
  if (net) selectNetwork(net);
}

async function copyValue(key, text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(String(text));
  } catch {
    /* ignore */
  }
  copiedKey.value = key;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedKey.value = "";
  }, 1500);
}

async function refreshAll() {
  await Promise.all([
    store.fetch(),
    containerStore.fetchFromApi?.(),
  ]);
  syncSelectionAfterFetch();
}

function syncSelectionAfterFetch() {
  if (!selected.value) return;
  if (selected.value.type === "network") {
    const updated = visibleNetworks.value.find(
      (n) => n.name === selected.value.data?.name,
    );
    selected.value = updated ? { type: "network", data: updated } : null;
  } else if (selected.value.type === "node") {
    const pcName = selected.value.data?.name;
    const preferredNet = visibleNetworks.value.find(
      (n) =>
        n.name === selected.value.network &&
        n.containers.some((c) => c.name === pcName),
    );
    const fallbackNet =
      preferredNet ||
      visibleNetworks.value.find((n) =>
        n.containers.some((c) => c.name === pcName),
      );
    if (fallbackNet) {
      const updatedNode = fallbackNet.containers.find(
        (c) => c.name === pcName,
      );
      selected.value = {
        type: "node",
        data: updatedNode,
        network: fallbackNet.name,
      };
    } else {
      selected.value = null;
    }
  }
}

// --- Network Actions ---
async function doConnect(networkName, containerName) {
  actionLoading.value = true;
  actionError.value = "";
  try {
    await store.connect(networkName, containerName);
    connectTarget.value = "";
    syncSelectionAfterFetch();
  } catch (e) {
    actionError.value = e.message;
  } finally {
    actionLoading.value = false;
  }
}

async function doDisconnect(networkName, containerName) {
  actionLoading.value = true;
  actionError.value = "";
  try {
    await store.disconnect(networkName, containerName);
    connectTarget.value = "";
    syncSelectionAfterFetch();
  } catch (e) {
    actionError.value = e.message;
  } finally {
    actionLoading.value = false;
  }
}

async function doDeleteNetwork(name) {
  if (
    !(await confirmDialog({
      title: "Delete network",
      message: `Delete network "${name}"? All containers must be disconnected first.`,
      confirmLabel: "Delete",
      type: "danger",
    }))
  )
    return;
  actionLoading.value = true;
  actionError.value = "";
  try {
    await store.remove(name);
    selected.value = null;
  } catch (e) {
    actionError.value = e.message;
  } finally {
    actionLoading.value = false;
  }
}

// --- Computed Data ---
function stripCidr(ip) {
  if (!ip) return "";
  return ip.split("/")[0];
}

const ownedContainers = computed(() =>
  containerStore.containers.filter((c) => authStore.isOwnerOf(c)),
);

function isOwnedNetworkNode(node) {
  if (authStore.isSystemOwner) return true;
  return ownedContainers.value.some(
    (c) =>
      c.name === node.name ||
      (node.id && c.containerId?.startsWith(node.id)),
  );
}

const visibleNetworks = computed(() =>
  store.networks.map((net) => ({
    ...net,
    containers: (net.containers || []).filter(isOwnedNetworkNode),
  })),
);

const filteredNetworks = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return visibleNetworks.value;
  return visibleNetworks.value.filter((net) => {
    if (
      net.name.toLowerCase().includes(q) ||
      (net.driver || "").toLowerCase().includes(q) ||
      (net.subnet || "").toLowerCase().includes(q) ||
      (net.gateway || "").toLowerCase().includes(q) ||
      (net.id || "").toLowerCase().includes(q)
    ) {
      return true;
    }
    return net.containers.some(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.ipv4 || "").toLowerCase().includes(q),
    );
  });
});

// Summary metrics
const computerMembershipMap = computed(() => {
  const map = new Map();
  for (const net of visibleNetworks.value) {
    for (const c of net.containers) {
      if (!map.has(c.name)) map.set(c.name, []);
      map.get(c.name).push({ network: net, node: c });
    }
  }
  return map;
});

const uniqueConnectedCount = computed(() => computerMembershipMap.value.size);

const multiHomedCount = computed(() => {
  let count = 0;
  for (const list of computerMembershipMap.value.values()) {
    if (list.length > 1) count++;
  }
  return count;
});

const customNetworkCount = computed(
  () => visibleNetworks.value.filter((n) => n.name !== "bridge").length,
);

const selectedAgent = computed(() => {
  if (selected.value?.type !== "node") return null;
  const node = selected.value.data;
  return (
    containerStore.containers.find(
      (c) => c.name === node.name || c.containerId?.startsWith(node.id),
    ) || null
  );
});

function availableContainersForNetwork(network) {
  const onNet = new Set(network.containers.map((c) => c.name));
  return ownedContainers.value.filter((c) => !onNet.has(c.name));
}

function availableNetworksForContainer(containerName) {
  const onNets = new Set(
    visibleNetworks.value
      .filter((n) => n.containers.some((c) => c.name === containerName))
      .map((n) => n.name),
  );
  return visibleNetworks.value.filter((n) => !onNets.has(n.name));
}

function networksForContainer(containerName) {
  return visibleNetworks.value
    .filter((n) => n.containers.some((c) => c.name === containerName))
    .map((n) => {
      const c = n.containers.find((c) => c.name === containerName);
      return { name: n.name, ipv4: c?.ipv4 };
    });
}

function findAgentForNode(node) {
  return containerStore.containers.find(
    (c) => c.name === node.name || c.containerId?.startsWith(node.id),
  );
}

function nodeIsTerminal(node) {
  return findAgentForNode(node)?.type === "terminal";
}

function getNodeStatus(node) {
  const agent = findAgentForNode(node);
  if (node?.status) return String(node.status).toLowerCase();
  if (agent?.status) return String(agent.status).toLowerCase();
  if (agent?.pending) return "pending";
  return "running";
}

function isNodeStopped(node) {
  const st = getNodeStatus(node);
  return /exit|stop|dead|created|off/i.test(st);
}

function nodeStatusLabel(node) {
  const agent = findAgentForNode(node);
  const st = getNodeStatus(node);
  if (/exit|stop|dead|created|off/i.test(st)) return "Offline";
  if (st === "paused") return "Paused";
  if (agent?.pending || st === "pending" || st === "restarting") return "Starting";
  return "Online";
}

function nodeStatusClass(node) {
  const agent = findAgentForNode(node);
  const st = getNodeStatus(node);
  if (/exit|stop|dead|created|off/i.test(st)) return "status-stopped";
  if (agent?.pending || st === "pending" || st === "restarting" || st === "paused") {
    return "status-pending";
  }
  return "status-running";
}

function networkAccentClass(network) {
  if (network.name === "bridge") return "accent-emerald";
  if (network.internal) return "accent-amber";
  if (network.driver === "overlay" || network.driver === "macvlan")
    return "accent-sky";
  return "accent-indigo";
}

// --- Interactive Topology Layout (Deterministic SVG + HTML) ---
const topoLayout = computed(() => {
  const STAGE_W = 820;
  const NET_X = 16;
  const NET_W = 264;
  const NET_H = 78;
  const NET_GAP = 14;
  const PC_W = 256;
  const PC_H = 68;
  const PC_GAP = 12;
  const PC_X = STAGE_W - PC_W - 16; // 548
  const TOP_PAD = 42;
  const BOT_PAD = 24;

  const netsSource = filteredNetworks.value;
  // Build deduplicated computers across filtered networks
  const pcMap = new Map();
  for (const net of netsSource) {
    for (const node of net.containers) {
      if (!pcMap.has(node.name)) {
        pcMap.set(node.name, {
          name: node.name,
          primaryNode: node,
          primaryNetwork: net,
          primaryIp: stripCidr(node.ipv4),
          networkCount: 1,
        });
      } else {
        pcMap.get(node.name).networkCount++;
      }
    }
  }
  const pcsSource = Array.from(pcMap.values());

  const netsTotalH =
    netsSource.length * NET_H + Math.max(0, netsSource.length - 1) * NET_GAP;
  const pcsTotalH =
    pcsSource.length * PC_H + Math.max(0, pcsSource.length - 1) * PC_GAP;
  const innerH = Math.max(netsTotalH, pcsTotalH, 240);
  const height = TOP_PAD + innerH + BOT_PAD;

  const netStartY = TOP_PAD + (innerH - netsTotalH) / 2;
  const pcStartY = TOP_PAD + (innerH - pcsTotalH) / 2;

  const nets = netsSource.map((network, i) => {
    const y = Math.round(netStartY + i * (NET_H + NET_GAP));
    return {
      network,
      x: NET_X,
      y,
      w: NET_W,
      h: NET_H,
      portX: NET_X + NET_W,
      portY: y + NET_H / 2,
    };
  });

  const pcs = pcsSource.map((pc, j) => {
    const y = Math.round(pcStartY + j * (PC_H + PC_GAP));
    return {
      ...pc,
      x: PC_X,
      y,
      w: PC_W,
      h: PC_H,
      portX: PC_X,
      portY: y + PC_H / 2,
    };
  });

  const pcPosMap = new Map(pcs.map((p) => [p.name, p]));

  const links = [];
  for (const netItem of nets) {
    for (const node of netItem.network.containers) {
      const pcItem = pcPosMap.get(node.name);
      if (!pcItem) continue;
      const x1 = netItem.portX;
      const y1 = netItem.portY;
      const x2 = pcItem.portX;
      const y2 = pcItem.portY;
      const span = x2 - x1;
      const cx1 = x1 + span * 0.46;
      const cx2 = x2 - span * 0.46;
      links.push({
        key: `${netItem.network.name}::${node.name}`,
        networkName: netItem.network.name,
        network: netItem.network,
        pcName: node.name,
        node,
        ip: stripCidr(node.ipv4),
        x1,
        y1,
        x2,
        y2,
        mx: Math.round((x1 + x2) / 2),
        my: Math.round((y1 + y2) / 2),
        path: `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`,
      });
    }
  }

  return { width: STAGE_W, height, nets, pcs, links };
});

const hasTopoFocus = computed(
  () =>
    Boolean(
      hoveredNetwork.value ||
        hoveredComputer.value ||
        hoveredLinkKey.value ||
        selected.value,
    ),
);

function isTopoLinkActive(link) {
  if (hoveredLinkKey.value) return hoveredLinkKey.value === link.key;
  if (hoveredNetwork.value) return hoveredNetwork.value === link.networkName;
  if (hoveredComputer.value) return hoveredComputer.value === link.pcName;
  if (selected.value?.type === "network")
    return selected.value.data.name === link.networkName;
  if (selected.value?.type === "node")
    return selected.value.data.name === link.pcName;
  return false;
}

function isTopoNetworkHighlighted(networkName) {
  if (hoveredNetwork.value) return hoveredNetwork.value === networkName;
  if (hoveredLinkKey.value)
    return hoveredLinkKey.value.startsWith(`${networkName}::`);
  if (hoveredComputer.value) {
    return topoLayout.value.links.some(
      (l) => l.networkName === networkName && l.pcName === hoveredComputer.value,
    );
  }
  if (selected.value?.type === "network")
    return selected.value.data.name === networkName;
  if (selected.value?.type === "node") {
    return topoLayout.value.links.some(
      (l) =>
        l.networkName === networkName &&
        l.pcName === selected.value.data.name,
    );
  }
  return true;
}

function isTopoPcHighlighted(pcName) {
  if (hoveredComputer.value) return hoveredComputer.value === pcName;
  if (hoveredLinkKey.value)
    return hoveredLinkKey.value.endsWith(`::${pcName}`);
  if (hoveredNetwork.value) {
    return topoLayout.value.links.some(
      (l) => l.pcName === pcName && l.networkName === hoveredNetwork.value,
    );
  }
  if (selected.value?.type === "node") return selected.value.data.name === pcName;
  if (selected.value?.type === "network") {
    return topoLayout.value.links.some(
      (l) =>
        l.pcName === pcName &&
        l.networkName === selected.value.data.name,
    );
  }
  return true;
}

const activeTopoLinksWithIp = computed(() => {
  if (!hasTopoFocus.value) return [];
  return topoLayout.value.links.filter((l) => l.ip && isTopoLinkActive(l));
});

function selectTopoLink(link) {
  selectNode(link.node, link.network);
}

// --- Lifecycle ---
let unsubscribeWs = null;

onMounted(() => {
  store.fetch();
  containerStore.fetchFromApi?.();

  unsubscribeWs = subscribeWs((msg) => {
    if (
      msg.type === "container:updated" ||
      msg.type === "container:created" ||
      msg.type === "container:deleted"
    ) {
      if (msg.type === "container:updated" && msg.data?.name && msg.data?.status) {
        for (const net of store.networks) {
          for (const c of net.containers || []) {
            if (c.name === msg.data.name) {
              c.status = msg.data.status;
            }
          }
        }
      }
      store.fetch().then(syncSelectionAfterFetch);
    }
  });
});

onBeforeUnmount(() => {
  unsubscribeWs?.();
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style src="../assets/css/NetworkView.css" scoped></style>
