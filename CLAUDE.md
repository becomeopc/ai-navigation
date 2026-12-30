# CLAUDE.md

Guidance for working in the **AI Nav (`ai-navigation`)** repository.

## Commands

```bash
# Development & build (Bun + Vite 8 + TanStack Start)
bun install
bun run db:setup        # Bootstrap local SQLite schema, FTS5, vectors & 2026 seed data
bun run dev             # Local dev server (http://localhost:3000)
bun run build           # Production Bun/Docker bundle
bun run start           # Run production Bun server (server.ts)

# Cloudflare Workers (Native D1 + Workers AI + Cron Trigger)
bun run dev:cf          # Local Worker dev via `cf dev` (Miniflare D1)
bun run build:cf        # Cloudflare Workers build (`CF_TARGET=1`)
bun run deploy:cf       # Deploy to Cloudflare Workers + D1

# Quality gate (run before shipping)
bun run check           # Biome format/lint + tsc --noEmit + bun test + bun run build
bun run format          # Auto-format & fix via Biome
bun run sync            # Run Effect-TS 6-source data sync & health check CLI
bun run db:backup       # Atomic online SQLite `VACUUM INTO` backup
```

## Architecture

- **Framework**: TanStack Start + TanStack Router + React 19 + Vite 8 + Tailwind CSS v4
- **UI & Client State**: Base UI (`@base-ui/react`), Phosphor Icons, Motion (`motion/react`), TanStack Query, TanStack Table, TanStack Pacer
- **Database (Zero-External-Service Dual Mode)**:
  - **Cloudflare Workers**: Native **Cloudflare D1 (`env.DB`)** bound via `cloudflare.config.ts` (`bindings.d1`), auto-initializing schema + FTS5 + chunked seed batches on cold start with portable V8 cosine scoring.
  - **Local / Docker / CLI**: Single-file SQLite/libSQL (`file:./data/ai-navigation.db`, WAL + FTS5 + native `F32_BLOB` vectors).
- **AI Providers (3-Tier + Zero-Key Fallback)**:
  - Unified in `src/server/ai-provider.ts`: `ANTHROPIC_API_KEY` → `OPENAI_API_KEY/BASE_URL` → **Cloudflare Workers AI (`env.AI`, `@cf/qwen/qwen3-30b-a3b-fp8`, free tier)** → deterministic local FTS5 + vector hybrid intent engine.
- **Effect-TS Core Pipelines (`src/server/effect/`)**:
  1. `url-guard.ts` & `enrich.ts` — SSRF-safe HTTP fetching, redirect validation, HTML/GitHub/`llms.txt` extraction, optional AI summarization
  2. `sync.ts` — Concurrent 6-source sync (GitHub Stars & Multi-Topic Trending, Official MCP Registry, OpenRouter Models, Hugging Face Trending, Show HN AI, SSRF Health Monitor) with configurable `autoApprove` gates & `sync_runs` audit logging
  3. `recommend.ts` — Grounded AI Task-to-Stack Recommender with strict catalog slug verification
  4. `mcp.ts` — Pure Web Standards Streamable HTTP MCP Server (`/api/mcp`, JSON-RPC 2.0, 6 tools + 3 resources)
- **Security**: BecomeOPC main-site OIDC SSO (PKCE S256 + RS256 JWKS verification + `roles` allowlist `ADMIN_ROLES` / `ADMIN_EMAILS` authorization) + optional local `ADMIN_PASSWORD` fallback + 24h HttpOnly HS256 JWT cookie sessions (`jose`, fail-closed) + `ADMIN_API_TOKEN` Bearer auth + login rate limiting + strict SSRF guard (including IPv4-mapped IPv6 hex decoding) + forced `pending` status on public/MCP submissions
- **i18n**: Bilingual ZH / EN dictionary (`src/i18n/`) with SSR cookie detection and zero-FOUC pre-paint theme/locale hydration (`src/lib/paint-state.ts`)

## Code Style & Control-Flow Standards (Enforced by Biome)

All rules below are enforced by `biome.json` (`bun run check` fails on violations):

- **No nested ternaries (`style/noNestedTernary`)**: Never chain or nest `? :` expressions (`a ? b : c ? d : e`). Use typed `Record<Key, Value>` lookup maps, small named helper functions with early `if` returns, or `switch` statements with an explicit `default` clause (`style/useDefaultSwitchClause`).
- **Keep ternaries minimal and obvious**: Only use a flat single-level ternary for a trivial binary expression (e.g. choosing between two CSS class tokens). Never embed multi-branch JSX trees or complex business logic inside ternaries; extract a helper or render explicit mutually exclusive branches instead.
- **No negated `if/else` (`style/noNegationElse`) & no redundant `else` (`style/noUselessElse`)**: Prefer positive conditions and guard-clause early returns.
- **No nested template literals (`nursery/noNestedTemplateLiterals`)**: Extract intermediate variables or builder helpers (e.g. `whereWith(...)`, `lines.push(...)`) instead of nesting backticks inside `${...}`.
- **Use shared helpers instead of repeating boilerplate**: Use `toSqlBool(flag)` for SQLite 0/1 flags, `localize(locale, zh, en)` for bilingual text selection, and `pickPatch(patch, fallback)` for optional update merges.

## Key Contracts

- Never bypass `assertSafePublicUrlEffect` / `safeFetchEffect` for outbound URL fetching.
- All admin routes under `/api/admin/*` must call `requireAdminResponse(request)` first.
- Every tool create/update/delete must keep `tools_fts` and `vec_local` synchronized atomically via `batch()`.
- Never cache Cloudflare request-scoped bindings (`env.DB`, `env.AI`) or in-flight I/O promises across Worker requests.
- Never commit `.env`, `.dev.vars`, or local `data/*.db` files.
