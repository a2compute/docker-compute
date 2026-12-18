#!/bin/bash

# Start PulseAudio with a virtual sink (no physical audio hardware in container)
pulseaudio --daemonize --exit-idle-time=-1 --system=false 2>/dev/null || true
sleep 1
pactl load-module module-null-sink sink_name=VirtualSink sink_properties=device.description=VirtualSink 2>/dev/null || true
pactl set-default-sink VirtualSink 2>/dev/null || true

# Start WebSocket audio streaming server on port 5050
python3 /audio_server.py &

# Start VNC server on display :99 (port 5999)
/usr/bin/vncserver :99 &

# Wait for VNC to be ready
sleep 2

# Start the Python PTY WebSocket server on port 7080.
# Start the Python PTY WebSocket server as root so that bash sessions
# have full system access (apk, service management, etc.).
# The alpine user has NOPASSWD:ALL sudo, so no password is needed.
sudo python3 /pty_server.py &

# Start noVNC proxy (VNC on :99 = port 5999)
/opt/noVNC/utils/novnc_proxy --vnc 127.0.0.1:5999