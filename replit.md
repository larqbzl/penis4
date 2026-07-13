# AutoVid Pipeline

A web UI (Video Pipeline artifact) that drives an 11-stage Python pipeline turning a text script into a finished video: TTS narration (Voicer), word-level alignment (faster-whisper), AI-generated images (FastGen), and ffmpeg rendering — packaged for CapCut.

## Run & Operate

- Workflows configured and running: `artifacts/api-server: API Server` (Express, port 8080, path `/api`), `artifacts/video-pipeline-ui: web` (Vite, path `/`), and `artifacts/mockup-sandbox: Component Preview Server` (Canvas/mockup sandbox, path `/__mockup`). Use the Replit run button / workflow restarts, not manual commands.
- `pnpm --filter @workspace/api-server run dev` — run the API server standalone
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Python deps for `video-pipeline/` are managed via `uv` (see `pyproject.toml`); run `uv sync` if `.pythonlibs` is missing.
- Required env: `DATABASE_URL` — Postgres connection string (already provisioned)
- Secrets set: `VOICER_API_KEY` (TTS — stage 2 fails with a clear error if missing), `ATLAS_CLOUD_API_KEY` (Atlas Cloud image generation — stage 7 requires this, no placeholder fallback). Can also be overridden at runtime via the app's own "API Keys" tab (stored in `video-pipeline/.local_secrets.json`, not committed, takes priority over the Replit Secret).

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `video-pipeline/` — standalone Python CLI project (not a web artifact): an 11-stage pipeline that turns a text script into a finished video (images + synced narration). See `video-pipeline/README.md`. Run with `python run.py --all` or `--stage N` from inside that folder, using the interpreter at `.pythonlibs/bin/python`.
- `video-pipeline/config.yaml` — all pipeline settings and API keys (Telegram TTS bot, FastGen image API) live here, never in code.

## Architecture decisions

_Populate as you build — non-obvious choices a reader couldn't infer from the code (3-5 bullets)._

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
