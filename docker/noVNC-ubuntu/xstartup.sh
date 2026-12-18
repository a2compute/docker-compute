#!/bin/bash
unset SESSION_MANAGER
unset DBUS_SESSION_BUS_ADDRESS
export XKL_XMODMAP_DISABLE=1
export NO_AT_BRIDGE=1
eval $(dbus-launch --sh-syntax --exit-with-session)
export DBUS_SESSION_BUS_ADDRESS

WALLPAPER="${WALLPAPER:-/usr/share/backgrounds/xfce/w5.jpg}"

# Trust curated desktop shortcuts so XFCE never shows "Untrusted launcher" prompts
for f in /root/Desktop/*.desktop; do
  [ -f "$f" ] || continue
  chmod +x "$f" 2>/dev/null || true
  gio set -t string "$f" metadata::xfce-exe-checksum "$(sha256sum "$f" | awk '{print $1}')" 2>/dev/null || true
  gio set "$f" metadata::trusted true 2>/dev/null || true
done

# Apply wallpaper + clean desktop settings after XFCE desktop loads
(
  sleep 4
  for monitor in VNC-0 monitorVNC-0 monitor0 monitor; do
    xfconf-query -c xfce4-desktop \
      -p /backdrop/screen0/${monitor}/workspace0/last-image \
      --create -t string -s "${WALLPAPER}" 2>/dev/null || true
    xfconf-query -c xfce4-desktop \
      -p /backdrop/screen0/${monitor}/workspace0/image-style \
      --create -t int -s 5 2>/dev/null || true
  done
  xfdesktop --reload 2>/dev/null || true
) &

exec startxfce4
