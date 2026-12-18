#!/bin/bash
#
# terminal-entrypoint.sh
#
# Runs the pre-boot snapshot restore hook (if pending) before launching
# the PTY WebSocket server on port 7080.

if [ -x /snapshot_hook.sh ]; then
    /snapshot_hook.sh
fi

exec python3 /pty_server.py
