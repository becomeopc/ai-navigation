# AI Nav — AI-Native Tool Index & Agent Discovery Workbench

A modern, open-source AI tools directory built for **both humans and AI agents** — combining SQLite FTS5 + native libSQL vector hybrid search, grounded AI task-to-stack recommendations, multi-source live syncing, and a built-in **Streamable HTTP MCP Server**.

Built with **TanStack Start · React 19 · Vite 8 · Bun · Biome · Tailwind CSS v4 · Base UI · TanStack Query / Table / Pacer · Effect-TS · Drizzle ORM · Turso / libSQL**.

## Highlights

- **Human + Agent Dual Entry**:
  - Humans get instant bilingual (ZH / EN) FTS5 + `F32_BLOB` cosine vector hybrid search, `⌘K` command palette, faceted filters (`MCP`, `Open Source`, `Local-First`, `Pricing`), leaderboards, and `/discover` AI stack recommendations.
  - Agents connect directly over **Streamable HTTP MCP (`/api/mcp`)**, `/llms.txt`, `/llms-full.txt`, `/api/v1/*`, per-tool Markdown (`/api/v1/tools/$slug?format=md`), and `/rss.xml`.
- **Zero-Key Graceful Intelligence**:
  - Works out of the box with zero API keys using native libSQL `F32_BLOB(64)` bilingual concept vectors + FTS5 BM25 RRF fusion.
  - On **Cloudflare Workers**, automatically activates the native **Workers AI (`env.AI`)** binding (`@cf/meta/llama-3.3-70b-instruct-fp8-fast` by default, 10,000 free Neurons/day, zero external API keys) for `/discover` stack reasoning and `/submit` URL enrichment.
  - Optionally override with `ANTHROPIC_API_KEY` (official `@anthropic-ai/sdk`) or any OpenAI-compatible endpoint (`OPENAI_BASE_URL` + `OPENAI_API_KEY` for Google AI Studio, Groq, OpenRouter, DeepSeek, Ollama, SiliconFlow).
- **Live Automated Data Sources (6 Effect-TS Pipelines)**:
  - Curated 2026 baseline catalog (10 categories, 84+ modern tools across coding agents, MCP, local inference, multimodal models).
  - 6 built-in Effect-TS sync adapters with bounded concurrency, retries, configurable `autoApprove` quality gates, and `sync_runs` audit trails: **GitHub Stars & Multi-Topic AI Trending**, **Official MCP Registry**, **OpenRouter Live Models**, **Hugging Face Trending Models & Spaces**, **Hacker News Show HN (AI)**, and **SSRF-Safe Link & `/llms.txt` Health Monitor**.
  - 3 hands-free schedulers: Cloudflare Workers Cron (`0 */6 * * *`), Bun/Docker built-in background interval (`AUTO_SYNC_INTERVAL_MINUTES=360`), and GitHub Actions scheduled webhook (`.github/workflows/sync.yml`).
- **Dual Deployment**:
  - **100% Native Cloudflare Stack**: **Cloudflare Workers + Cloudflare D1 (`env.DB`) + Cloudflare Workers AI (`env.AI`) + Cron Triggers (`0 */6 * * *`)** — zero third-party database or LLM accounts required. Schema & curated 84+ tools auto-initialize idempotently on first request.
  - **Local / Docker Self-Hosting**: Zero external database needed (`DATABASE_URL="file:./data/ai-navigation.db"`).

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

Live instance: **https://ainav.becomeopc.com**

### Claude Code
```bash
claude mcp add --transport http ai-nav https://ainav.becomeopc.com/api/mcp
```

### Cursor / Claude Desktop
```json
{
  "mcpServers": {
    "ai-nav": {
      "url": "https://ainav.becomeopc.com/api/mcp"
    }
  }
}
```

Exposed MCP tools: `search_tools`, `get_tool`, `list_categories`, `recommend_stack`, `trending_tools`, `submit_tool`.
Exposed MCP resources: `ainav://catalog/summary`, `ainav://categories`, `ainav://trending`.

## Submit a Tool

AI Nav is a curated index, and submissions go through the built-in review queue. GitHub issues are for bug reports and feature requests, not tool submissions.

- **Humans**: submit at [ainav.becomeopc.com/submit](https://ainav.becomeopc.com/submit). Paste the official site or GitHub repo URL and the form auto-fills the icon, summary and open-source info; confirm the category, pricing and one-liner, then submit for review.
- **Agents**: call the MCP tool `submit_tool` on `https://ainav.becomeopc.com/api/mcp`.

Review criteria:

- The product is live and publicly reachable, with an official site (not only a marketplace listing or a social page).
- It fits one of the existing categories. AI Nav indexes tools and services; other directories and link collections are out of scope.
- Name, category, pricing and description are accurate. Self-submissions are welcome — please disclose the affiliation.

Approved submissions appear in the catalog after admin review.

## Deployment

### Docker (Self-Hosted Single File SQLite)

```bash
docker compose up -d --build
```

Persistent SQLite data lives in `/app/data/ai-navigation.db` with built-in `/api/health` checks. Run online atomic backups with `bun run db:backup` and manual/cron syncs with `bun run sync`.

### Cloudflare Workers + Cloudflare D1 + Workers AI (100% Native, Zero Third-Party Accounts)

`cloudflare.config.ts` binds **Cloudflare D1 (`DB: bindings.d1(...)`)**, **Cloudflare Workers AI (`AI: bindings.ai()`)**, Custom Domain (`ainav.becomeopc.com`), and **Cron Triggers (`0 */6 * * *`)** natively — no external database or LLM API keys are needed to run the full stack within Cloudflare's free tiers.

1. Create a gitignored `.env.prod` with at least the two required secrets:

```bash
ADMIN_PASSWORD="your-strong-password"
JWT_SECRET="at-least-32-random-characters"
```

2. Deploy (uploads secrets atomically and auto-provisions/binds `ai-navigation-db` D1 & Custom Domain):

```bash
bash scripts/deploy-cf.sh
```

Or update individual secrets later with:

```bash
bunx cf workers secrets update ADMIN_PASSWORD --worker ai-navigation
bunx cf workers secrets update JWT_SECRET --worker ai-navigation
```

Optional overrides: `CF_CUSTOM_DOMAIN` / `PUBLIC_ORIGIN`, `GITHUB_TOKEN` (set `CF_OPTIONAL_SECRETS=GITHUB_TOKEN`), `CF_AI_MODEL` / `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`.

On the first request, the Worker automatically creates the D1 schema (including SQLite FTS5) and seeds the curated 2026 catalog in chunked atomic batches. Every 6 hours, the Cron Trigger runs the 6-source Effect-TS data sync and link health pipeline within Cloudflare Workers' subrequest budget directly against D1.

## Verification

```bash
bun run check   # Biome lint/format + tsc --noEmit + bun test + production build
```

## License

MIT — A [BecomeOPC](https://becomeopc.com) open-source project.
