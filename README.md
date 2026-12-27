# AI Nav — AI-Native Tool Index & Agent Discovery Workbench

A modern, open-source AI tools directory built for **both humans and AI agents** — combining SQLite FTS5 + native libSQL vector hybrid search, grounded AI task-to-stack recommendations, multi-source live syncing, and a built-in **Streamable HTTP MCP Server**.

Built with **TanStack Start · React 19 · Vite 8 · Bun · Biome · Tailwind CSS v4 · Base UI · TanStack Query / Table / Pacer · Effect-TS · Drizzle ORM · Turso / libSQL**.

## Highlights

- **Human + Agent Dual Entry**:
  - Humans get instant bilingual (ZH / EN) FTS5 + `F32_BLOB` cosine vector hybrid search, `⌘K` command palette, faceted filters (`MCP`, `Open Source`, `Local-First`, `Pricing`), leaderboards, and `/discover` AI stack recommendations.
  - Agents connect directly over **Streamable HTTP MCP (`/api/mcp`)**, `/llms.txt`, `/llms-full.txt`, `/api/v1/*`, per-tool Markdown (`/api/v1/tools/$slug?format=md`), and `/rss.xml`.
- **Zero-Key Graceful Intelligence**:
  - Works out of the box with zero API keys using native libSQL `F32_BLOB(64)` bilingual concept vectors + FTS5 BM25 RRF fusion.
  - Optionally configure `ANTHROPIC_API_KEY` (official `@anthropic-ai/sdk`) or any OpenAI-compatible endpoint (`OPENAI_BASE_URL` + `OPENAI_API_KEY` for OpenRouter, DeepSeek, Ollama, SiliconFlow) for LLM-orchestrated stack reasoning and URL summarization.
- **Live Data Sources (Effect-TS Pipelines)**:
  - Curated 2026 catalog (10 categories, 52+ modern tools across coding agents, MCP, local inference, multimodal models).
  - 4 built-in Effect-TS sync adapters with bounded concurrency, retries, and `sync_runs` audit trails: **GitHub Stars & Trending**, **Official MCP Registry**, **OpenRouter Live Models**, and **SSRF-Safe Link & `/llms.txt` Health Monitor**.
- **Dual Deployment**:
  - **Local / Docker Self-Hosting**: Zero external database needed (`DATABASE_URL="file:./data/ai-navigation.db"`).
  - **Cloudflare Workers + Turso**: Native `workerd` compatibility via `@cloudflare/vite-plugin`, `cloudflare.config.ts` (including daily Cron Trigger), and `@libsql/client/web`.

## Quick Start (Local / Bun)

```bash
git clone https://github.com/becomeopc/ai-navigation.git
cd ai-navigation
bun install
cp .env.example .env
bun run db:setup
bun run dev
```

Open `http://localhost:3000`. Sign in to `/admin` using your `ADMIN_PASSWORD` from `.env`.

## Connect AI Agents via MCP

### Claude Code
```bash
claude mcp add --transport http ai-nav http://localhost:3000/api/mcp
```

### Cursor / Claude Desktop
```json
{
  "mcpServers": {
    "ai-nav": {
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```

Exposed MCP tools: `search_tools`, `get_tool`, `list_categories`, `recommend_stack`, `trending_tools`, `submit_tool`.
Exposed MCP resources: `ainav://catalog/summary`, `ainav://categories`, `ainav://trending`.

## Deployment

### Docker (Self-Hosted Single File SQLite)

```bash
docker compose up -d --build
```

Persistent SQLite data lives in `/app/data/ai-navigation.db` with built-in `/api/health` checks. Run online atomic backups with `bun run db:backup` and manual/cron syncs with `bun run sync`.

### Cloudflare Workers + Turso

1. Create a Turso database and set `DATABASE_URL` (`libsql://...`) and `DATABASE_AUTH_TOKEN` secrets via `cf secret`.
2. Set `ADMIN_PASSWORD` and `JWT_SECRET` (and optional `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GITHUB_TOKEN`).
3. Build and deploy:

```bash
bun run build:cf
bun run deploy:cf
```

Cloudflare Cron Trigger (`0 3 * * *`) automatically executes the Effect-TS data-source and health sync pipeline.

## Verification

```bash
bun run check   # Biome lint/format + tsc --noEmit + bun test + production build
```

## License

MIT — A [BecomeOPC](https://becomeopc.com) open-source project.
