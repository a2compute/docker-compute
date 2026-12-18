#!/bin/bash
#
# entrypoint.sh
#
# Starts TigerVNC (display :99 / port 5999) with XFCE4 + noVNC web proxy on port 6080.
# This script is the Docker ENTRYPOINT — it keeps the container alive.
#
# Key behaviour: VNC server is wrapped in a restart loop so that logging out
# of the XFCE4 session automatically relaunches it, making re-login possible.
#
# Environment variables (all optional, have defaults):
#   VNC_RESOLUTION   Screen size       (default: 1280x768)
#   VNC_DEPTH        Colour depth      (default: 24)
#   VNC_DISPLAY      X display number  (default: 99  →  port 5999)
#   NOVNC_PORT       noVNC web UI port (default: 6080)
#   VNC_RESTART_DELAY  Seconds to wait between VNC restarts (default: 2)
#

# --- Pre-boot snapshot restore hook (runs before VNC/PTY/audio start) ---
if [ -x /snapshot_hook.sh ]; then
    /snapshot_hook.sh
fi

# Do NOT use set -e here — we want the restart loop to keep going even if
# vncserver exits with a non-zero code (e.g. after a clean logout).

# VNC_RESOLUTION="${VNC_RESOLUTION:-1024x768}"
VNC_RESOLUTION="${VNC_RESOLUTION:-1280x768}"
# VNC_RESOLUTION="${VNC_RESOLUTION:-1920x1080}"
VNC_DEPTH="${VNC_DEPTH:-24}"
VNC_DISPLAY="${VNC_DISPLAY:-99}"
VNC_PORT=$((5900 + VNC_DISPLAY))
NOVNC_PORT="${NOVNC_PORT:-6080}"
VNC_RESTART_DELAY="${VNC_RESTART_DELAY:-2}"
VNC_PASSWORD="${VNC_PASSWORD:-ubuntu}"
CUSTOM_HOSTNAME="${VNC_HOSTNAME:-}"

# --- Parse command-line arguments (e.g. --passwd 'htem43j' --hostname 'userhost') ---
while [[ $# -gt 0 ]]; do
    case "$1" in
        --passwd|--password|-p)
            VNC_PASSWORD="$2"
            shift 2
            ;;
        --hostname|-h)
            CUSTOM_HOSTNAME="$2"
            shift 2
            ;;
        *)
            shift
            ;;
    esac
done

# --- Update VNC Password ---
if [ -n "${VNC_PASSWORD}" ]; then
    mkdir -p /root/.vnc
    echo "${VNC_PASSWORD}" | vncpasswd -f > /root/.vnc/passwd
    chmod 600 /root/.vnc/passwd
fi

echo "============================================================"
echo "  Ubuntu XFCE4 + TigerVNC + noVNC"
echo "  Hostname   : ${CUSTOM_HOSTNAME}"
echo "  Resolution : ${VNC_RESOLUTION}"
echo "  VNC port   : ${VNC_PORT}  (display :${VNC_DISPLAY})"
echo "  noVNC port : ${NOVNC_PORT}"
echo "============================================================"

# --- Helper: clean up stale X locks and kill any old VNC server ---
cleanup_vnc() {
    vncserver -kill :${VNC_DISPLAY} 2>/dev/null || true
    rm -f /tmp/.X${VNC_DISPLAY}-lock /tmp/.X11-unix/X${VNC_DISPLAY} 2>/dev/null || true
    sleep 1
}

# --- Start noVNC proxy once (stays up across VNC restarts) ---
start_novnc() {
    # Kill any existing noVNC proxy first
    pkill -f novnc_proxy 2>/dev/null || true
    sleep 1
    /opt/noVNC/utils/novnc_proxy \
        --vnc 127.0.0.1:${VNC_PORT} \
        --listen ${NOVNC_PORT} \
        > /var/log/novnc.log 2>&1 &
    NOVNC_PID=$!
    echo "🌐 noVNC proxy started (PID ${NOVNC_PID}) on port ${NOVNC_PORT}"
}

# --- Initial cleanup and noVNC startup ---
cleanup_vnc
start_novnc

echo ""
echo "============================================================"
echo "  Open browser: http://localhost:${NOVNC_PORT}/vnc.html"
echo "  VNC password: ${VNC_PASSWORD}"
echo "  (Session auto-restarts after logout)"
echo "============================================================"
echo ""

# Start the Python PTY WebSocket server on port 7080.
# Start the Python PTY WebSocket server as root so that bash sessions
# have full system access (apk, service management, etc.).
# The alpine user has NOPASSWD:ALL sudo, so no password is needed.
python3 /pty_server.py &

# Start PulseAudio with a virtual sink (no physical audio hardware in container)
pulseaudio --daemonize --exit-idle-time=-1 --system=false 2>/dev/null || true
sleep 1
pactl load-module module-null-sink sink_name=VirtualSink sink_properties=device.description=VirtualSink 2>/dev/null || true
pactl set-default-sink VirtualSink 2>/dev/null || true

# Start WebSocket audio streaming server on port 5050
python3 /audio_server.py &

# --- VNC restart loop ---
# vncserver itself exits immediately after spawning Xtigervnc, so we watch
# the Xtigervnc process directly and restart the whole vncserver stack when it
# dies (which happens on XFCE4 logout).
SESSION=0
while true; do
    SESSION=$((SESSION + 1))
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] 🚀 Starting VNC session #${SESSION}..."

    # Clean up before each start
    cleanup_vnc

    # Launch VNC server (this returns immediately; Xtigervnc runs in background)
    vncserver :${VNC_DISPLAY} \
        -geometry "${VNC_RESOLUTION}" \
        -depth "${VNC_DEPTH}" \
        -FrameRate 30 \
        -SecurityTypes VncAuth 2>&1

    # Give Xtigervnc time to register its process
    sleep 2

    # Find the Xtigervnc process and wait for it to exit
    XVNC_PID=$(pgrep -f "Xtigervnc :${VNC_DISPLAY}" 2>/dev/null || true)

    if [ -n "${XVNC_PID}" ]; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] ✅ Xtigervnc running (PID ${XVNC_PID}), waiting for session to end..."
        # Block until the Xtigervnc process exits (i.e. user logs out)
        tail --pid="${XVNC_PID}" -f /dev/null 2>/dev/null || true
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] 🔄 VNC session ended. Restarting in ${VNC_RESTART_DELAY}s..."
    else
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] ⚠️  Xtigervnc did not start. Retrying in ${VNC_RESTART_DELAY}s..."
    fi

    sleep "${VNC_RESTART_DELAY}"
done