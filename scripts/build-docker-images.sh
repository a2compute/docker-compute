#!/usr/bin/env bash
# Build the a2compute Docker images.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKSPACE_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

DOCKER_FILES_DIR="${WORKSPACE_ROOT}/docker"
A2COMPUTE_DESKTOP="${DOCKER_FILES_DIR}/noVNC-ubuntu/Dockerfile.desktop"
A2COMPUTE_TERMINAL="${DOCKER_FILES_DIR}/noVNC-ubuntu/Dockerfile.terminal"

# Check that Docker is installed and the daemon is reachable before doing anything.
if ! command -v docker &>/dev/null; then
  echo ""
  echo "  Error: Docker is not installed or not in PATH."
  echo ""
  echo "  Install Docker Desktop from: https://docs.docker.com/get-docker/"
  echo ""
  exit 1
fi

if ! docker info &>/dev/null; then
  echo ""
  echo "  Error: Docker is installed but the daemon is not running."
  echo "  Start Docker Desktop (or run: sudo systemctl start docker) and try again."
  echo ""
  exit 1
fi

# Build context must be the Dockerfile's own directory so that COPY
# instructions (xstartup.sh, audio_server.py, wallpapers/, etc.) resolve correctly.

echo "Building a2compute-desktop ..."
docker build \
  -t a2compute-desktop \
  -f "${A2COMPUTE_DESKTOP}" \
  "${DOCKER_FILES_DIR}/noVNC-ubuntu"

echo "Building a2compute-terminal ..."
docker build \
  -t a2compute-terminal \
  -f "${A2COMPUTE_TERMINAL}" \
  "${DOCKER_FILES_DIR}/noVNC-ubuntu"

echo "Done."
