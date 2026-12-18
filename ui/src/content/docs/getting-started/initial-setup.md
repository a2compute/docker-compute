---
title: Initial Setup
description: Download and install Node.js and Docker for Windows, macOS, or Linux, then build the Ubuntu container images before launching A2Compute.
---

Before starting the A2Compute server or creating your first virtual PC, install **Node.js (`>= 18`)** and **Docker** for your operating system, then build the **Ubuntu** container images (`a2compute-desktop` and `a2compute-terminal`).

:::warning Ubuntu Images Only (Alpine Not Yet Complete)
A2Compute currently runs on the **Ubuntu** container images in `docker/noVNC-ubuntu/` (`a2compute-desktop` and `a2compute-terminal`). The lightweight **Alpine** variant in `docker/noVNC-alpine/` is still under development and is **not yet complete** — always build the Ubuntu images below.
:::

## System Requirements

| Requirement | Minimum | Recommended |
| --- | --- | --- |
| **Node.js** | `v18.0.0` (with npm) | `v20 LTS` or `v22 LTS` |
| **Docker** | Docker Desktop or Docker Engine | Latest stable release |
| **RAM** | `4 GB` free | `8 GB+` free (especially when running multiple desktop PCs) |
| **Disk Space** | `10 GB` free | `20 GB+` free for Ubuntu images, containers, and snapshots |

## 1. Install Node.js

A2Compute requires **Node.js 18 or higher** (npm is bundled automatically with Node.js). Choose your operating system below:

