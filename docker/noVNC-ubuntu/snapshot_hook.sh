#!/bin/bash
#
# snapshot_hook.sh
#
# Pre-boot restore hook executed as PID 1 before any desktop, VNC, PTY, or
# user processes start. Supports both:
#   - files-configs: restores /root, /home, /etc, /opt, /usr/local individually
#   - full-system:   restores / (with virtual/Docker exclusions)

SNAP_DIR="/var/lib/a2compute-snapshots"
PENDING_FILE="${SNAP_DIR}/.pending_restore"
KEY_FILE="${SNAP_DIR}/.restore_key"
STATUS_FILE="${SNAP_DIR}/.restore_status"

# Ensure snapshot mount directory has strict root-only permissions
if [ -d "${SNAP_DIR}" ]; then
    chmod 700 "${SNAP_DIR}" 2>/dev/null || true
fi

if [ ! -f "${PENDING_FILE}" ]; then
    exit 0
fi

RAW_PENDING="$(tr -d '[:space:]' < "${PENDING_FILE}" 2>/dev/null || true)"
SNAPSHOT_ID="${RAW_PENDING%%|*}"
RESTORE_SCOPE="${RAW_PENDING#*|}"
if [ "${RESTORE_SCOPE}" = "${RAW_PENDING}" ] || [ -z "${RESTORE_SCOPE}" ]; then
    RESTORE_SCOPE="files-configs"
fi

RESTORE_KEY=""
if [ -f "${KEY_FILE}" ]; then
    RESTORE_KEY="$(cat "${KEY_FILE}" 2>/dev/null || true)"
fi

# Erase marker and one-time key immediately before running restore
rm -f "${PENDING_FILE}" "${KEY_FILE}"

if ! [[ "${SNAPSHOT_ID}" =~ ^[a-fA-F0-9]{6,64}$ ]]; then
    echo "err:invalid snapshot id" > "${STATUS_FILE}"
    chmod 600 "${STATUS_FILE}" 2>/dev/null || true
    unset RESTORE_KEY
    exit 0
fi

if [ -z "${RESTORE_KEY}" ]; then
    echo "err:missing restore key" > "${STATUS_FILE}"
    chmod 600 "${STATUS_FILE}" 2>/dev/null || true
    unset RESTORE_KEY
    exit 0
fi

mkdir -p /tmp/restic-cache /root /home /etc /opt /usr/local

restore_subpath() {
    local subpath="$1"
    shift
    printf '%s\n' "${RESTORE_KEY}" | restic restore "${SNAPSHOT_ID}:${subpath}" \
        --repo "${SNAP_DIR}" \
        --password-file /dev/stdin \
        --cache-dir /tmp/restic-cache \
        --target "${subpath}" \
        --delete \
        "$@" \
        2>&1
}

RESTORE_RC=0
RESTORE_OUTPUT=""

if [ "${RESTORE_SCOPE}" = "full-system" ]; then
    echo "[snapshot_hook] Restoring full system (/) to snapshot ${SNAPSHOT_ID}..."
    RESTORE_OUTPUT=$(
        printf '%s\n' "${RESTORE_KEY}" | restic restore "${SNAPSHOT_ID}" \
            --repo "${SNAP_DIR}" \
            --password-file /dev/stdin \
            --cache-dir /tmp/restic-cache \
            --target / \
            --delete \
            --exclude=/var/lib/a2compute-snapshots \
            --exclude=/proc \
            --exclude=/sys \
            --exclude=/dev \
            --exclude=/run \
            --exclude=/tmp \
            --exclude=/var/tmp \
            --exclude=/var/cache/apt/archives \
            --exclude=/etc/hosts \
            --exclude=/etc/resolv.conf \
            --exclude=/etc/hostname \
            --exclude=/.dockerenv \
            --exclude=/snapshot_hook.sh \
            --exclude=/entrypoint.sh \
            --exclude=/terminal-entrypoint.sh \
            --exclude=/usr/local/bin/restic \
            2>&1
    )
    RESTORE_RC=$?
else
    echo "[snapshot_hook] Restoring Files + Configs to snapshot ${SNAPSHOT_ID}..."
    for entry in \
        "/root" \
        "/home" \
        "/etc|--exclude=/hosts|--exclude=/resolv.conf|--exclude=/hostname" \
        "/opt" \
        "/usr/local|--exclude=/bin/restic"
    do
        IFS='|' read -r -a parts <<< "${entry}"
        subpath="${parts[0]}"
        extra_args=("${parts[@]:1}")

        OUT="$(restore_subpath "${subpath}" "${extra_args[@]}")"
        RC=$?
        if [ "${RC}" -ne 0 ]; then
            RESTORE_RC="${RC}"
            RESTORE_OUTPUT="${subpath}: ${OUT}"
            break
        fi
    done
fi

unset RESTORE_KEY
rm -rf /tmp/restic-cache 2>/dev/null || true

if [ "${RESTORE_RC}" -eq 0 ]; then
    echo "ok:${SNAPSHOT_ID}" > "${STATUS_FILE}"
    echo "[snapshot_hook] Restore to ${SNAPSHOT_ID} (${RESTORE_SCOPE}) completed successfully."
else
    echo "err:${RESTORE_OUTPUT}" > "${STATUS_FILE}"
    echo "[snapshot_hook] Restore failed (exit ${RESTORE_RC}): ${RESTORE_OUTPUT}" >&2
fi

chmod 600 "${STATUS_FILE}" 2>/dev/null || true
exit 0
