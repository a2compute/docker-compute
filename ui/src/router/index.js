/**
 * Vue Router configuration and global authentication / RBAC navigation guard
 * for the A2compute web UI.
 *
 * Enforces session hydration, public landing/docs access, invite flows,
 * fleet-level management checks, and per-computer IAM permission redirects.
 *
 * @example
 * import router from "./router";
 * app.use(router);
 */
import { createRouter, createWebHistory } from "vue-router";
import LandingView from "../views/LandingView.vue";
import DocsLayout from "../views/docs/DocsLayout.vue";
import FleetView from "../views/FleetView.vue";
import WorkspaceView from "../views/WorkspaceView.vue";
import ComputerViewOnly from "../views/ComputerViewOnly.vue";
import ComputerUsageView from "../views/ComputerUsageView.vue";
import ComputerHistoryView from "../views/ComputerHistoryView.vue";
import ComputerSnapshotsView from "../views/ComputerSnapshotsView.vue";
import ComputerSchedulesView from "../views/ComputerSchedulesView.vue";
import ComputerAccessView from "../views/ComputerAccessView.vue";
import ComputerAnalyticsView from "../views/ComputerAnalyticsView.vue";
import InviteAcceptView from "../views/InviteAcceptView.vue";
import LoginView from "../views/LoginView.vue";
import ProfileView from "../views/ProfileView.vue";
import SsoApproveView from "../views/SsoApproveView.vue";
import NotificationsView from "../views/NotificationsView.vue";
import NetworkView from "../views/NetworkView.vue";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useContainerStore } from "../stores/useContainerStore.js";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/login", component: LoginView },
    { path: "/profile", component: ProfileView },
    { path: "/sso/approve", component: SsoApproveView },
    { path: "/notifications", component: NotificationsView },
    { path: "/", component: LandingView },
    { path: "/docs", redirect: "/docs/introduction" },
    { path: "/docs/:slug(.*)+", component: DocsLayout },
    { path: "/dashboard", component: FleetView },
    { path: "/collab", component: FleetView },
    { path: "/computer/:id", component: WorkspaceView, props: true },
    { path: "/computer/:id/view", component: ComputerViewOnly, props: true },
    { path: "/computer/:id/usage", component: ComputerUsageView, props: true },
    { path: "/computer/:id/history", component: ComputerHistoryView, props: true },
    { path: "/computer/:id/snapshots", component: ComputerSnapshotsView, props: true },
    { path: "/computer/:id/schedules", component: ComputerSchedulesView, props: true },
    { path: "/computer/:id/access", component: ComputerAccessView, props: true },
    { path: "/computer/:id/analytics", component: ComputerAnalyticsView, props: true },
    { path: "/invite/:token", component: InviteAcceptView, props: true },
    { path: "/network", component: NetworkView },
  ],
});

/**
 * Global navigation guard that authenticates the active user session and
 * enforces fleet- and computer-level IAM permissions before entering routes.
 *
 * @param {import("vue-router").RouteLocationNormalized} to - Target route being navigated to.
 * @returns {Promise<boolean | string | { path: string, query?: Record<string, string> }>} `true` to allow navigation, or a redirect path/location object.
 */
router.beforeEach(async (to) => {
  // Always allow invite acceptance route
  if (to.path.startsWith("/invite/")) return true;

  const authStore = useAuthStore();
  if (!authStore.loaded) {
    await authStore.refresh().catch(() => {});
  }

  // Public interactive landing page and documentation portal
  if (to.path === "/" || to.path === "/docs" || to.path.startsWith("/docs/")) {
    return true;
  }

  // Redirect unauthenticated users to /login (when auth is required)
  if (to.path === "/login") {
    if (!authStore.authenticated) return true;
    const redirect = to.query?.redirect ? String(to.query.redirect) : "/dashboard";
    return redirect.startsWith("/") ? redirect : "/dashboard";
  }
  if (!authStore.authenticated) {
    return { path: "/login", query: to.fullPath !== "/dashboard" ? { redirect: to.fullPath } : undefined };
  }

  // Profile & SSO approval require a registered UserAccount
  if (to.path === "/profile" || to.path === "/sso/approve") {
    return authStore.hasAccount ? true : "/dashboard";
  }

  // Notifications page loads its own inbox immediately without blocking on container fetch
  if (to.path === "/notifications") {
    return true;
  }

  const containerStore = useContainerStore();
  if (containerStore.containers.length === 0) {
    await containerStore.fetchFromApi();
  }

  // Invite-only collaborators cannot access fleet-wide Network management
  if (!authStore.canManageFleet && to.path === "/network") {
    return "/dashboard";
  }

  const pcId = to.params?.id;
  if (pcId) {
    const agent = containerStore.getContainer(pcId);
    if (!agent) return "/dashboard";

    if (to.path.endsWith("/access") && !authStore.hasPermission(agent, "pc:iam:admin")) {
      return `/computer/${pcId}`;
    }
    if (to.path.endsWith("/snapshots") && !authStore.hasPermission(agent, "pc:snapshots:read")) {
      return `/computer/${pcId}`;
    }
    if (
      to.path === `/computer/${pcId}` &&
      !authStore.hasPermission(agent, "pc:gui") &&
      !authStore.hasPermission(agent, "pc:exec")
    ) {
      return `/computer/${pcId}/view`;
    }
  }

  return true;
});

export default router;
