# --- First stage build ---
FROM alpine:3.22.4
LABEL maintainer="Gabriel <[EMAIL_ADDRESS]>"

# Build args — override at build time:
#   docker build --build-arg VNC_PASSWORD=secret .
ARG VNC_PASSWORD=alpine
ARG VNC_RESOLUTION=1280x720
ARG VNC_DEPTH=24

ENV VNC_PASSWORD=${VNC_PASSWORD} \
    VNC_RESOLUTION=${VNC_RESOLUTION} \
    VNC_DEPTH=${VNC_DEPTH} \
    DISPLAY=:1 \
    HOME=/home/alpine \
    USER=alpine

# Install everything in one layer — no inline comments inside the apk line
RUN apk add --no-cache \
    sudo \
    bash \
    python3 \
    py3-pip \
    git \
    xvfb \
    tigervnc \
    xfce4 \
    xfce4-terminal \
    faenza-icon-theme \
    dbus \
    dbus-x11 \
    xdpyinfo \
    curl \
    pulseaudio \
    pulseaudio-utils \
    && pip3 install --break-system-packages websockify websockets \
    && git clone --depth=1 https://github.com/novnc/noVNC /opt/noVNC \
    && ln -s /opt/noVNC/vnc.html /opt/noVNC/index.html \
    && sed -i "s/UI.initSetting('resize', 'off')/UI.initSetting('resize', 'remote')/" /opt/noVNC/app/ui.js \
    && adduser -h /home/alpine -s /bin/bash -S -D alpine \
    && addgroup alpine tty \
    && addgroup alpine video \
    && echo "alpine:${VNC_PASSWORD}" | chpasswd \
    && echo 'alpine ALL=(ALL) NOPASSWD:ALL' >> /etc/sudoers







# --- second stage build ---
USER alpine
WORKDIR /home/alpine

# Set up VNC password and xstartup
RUN mkdir -p /home/alpine/.vnc \
    && echo -e "${VNC_PASSWORD}\n${VNC_PASSWORD}\nn\n" | vncpasswd \
    && printf '#!/bin/bash\nunset SESSION_MANAGER\nunset DBUS_SESSION_BUS_ADDRESS\nexec startxfce4\n' \
    > /home/alpine/.vnc/xstartup \
    && chmod +x /home/alpine/.vnc/xstartup

COPY --chown=alpine:alpine entry.sh /entry.sh
COPY --chown=alpine:alpine pty_server.py /pty_server.py
COPY --chown=alpine:alpine audio_server.py /audio_server.py
RUN chmod +x /entry.sh

# noVNC web UI
EXPOSE 6080
# Direct VNC
EXPOSE 5901
# Python PTY WebSocket terminal
EXPOSE 7080
# WebSocket audio streaming server
EXPOSE 5050

CMD ["/bin/bash", "/entry.sh"]