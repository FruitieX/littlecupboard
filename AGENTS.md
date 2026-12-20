# LittleCupboard agent notes

- [docs/DESIGN.md](docs/DESIGN.md) holds the requirements and design decisions; read it before changing behaviour, and edit it in place when a decision changes. Don't add progress logs, test counts or deployment records anywhere in the repo: git history records what changed.
- Run everything in the locked Nix environment (`nix develop --command ...`) and verify tools inside it before building. The checks CI runs are listed in the README.
- Architecture: household-scoped SQLite state, authenticated accounts, idempotent operations, SSE and a persisted offline outbox. Production is a TanStack Start SPA shell served by Axum in one unprivileged container. API types are generated from Rust with ts-rs; keep server and client quantity semantics in step.
- Keep AI provider secrets and images private to the server.
- Test shared-state changes with the two-device production browser suite (`npm run test:production`). Take real browser screenshots when changing the visual direction.
- `deploy/kubernetes` is a generic example. The live deployment is managed in FruitieX/homelab; changing this repo does not authorize deploying it.
- Shopping UX: pressing a tile checks it, holding it (or right-click / Shift+F10) opens the edit dialog, and checked items stay recoverable and editable below the list. Keep the main screen quiet; missing ingredients for approved meals appear automatically after weekly review with a small source marker.
- The Cupboard tab projects stock from purchases, consumption rates and shelf lives. Projections are read-only and must never change meal coverage or stored pantry amounts.
- Animate checks with transform/opacity/clip-path only, keep the main thread free during them, and preserve reduced-motion support and accessible labels.
