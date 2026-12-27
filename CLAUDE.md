# CLAUDE.md

Guidance for working in the **AI Nav (`ai-navigation`)** repository.

## Commands

```bash
# Development & build (Bun + Vite 8 + TanStack Start)
bun install
bun run db:setup        # Bootstrap libSQL schema, FTS5, F32_BLOB vectors & 2026 seed data
bun run dev             # Local dev server (http://localhost:3000)
bun run build           # Production Bun/Docker bundle
bun run start           # Run production Bun server (server.ts)

# Cloudflare Workers (Turso HTTP + Cron Trigger)
bun run dev:cf          # Local Worker dev via `cf dev`
bun run build:cf        # Cloudflare Workers build (`CF_TARGET=1`)
bun run deploy:cf       # Deploy to Cloudflare Workers

# Quality gate (run before shipping)
bun run check           # Biome format/lint + tsc --noEmit + bun test + bun run build
bun run format          # Auto-format & fix via Biome
bun run sync            # Run Effect-TS data-source sync & health check CLI
bun run db:backup       # Atomic online SQLite `VACUUM INTO` backup
```

## Architecture

- **Framework**: TanStack Start + TanStack Router + React 19 + Vite 8 + Tailwind CSS v4
- **UI & Client State**: Base UI (`@base-ui/react`), Phosphor Icons, Motion (`motion/react`), TanStack Query, TanStack Table, TanStack Pacer
- **Database**: Turso / libSQL (`@libsql/client` local `file:./data/ai-navigation.db` & `@libsql/client/web` remote `libsql://` for Cloudflare Workers) + Drizzle ORM
- **Hybrid Search**: SQLite `FTS5` BM25 + native libSQL `F32_BLOB(64)` cosine distance fused via Reciprocal Rank Fusion (RRF), with optional external `F32_BLOB(1536)` semantic embeddings
- **Effect-TS Core Pipelines (`src/server/effect/`)**:
  1. `url-guard.ts` & `enrich.ts` — SSRF-safe HTTP fetching, redirect validation, HTML/GitHub/`llms.txt` extraction, optional AI summarization
  2. `sync.ts` — Concurrent multi-source sync (GitHub Stars & Trending, Official MCP Registry, OpenRouter Models, SSRF Health Monitor) with `sync_runs` audit logging
  3. `recommend.ts` — Grounded AI Task-to-Stack Recommender (Anthropic SDK / OpenAI-compatible + zero-key hybrid fallback)
  4. `mcp.ts` — Pure Web Standards Streamable HTTP MCP Server (`/api/mcp`, JSON-RPC 2.0, 6 tools + 3 resources)
- **Security**: HttpOnly HS256 JWT cookie sessions (`jose`) + `ADMIN_API_TOKEN` Bearer auth + login rate limiting + strict SSRF guard + forced `pending` status on public/MCP submissions
- **i18n**: Bilingual ZH / EN dictionary (`src/i18n/`) with zero-FOUC pre-paint theme and locale hydration (`src/lib/paint-state.ts`)

## Key Contracts

- Never bypass `assertSafePublicUrlEffect` / `safeFetchEffect` for outbound URL fetching.
- All admin routes under `/api/admin/*` must call `requireAdminResponse(request)` first.
- Every tool create/update/delete must keep `tools_fts` and `vec_local` synchronized.
- Never commit `.env`, `.dev.vars`, or local `data/*.db` files.
