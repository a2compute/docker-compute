<template>
  <RouterView />
  <ToastContainer />
  <ConfirmDialog />
</template>

<script setup>
// App bootstrap: loads stores from localStorage synchronously, then syncs
// from the vncAPI in the background so the UI is never blank on first paint.
// Also opens a persistent WebSocket to receive real-time broadcast events.
import { onMounted, onBeforeUnmount } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import { useWorkspaceStore } from "./stores/useWorkspaceStore.js";
import { useContainerStore } from "./stores/useContainerStore.js";
import { useAuthStore } from "./stores/useAuthStore.js";
import { useNotificationStore } from "./stores/useNotificationStore.js";
import {
  connect as wsConnect,
  disconnect as wsDisconnect,
  setMessageHandler as wsSetMessageHandler,
} from "./helpers/wsClient.js";
import { requestPermission, notify } from "./helpers/notify.js";
import { useToastStore } from "./stores/useToastStore.js";
import ToastContainer from "./components/ToastContainer.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const containerStore = useContainerStore();
const notificationStore = useNotificationStore();
const toastStore = useToastStore();

// Pinia plugin in main.js already restored state from localStorage.
// Just kick off polling for any containers that were still pending.
containerStore.initPolling();

function handleWsMessage(msg) {
  switch (msg.type) {
    case "container:created":
      containerStore.syncContainer(msg.data);
      // no toast — the creation progress toast in FleetView already covers this
      break;

    case "container:updated":
      containerStore.syncContainer(msg.data);
      _dispatchLifecycleToast(msg.data);
      _notifyOs(msg.data);
      break;

    case "container:deleted": {
      const { id, name, dockerId } = msg.data || {};
      // Resolve display name BEFORE removing from store
      const existing =
        (id && containerStore.getContainer(id)) ||
        (name && containerStore.getContainer(name)) ||
        (dockerId && containerStore.getContainer(dockerId));
      const displayName = existing?.name || name || "Unknown";
      const matchKeys = new Set(
        [id, name, dockerId, existing?.id, existing?.name, existing?.containerId].filter(
          Boolean,
        ),
      );
      containerStore.removeContainer(id, name, dockerId);
      if (route.params?.id && matchKeys.has(String(route.params.id))) {
        router.push("/dashboard");
      }
      toastStore.update(`toast-delete-${displayName}`, {
        title: `${displayName} deleted`,
        type: "success",
        duration: 3000,
      });
      notify("PC Deleted", displayName);
      break;
    }

    case "workspace:created":
    case "workspace:updated":
      workspaceStore.syncWorkspace(msg.data);
      break;
    case "workspace:deleted":
      workspaceStore.dropWorkspace(msg.data.id);
      break;

    case "notification:created":
      notificationStore.handleWsCreated(msg.data);
      break;

    case "notification:updated":
      notificationStore.handleWsUpdated(msg.data);
      break;

    case "iam:updated":
      if (msg.data?.principalId && authStore.principal?.id === msg.data.principalId) {
        containerStore.fetchFromApi();
      }
      break;
  }
}

/**
 * Resolves the WebSocket payload to a completion toast.
 * If a matching pending toast exists (created by a UI action), it morphs into
 * a success toast in place. If none exists (e.g. triggered by CLI), a fresh
 * success toast is added instead — toastStore.update() handles both cases.
 */
function _dispatchLifecycleToast(data) {
  const agent = containerStore.getContainer(data.name);
  const name = agent?.name || data.name || "Unknown";
  const action = data.action || data.status;

  const completions = {
    stopped: [`toast-stop-${name}`, `${name} stopped`],
    running: [`toast-start-${name}`, `${name} started`],
    restarted: [`toast-restart-${name}`, `${name} restarted`],
    paused: [`toast-pause-${name}`, `${name} paused`],
  };

  const entry = completions[action];
  if (entry) {
    toastStore.update(entry[0], {
      title: entry[1],
      type: "success",
      duration: 3000,
    });
  }
}

/** OS-level push notification (separate from in-app toasts). */
function _notifyOs(data) {
  const agent = containerStore.getContainer(data.name);
  const name = agent?.name || data.name || "Unknown";
  const action = data.action || data.status;
  const labels = {
    stopped: "PC Stopped",
    running: "PC Started",
    restarted: "PC Restarted",
    paused: "PC Paused",
  };
  const title = labels[action];
  if (title) notify(title, name);
}

onMounted(async () => {
  wsSetMessageHandler(handleWsMessage);
  requestPermission();
  await authStore.refresh();
  if (authStore.authenticated) {
    workspaceStore.fetchFromApi();
    containerStore.fetchFromApi();
    notificationStore.fetchNotifications();
    wsConnect(handleWsMessage);
  }
});

onBeforeUnmount(() => {
  wsDisconnect();
});
</script>
