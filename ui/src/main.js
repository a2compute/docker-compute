import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import router from "./router/index.js";
import { loadRuntimeConfig } from "./helpers/utils.js";
import "./style.css";

const pinia = createPinia();

// create a persistent memory custom plugin for the Pinia using localstorage
pinia.use((context) => {
  const storeId = context.store.$id;
  if (storeId === "auth") return; // Never trust stale cached identity across refreshes

  const serializer = {
    serialize: JSON.stringify,
    deserialize: JSON.parse,
  };

  // with this all the stores now automatically have a function called "logout"
  context.store.logout = function () {
    this.$reset();
    localStorage.removeItem(storeId);
  };

  // Sync store state from localStorage
  const fromStorage = serializer.deserialize(
    window.localStorage.getItem(storeId),
  );
  if (fromStorage) {
    context.store.$patch(fromStorage);
  }

  // Listen for changes and update localStorage
  context.store.$subscribe((mutation, state) => {
    window.localStorage.setItem(storeId, serializer.serialize(state));
  });
});

loadRuntimeConfig().finally(() => {
  createApp(App).use(pinia).use(router).mount("#app");
});
