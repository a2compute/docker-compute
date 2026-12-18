<!--
  Notification sender avatar component.
  - System notification -> A2Compute logo
  - User notification with avatar -> static user avatar image
  - User notification without avatar -> first two letters of username
-->
<template>
  <div
    class="notif-avatar"
    :class="{ 'is-system': isSystemNotification, 'is-initials': !isSystemNotification && !showImage }"
    :style="avatarStyle"
    :title="avatarTitle"
  >
    <img
      v-if="isSystemNotification"
      :src="a2Logo"
      alt="A2Compute"
      class="notif-avatar-img notif-logo-img"
    />
    <img
      v-else-if="showImage"
      :src="resolvedSrc"
      :alt="avatarTitle"
      class="notif-avatar-img"
      @error="imgFailed = true"
    />
    <span v-else class="notif-avatar-initials">{{ initials }}</span>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { pickPaletteColor, resolveAvatarUrl } from "../helpers/utils.js";
import a2Logo from "../assets/images/logo.jpg";

const props = defineProps({
  notification: { type: Object, required: true },
  size: { type: Number, default: 34 },
});

const imgFailed = ref(false);

const isSystemNotification = computed(() => {
  const n = props.notification || {};
  return Boolean(
    n.isSystem ||
      n.type === "system" ||
      (!n.senderUid && !n.senderPrincipalId),
  );
});

const resolvedSrc = computed(() =>
  isSystemNotification.value
    ? null
    : resolveAvatarUrl(props.notification?.senderAvatarUrl || null),
);

watch(resolvedSrc, () => {
  imgFailed.value = false;
});

const showImage = computed(() => Boolean(resolvedSrc.value && !imgFailed.value));

const initials = computed(() => {
  const n = props.notification || {};
  const raw = String(n.senderUsername || n.senderName || "US").trim();
  const clean = raw.replace(/^@+/, "");
  return (clean.slice(0, 2) || "US").toUpperCase();
});

const avatarTitle = computed(() => {
  if (isSystemNotification.value) return "A2Compute System";
  const n = props.notification || {};
  return n.senderDisplayName || n.senderName || n.senderUsername || "User";
});

const avatarStyle = computed(() => {
  const px = `${props.size}px`;
  const fontSize = `${Math.max(10, Math.round(props.size * 0.36))}px`;
  const base = {
    width: px,
    height: px,
    fontSize,
  };
  if (!isSystemNotification.value && !showImage.value) {
    const key = props.notification?.senderUsername || props.notification?.senderName || "u";
    const accent = pickPaletteColor(key);
    base.background = `linear-gradient(135deg, ${accent}33, ${accent}1a)`;
    base.borderColor = `${accent}55`;
    base.color = accent;
  }
  return base;
});
</script>

<style scoped>
.notif-avatar {
  border-radius: 50%;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid #2b2b36;
  background: #14141a;
  user-select: none;
}

.notif-avatar.is-system {
  background: #09090c;
  border-color: rgba(56, 189, 248, 0.38);
}

.notif-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.notif-logo-img {
  padding: 2px;
  border-radius: 50%;
}

.notif-avatar-initials {
  font-family: var(--font-ui);
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1;
}
</style>