:::tabs
::tab{label="Windows"}
1. Go to the official Node.js download page: [https://nodejs.org/en/download](https://nodejs.org/en/download).
2. Download the **Windows Installer (`.msi`)** for the current **LTS** release (x64 or ARM64 depending on your machine).
3. Run the installer and keep the default options (ensure **"Add to PATH"** is checked).
4. Close and reopen PowerShell or Command Prompt.

Alternatively, install via **winget**:

```powershell title="PowerShell"
winget install OpenJS.NodeJS.LTS
```

::tab{label="macOS"}
1. Go to the official Node.js download page: [https://nodejs.org/en/download](https://nodejs.org/en/download).
2. Download the **macOS Installer (`.pkg`)** for the current **LTS** release (works on both Apple Silicon and Intel Macs) and run it.

Alternatively, install with **Homebrew**:

```bash title="Terminal"
brew install node@22
```

::tab{label="Linux (Ubuntu / Debian)"}
Install the latest **Node.js 22 LTS** via the official NodeSource repository (recommended over older distro packages):

```bash title="Terminal"
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

Or install via [nvm](https://github.com/nvm-sh/nvm) if you prefer managing multiple Node versions:

```bash title="Terminal"
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install --lts
```
:::

Verify that both `node` and `npm` are installed and `node` is `v18+`:

```bash title="Verify Node.js"
node -v
npm -v
```

## 2. Install & Start Docker

A2Compute runs every virtual desktop and terminal sandbox inside Docker containers. Make sure Docker is installed **and running** before building images.

:::tabs
::tab{label="Windows"}
1. Ensure **WSL 2** is enabled (recommended backend for Docker Desktop on Windows 10/11). Open PowerShell **as Administrator** and run:

```powershell title="PowerShell (Admin)"
wsl --install
```

   Restart your machine if prompted to finish enabling virtualization / WSL 2.

2. Download **Docker Desktop for Windows** from the official page: [https://www.docker.com/products/docker-desktop/](https://www.docker.com/products/docker-desktop/) (choose **AMD64** for standard Intel/AMD PCs, or **ARM64** for Snapdragon/ARM devices).
3. Run `Docker Desktop Installer.exe` with **"Use WSL 2 instead of Hyper-V"** checked.
4. Launch **Docker Desktop** from the Start menu and wait until the bottom-left status indicator turns green (**Engine running**).

::tab{label="macOS"}
1. Download **Docker Desktop for Mac** from [https://www.docker.com/products/docker-desktop/](https://www.docker.com/products/docker-desktop/).
   - Choose **Apple Silicon** (`M1` / `M2` / `M3` / `M4`) or **Intel Chip** to match your Mac (check **Apple menu → About This Mac**).
2. Open the downloaded `.dmg` file and drag **Docker** into your **Applications** folder.
3. Open **Docker** from Applications, approve the system prompt, and wait for **Engine running** in the menu bar.

::tab{label="Linux (Ubuntu / Debian)"}
Install **Docker Engine** using the official Docker installation guide ([https://docs.docker.com/engine/install/ubuntu/](https://docs.docker.com/engine/install/ubuntu/)) or the convenience script:

```bash title="Terminal"
curl -fsSL https://get.docker.com | sudo sh
```

Enable the Docker service and add your user to the `docker` group so A2Compute can manage containers without `sudo`:

```bash title="Terminal"
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
newgrp docker
```

Log out and back in if `docker info` still reports a permission error on `/var/run/docker.sock`.
:::

Verify the Docker CLI is installed and the daemon is reachable:

```bash title="Verify Docker"
docker --version
docker info
```

:::tip Docker Daemon Must Be Running
If `docker info` fails with `Cannot connect to the Docker daemon`, start **Docker Desktop** (Windows/macOS) or run `sudo systemctl start docker` (Linux) before proceeding.
:::

## 3. Clone the Repo & Build the Ubuntu Docker Images

You **must** build the Ubuntu Docker images before creating any virtual PC in the dashboard or CLI. The API looks for two local image tags by default:

- **`a2compute-desktop`** — Full Ubuntu desktop with XFCE4, Xvfb, noVNC (`6080`), `ttyd` terminal (`7080`), audio stream (`5050`), Chromium, and automation tools (`docker/noVNC-ubuntu/Dockerfile.desktop`).
- **`a2compute-terminal`** — Lightweight headless Ubuntu terminal sandbox with `ttyd` (`docker/noVNC-ubuntu/Dockerfile.terminal`).

:::steps
::step{title="Clone the A2Compute repository"}
If you haven't cloned the repository yet, pull it down and enter the project directory:

```bash title="Terminal"
git clone https://github.com/a2compute/a2compute.git
cd a2compute
```

::step{title="Build the Ubuntu desktop and terminal images"}
Run the build command for your shell. First-time builds download Ubuntu base layers, desktop packages, and Chromium, so expect **5–15 minutes** depending on your network speed.

:::tabs
::tab{label="macOS / Linux / Git Bash"}
Run the built-in helper script (it verifies Docker is running and builds both Ubuntu images from `docker/noVNC-ubuntu/`):

```bash title="Terminal"
npm run build:docker
```

*(Equivalent to `bash scripts/build-docker-images.sh`.)*

If you prefer running `docker build` directly:

```bash title="Terminal"
docker build -t a2compute-desktop -f docker/noVNC-ubuntu/Dockerfile.desktop docker/noVNC-ubuntu
docker build -t a2compute-terminal -f docker/noVNC-ubuntu/Dockerfile.terminal docker/noVNC-ubuntu
```

::tab{label="Windows (PowerShell / CMD)"}
From the repository root (`a2compute\`), run the two `docker build` commands targeting `docker/noVNC-ubuntu`:

```powershell title="PowerShell"
docker build -t a2compute-desktop -f docker/noVNC-ubuntu/Dockerfile.desktop docker/noVNC-ubuntu
docker build -t a2compute-terminal -f docker/noVNC-ubuntu/Dockerfile.terminal docker/noVNC-ubuntu
```

*(If you use Git Bash or WSL on Windows, you can also run `bash scripts/build-docker-images.sh`.)*
:::

:::note Why the Build Context Must Be `docker/noVNC-ubuntu`
Always pass `docker/noVNC-ubuntu` as the final build context argument so `COPY` instructions inside `Dockerfile.desktop` and `Dockerfile.terminal` (`entrypoint.sh`, `xstartup.sh`, `audio_server.py`, `wallpapers/`, etc.) resolve correctly.
:::

::step{title="Confirm both Ubuntu images are ready"}
List your local `a2compute-*` images to confirm both tags built successfully:

```bash title="Terminal"
docker images "a2compute-*"
```

You should see both **`a2compute-desktop`** and **`a2compute-terminal`** listed with tag `latest`.
:::

## 4. Troubleshooting Common Setup Issues

- **`Cannot connect to the Docker daemon`** — Make sure Docker Desktop is open and shows **Engine running** (Windows/macOS), or run `sudo systemctl start docker` (Linux).
- **Linux `permission denied` on `/var/run/docker.sock`** — Run `sudo usermod -aG docker "$USER"`, then restart your terminal session (or log out and log back in).
- **Windows WSL 2 / virtualization error** — Ensure CPU virtualization (Intel VT-x / AMD-V) is enabled in BIOS/UEFI and run `wsl --update` in an elevated PowerShell window.
- **Alpine image build errors** — Do not build from `docker/noVNC-alpine/`; the Alpine image is not yet complete. Use `docker/noVNC-ubuntu/` as shown above.

## Next Steps

Once Node.js, Docker, and both Ubuntu images are ready, head to the [Quickstart guide](/docs/quickstart) to install workspace dependencies, link the `a2compute` CLI, sign in with browser SSO, and launch your first agent computer.
