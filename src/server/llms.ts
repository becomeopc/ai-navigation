import type { CategoryDTO, ToolDTO } from "~/lib/types";
import { getPublicOrigin } from "./runtime-env";

export function formatToolMarkdown(tool: ToolDTO): string {
  const origin = getPublicOrigin();
  const flags: string[] = [];
  if (tool.mcpSupport) flags.push("MCP Native");
  if (tool.openSource) flags.push("Open Source");
  if (tool.localFirst) flags.push("Local-First");
  if (tool.apiAvailable) flags.push("API Available");
  if (tool.chineseFriendly) flags.push("Chinese Friendly");

  const lines: string[] = [`# ${tool.name}`, "", `> ${tool.taglineEn || tool.tagline}`];

  if (tool.tagline && tool.tagline !== tool.taglineEn) {
    lines.push(`> ${tool.tagline}`);
  }

  lines.push(
    "",
    `- **URL**: ${tool.url}`,
    `- **AI Nav Page**: ${origin}/tool/${tool.slug}`,
    `- **Category**: ${tool.categoryNameEn} (${tool.categoryName}) [\`${tool.categorySlug}\`]`,
    `- **Type**: \`${tool.resourceType}\` · **Pricing**: \`${tool.pricing}\``,
  );

  if (flags.length > 0) {
    lines.push(`- **Capabilities**: ${flags.join(", ")}`);
  }
  if (tool.platforms.length > 0) {
    lines.push(`- **Platforms**: ${tool.platforms.join(", ")}`);
  }
  if (tool.tags.length > 0) {
    const formattedTags = tool.tags.map((tag) => `\`${tag}\``).join(" ");
    lines.push(`- **Tags**: ${formattedTags}`);
  }
  if (tool.githubRepo) {
    const licenseSuffix = tool.license ? `, ${tool.license}` : "";
    lines.push(
      `- **GitHub**: https://github.com/${tool.githubRepo} (${tool.githubStars.toLocaleString()} stars${licenseSuffix})`,
    );
  }
  if (tool.installCommand) {
    lines.push(`- **Install**: \`${tool.installCommand}\``);
  }
  if (tool.docsUrl) {
    lines.push(`- **Docs**: ${tool.docsUrl}`);
  }
  if (tool.llmsTxtUrl) {
    lines.push(`- **llms.txt**: ${tool.llmsTxtUrl}`);
  }

  lines.push("", "## Summary", "", tool.descriptionEn || tool.description);
  if (tool.description && tool.description !== tool.descriptionEn) {
    lines.push("", tool.description);
  }

  return lines.join("\n");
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
      const badges: string[] = [t.resourceType, t.pricing];
      if (t.mcpSupport) badges.push("MCP");
      if (t.openSource) badges.push("OSS");
      if (t.localFirst) badges.push("Local");
      if (t.githubStars > 0) badges.push(`★${t.githubStars}`);

      sections.push(
        `- **${t.name}** — ${t.url} ([details](${origin}/tool/${t.slug})) [${badges.join(" · ")}]`,
        `  - ${t.taglineEn || t.tagline}`,
      );
      if (t.installCommand) {
        sections.push(`  - Install: \`${t.installCommand}\``);
      }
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
  const urls: string[] = [];

  for (const path of staticPaths) {
    const loc = escapeXml(`${origin}${path}`);
    urls.push(`  <url><loc>${loc}</loc><changefreq>daily</changefreq></url>`);
  }
  for (const tool of tools) {
    const loc = escapeXml(`${origin}/tool/${tool.slug}`);
    const lastmod = escapeXml(tool.updatedAt);
    urls.push(
      `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq></url>`,
    );
  }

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

  const items = latest.map((t) => {
    const link = escapeXml(`${origin}/tool/${t.slug}`);
    const title = escapeXml(t.name);
    const desc = escapeXml(`${t.tagline} | ${t.taglineEn}`);
    const category = escapeXml(t.categoryNameEn);
    const pubDate = new Date(t.createdAt || Date.now()).toUTCString();
    return [
      "    <item>",
      `      <title>${title}</title>`,
      `      <link>${link}</link>`,
      `      <guid isPermaLink="true">${link}</guid>`,
      `      <description>${desc}</description>`,
      `      <category>${category}</category>`,
      `      <pubDate>${pubDate}</pubDate>`,
      "    </item>",
    ].join("\n");
  });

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
