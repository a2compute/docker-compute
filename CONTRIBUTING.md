# Contributing to A2Compute

Thank you for your interest in contributing to **A2Compute**! We welcome bug reports, feature proposals, documentation improvements, and pull requests from everyone.

> **Project Status & Roadmap Note:** The current release is a prototype built on Docker containers. Because containers share the host OS kernel (relying on Linux namespaces and cgroups rather than kernel-level isolation), they do not provide a hard hardware-level security boundary. An upcoming version will migrate the runtime to **Firecracker microVMs** powered by KVM hardware virtualization, giving each sandbox its own dedicated kernel and true virtual machine isolation.

## Ways to Contribute

- **Report bugs** — Open a GitHub issue with steps to reproduce, your OS, Node.js version, Docker version, and relevant logs.
- **Suggest improvements** — Open an issue describing the use case or feature before starting large changes so we can align on design.
- **Submit pull requests** — Fix bugs, add tests, improve documentation, help complete the WIP Alpine image (`docker/noVNC-alpine/`), or collaborate on the upcoming Firecracker microVM architecture.

## Prerequisites

- **Node.js** `>= 18.0.0` (Node 20 LTS or 22 LTS recommended)
- **Docker** (Docker Desktop on Windows/macOS, or Docker Engine on Linux)
- **Git** `>= 2.29`

## Local Development Setup

1. **Fork and clone** the repository:

   ```bash
   git clone https://github.com/<your-username>/docker-compute.git
   cd docker-compute
   ```

2. **Install dependencies** across all npm workspaces (`core`, `api`, `cli`, `ui`):

   ```bash
   npm install
   npm link
   ```

3. **Build the Ubuntu Docker images** *(Ubuntu images are currently supported; Alpine is still a work in progress)*:

   ```bash
   # macOS / Linux / Git Bash
   npm run build:docker
   ```

   ```powershell
   # Windows PowerShell
   docker build -t a2compute-desktop  -f docker/noVNC-ubuntu/Dockerfile.desktop  docker/noVNC-ubuntu
   docker build -t a2compute-terminal -f docker/noVNC-ubuntu/Dockerfile.terminal docker/noVNC-ubuntu
   ```

4. **Start the local stack**:

   ```bash
   a2compute app start
   ```

   - API server: `http://localhost:3813`
   - Web dashboard & docs: `http://localhost:3737`

## Monorepo Layout

| Workspace | Stack | Purpose |
| --- | --- | --- |
| `core/` | JavaScript (CommonJS) | Shared config, HTTP/auth transport (`apiKey`, `ssoToken`, Ed25519), canonical paths, and process manager |
| `api/` | TypeScript + Express + Sequelize | REST & WebSocket server, SQLite models, Docker orchestration, Restic snapshots, and schedulers |
| `cli/` | JavaScript (CommonJS) | Global `a2compute` CLI binary and Node.js programmatic SDK |
| `ui/` | Vue 3 + Vite + Pinia | Web dashboard, live noVNC viewer, xterm.js terminal, and `/docs` portal |
| `docker/` | Dockerfiles & scripts | Ubuntu desktop/terminal images (`noVNC-ubuntu/`) and WIP Alpine templates (`noVNC-alpine/`) |

## Quality Checks & Testing

Before opening a pull request, run the full check suite from the repository root:

```bash
npm run typecheck     # TypeScript check for api/
npm run lint          # ESLint across core/, api/, cli/, and ui/
npm test              # Builds api/ and runs all workspace test suites
npm run build         # Builds api/ (tsc) and ui/ (Vite production bundle)
npm run format:check  # Checks Prettier formatting
```

To auto-format your changes:

```bash
npm run format
```

## Coding Conventions

- Document public functions, classes, and modules with clear JSDoc/TSDoc comments (`@param`, `@returns`, and `@example` where helpful).
- Add or update unit tests in the corresponding workspace (`core/test/`, `api/test/`, `cli/test/`, or `ui/test/`) for bug fixes and new features.
- Keep user-facing documentation in `ui/src/content/docs/` and `README.md` in sync when changing CLI commands, API routes, or configuration flags.

## Pull Request Process

1. Create a focused branch from `main`:

   ```bash
   git checkout -b feat/your-feature-name
   ```

2. Commit your changes with clear, descriptive commit messages (e.g., `feat:`, `fix:`, `docs:`, `test:`, `refactor:`).
3. Push your branch to your fork and open a Pull Request against `a2compute/docker-compute` (`main`).
4. Ensure all GitHub Actions CI checks pass (`lint`, `typecheck`, `test`, and `build`).

## Security

Please keep in mind that the current Docker-based release is a prototype and does not provide kernel-level VM isolation for untrusted workloads. If you discover a security vulnerability in the control plane, authentication, RBAC, or CLI, please avoid posting exploit details publicly and report it responsibly through GitHub Security Advisories or by contacting the maintainers.

## License

By contributing to A2Compute, you agree that your contributions will be licensed under the **[MIT License](LICENSE)**.
