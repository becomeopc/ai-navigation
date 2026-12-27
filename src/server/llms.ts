import type { CategoryDTO, ToolDTO } from "~/lib/types";
import { getPublicOrigin } from "./runtime-env";

export function formatToolMarkdown(tool: ToolDTO): string {
  const origin = getPublicOrigin();
  const flags = [
    tool.mcpSupport ? "MCP Native" : null,
    tool.openSource ? "Open Source" : null,
    tool.localFirst ? "Local-First" : null,
    tool.apiAvailable ? "API Available" : null,
    tool.chineseFriendly ? "Chinese Friendly" : null,
  ].filter(Boolean);

  return [
    `# ${tool.name}`,
    "",
    `> ${tool.taglineEn || tool.tagline}`,
    tool.tagline && tool.tagline !== tool.taglineEn ? `> ${tool.tagline}` : "",
    "",
    `- **URL**: ${tool.url}`,
    `- **AI Nav Page**: ${origin}/tool/${tool.slug}`,
    `- **Category**: ${tool.categoryNameEn} (${tool.categoryName}) [\`${tool.categorySlug}\`]`,
    `- **Type**: \`${tool.resourceType}\` · **Pricing**: \`${tool.pricing}\``,
    flags.length > 0 ? `- **Capabilities**: ${flags.join(", ")}` : "",
    tool.platforms.length > 0 ? `- **Platforms**: ${tool.platforms.join(", ")}` : "",
    tool.tags.length > 0 ? `- **Tags**: ${tool.tags.map((t) => `\`${t}\``).join(" ")}` : "",
    tool.githubRepo
      ? `- **GitHub**: https://github.com/${tool.githubRepo} (${tool.githubStars.toLocaleString()} stars${tool.license ? `, ${tool.license}` : ""})`
      : "",
    tool.installCommand ? `- **Install**: \`${tool.installCommand}\`` : "",
    tool.docsUrl ? `- **Docs**: ${tool.docsUrl}` : "",
    tool.llmsTxtUrl ? `- **llms.txt**: ${tool.llmsTxtUrl}` : "",
    "",
    "## Summary",
    "",
    tool.descriptionEn || tool.description,
    tool.description && tool.description !== tool.descriptionEn ? `\n${tool.description}` : "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export function buildLlmsTxt(categories: CategoryDTO[], tools: ToolDTO[]): string {
  const origin = getPublicOrigin();
  const featured = tools.filter((t) => t.featured).slice(0, 15);
  const mcpTools = tools.filter((t) => t.mcpSupport).slice(0, 15);

  return [
    "# AI Nav",
    "",
    "> AI-Native Tool Index & Agent Discovery Workbench — curated 2026 directory of foundation models, coding agents, MCP servers, local runtimes, and multimodal AI tools.",
    "",
    "## Machine & Agent Interfaces",
    "",
    `- [Streamable HTTP MCP Endpoint](${origin}/api/mcp): JSON-RPC 2.0 MCP server exposing search_tools, get_tool, list_categories, recommend_stack, trending_tools, and submit_tool`,
    `- [Full Catalog Markdown](${origin}/llms-full.txt): Complete structured index of all ${tools.length} approved tools`,
    `- [Open JSON Tools API](${origin}/api/v1/tools): Hybrid FTS5 + vector search & faceted catalog endpoint`,
    `- [Open Categories API](${origin}/api/v1/categories): Taxonomy with live tool counts`,
    `- [Trending API](${origin}/api/v1/trending): Popular, open-source stars, MCP ecosystem, and newest boards`,
    `- [RSS Feed](${origin}/rss.xml): Latest curated additions`,
    "",
    "## Categories",
    "",
    ...categories.map(
      (c) =>
        `- [${c.nameEn} / ${c.name}](${origin}/?category=${c.slug}): ${c.descriptionEn || c.description} (${c.toolCount ?? 0} tools)`,
    ),
    "",
    "## Featured Tools",
    "",
    ...featured.map(
      (t) => `- [${t.name}](${origin}/tool/${t.slug}) (${t.url}): ${t.taglineEn || t.tagline}`,
    ),
    "",
    "## MCP-Native Ecosystem Highlights",
    "",
    ...mcpTools.map((t) => `- [${t.name}](${origin}/tool/${t.slug}): ${t.taglineEn || t.tagline}`),
  ].join("\n");
}

