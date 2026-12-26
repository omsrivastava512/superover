# `@superover/web`

Frontend package for **SuperOver** (React 19 + TypeScript + Vite).

For full architecture, data model, trade-offs, feature status, and AI usage history, see the repository-root docs:
- [Root README](../../README.md)
- [Architecture](../../ARCHITECTURE.md)
- [Pass 1 Token Normalization Log](NORMALIZATION_LOG.md)

## Commands

Run from `packages/web/` (on Windows, use `npm.cmd`):

| Command | Purpose |
| --- | --- |
| `npm.cmd ci` | Install from lockfile |
| `npm.cmd run dev` | Start Vite dev server on `127.0.0.1` |
| `npm.cmd run typecheck` | Run strict TypeScript check (`tsc --noEmit -p tsconfig.json`) |
| `npm.cmd test` | Run Vitest suite (`15` files, `156` tests) |
| `npm.cmd run build` | Build production bundle into `dist/` |