export function buildLlmsFullTxt(categories: CategoryDTO[], tools: ToolDTO[]): string {
  const origin = getPublicOrigin();
  const byCategory = new Map<string, ToolDTO[]>();
  for (const t of tools) {
    const arr = byCategory.get(t.categorySlug) ?? [];
    arr.push(t);
    byCategory.set(t.categorySlug, arr);
  }

  const sections: string[] = [
    "# AI Nav — Full Machine-Readable Catalog",
    "",
    `> Origin: ${origin} | MCP Endpoint: ${origin}/api/mcp | Total Approved Tools: ${tools.length}`,
    "",
  ];

  for (const cat of categories) {
    const catTools = byCategory.get(cat.slug) ?? [];
    if (catTools.length === 0) continue;
    sections.push(`## ${cat.nameEn} (${cat.name}) [\`${cat.slug}\`]`, "");
    for (const t of catTools) {
      const badges = [
        t.resourceType,
        t.pricing,
        t.mcpSupport ? "MCP" : null,
        t.openSource ? "OSS" : null,
        t.localFirst ? "Local" : null,
        t.githubStars > 0 ? `★${t.githubStars}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      sections.push(
        `- **${t.name}** — ${t.url} ([details](${origin}/tool/${t.slug})) [${badges}]`,
        `  - ${t.taglineEn || t.tagline}`,
        t.installCommand ? `  - Install: \`${t.installCommand}\`` : "",
      );
    }
    sections.push("");
  }

  return sections.filter((line, idx, arr) => !(line === "" && arr[idx - 1] === "")).join("\n");
}

export function buildRobotsTxt(): string {
  const origin = getPublicOrigin();
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/admin/",
    "Disallow: /api/auth/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    `# AI Agents: see ${origin}/llms.txt and ${origin}/api/mcp`,
  ].join("\n");
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildSitemapXml(tools: ToolDTO[]): string {
  const origin = getPublicOrigin();
  const staticPaths = ["/", "/discover", "/rankings", "/mcp", "/submit"];
  const urls = [
    ...staticPaths.map(
      (p) => `  <url><loc>${escapeXml(`${origin}${p}`)}</loc><changefreq>daily</changefreq></url>`,
    ),
    ...tools.map(
      (t) =>
        `  <url><loc>${escapeXml(`${origin}/tool/${t.slug}`)}</loc><lastmod>${escapeXml(t.updatedAt)}</lastmod><changefreq>weekly</changefreq></url>`,
    ),
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
  ].join("\n");
}

export function buildRssXml(tools: ToolDTO[]): string {
  const origin = getPublicOrigin();
  const latest = [...tools].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);

  const items = latest.map(
    (t) => `    <item>
      <title>${escapeXml(t.name)}</title>
      <link>${escapeXml(`${origin}/tool/${t.slug}`)}</link>
      <guid isPermaLink="true">${escapeXml(`${origin}/tool/${t.slug}`)}</guid>
      <description>${escapeXml(`${t.tagline} | ${t.taglineEn}`)}</description>
      <category>${escapeXml(t.categoryNameEn)}</category>
      <pubDate>${new Date(t.createdAt || Date.now()).toUTCString()}</pubDate>
    </item>`,
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "  <channel>",
    "    <title>AI Nav — AI-Native Tool Index</title>",
    `    <link>${escapeXml(origin)}</link>`,
    "    <description>Curated 2026 AI models, coding agents, MCP servers, and open-source AI tools.</description>",
    ...items,
    "  </channel>",
    "</rss>",
  ].join("\n");
}
