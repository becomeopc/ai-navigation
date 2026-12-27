import { getRuntimeEnv } from "~/server/runtime-env";

export const LOCAL_VECTOR_DIM = 64;
export const SEMANTIC_VECTOR_DIM = 1536;

/**
 * Curated bilingual semantic concept buckets so zero-key local F32_BLOB vectors
 * capture real intent overlap between Chinese and English queries (e.g.
 * "写代码/编程" <-> "coding/ide/agent", "本地开源模型" <-> "ollama/local/open-source").
 */
const CONCEPT_GROUPS: readonly (readonly string[])[] = [
  ["chat", "assistant", "conversation", "llm", "对话", "聊天", "助手", "问答", "大模型"],
  [
    "code",
    "coding",
    "programming",
    "ide",
    "editor",
    "dev",
    "developer",
    "编程",
    "代码",
    "开发",
    "写代码",
  ],
  ["agent", "autonomous", "agentic", "workflow", "智能体", "代理", "自动化", "工作流"],
  ["mcp", "protocol", "connector", "tool-use", "server", "协议", "插件", "连接器"],
  ["open-source", "oss", "github", "mit", "apache", "open-weights", "开源", "免费开源"],
  ["local", "offline", "privacy", "self-host", "ollama", "gguf", "本地", "私有", "离线", "部署"],
  [
    "image",
    "art",
    "design",
    "ui",
    "figma",
    "draw",
    "photo",
    "图像",
    "绘画",
    "设计",
    "生图",
    "作图",
  ],
  ["video", "motion", "animation", "film", "cinema", "clip", "视频", "动画", "短片", "剪辑"],
  ["audio", "voice", "speech", "music", "tts", "stt", "podcast", "语音", "音频", "音乐", "配音"],
  [
    "search",
    "research",
    "rag",
    "knowledge",
    "citation",
    "paper",
    "搜索",
    "研究",
    "检索",
    "知识库",
    "论文",
  ],
  [
    "writing",
    "docs",
    "note",
    "presentation",
    "slides",
    "deck",
    "写作",
    "文档",
    "笔记",
    "ppt",
    "演示",
  ],
  ["api", "router", "inference", "gpu", "cloud", "gateway", "sdk", "推理", "路由", "接口", "算力"],
  ["browser", "scrape", "crawl", "sandbox", "e2b", "web", "浏览器", "爬虫", "抓取", "沙箱"],
  ["cli", "terminal", "shell", "command", "终端", "命令行"],
  ["chinese", "zh", "cn", "china", "中文", "国产", "国内"],
  ["free", "freemium", "budget", "cheap", "免费", "低成本", "白嫖"],
];

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const latin = lower.match(/[a-z0-9][a-z0-9._+-]{1,}/g) ?? [];
  const cjkChars = lower.match(/[\u4e00-\u9fff]+/g) ?? [];
  const cjkTokens: string[] = [];
  for (const run of cjkChars) {
    cjkTokens.push(run);
    for (let i = 0; i < run.length - 1; i += 1) {
      cjkTokens.push(run.slice(i, i + 2));
    }
  }
  return [...latin, ...cjkTokens];
}

/**
 * Deterministic 64-dim unit-normalized feature vector stored directly in libSQL `F32_BLOB(64)`.
 * Dimensions 0..15 represent bilingual AI concept clusters (weighted strongly).
 * Dimensions 16..63 represent hashed token/trigram projections (signed random projection).
 */
export function computeLocalVector(text: string): number[] {
  const vec = new Float32Array(LOCAL_VECTOR_DIM);
  const lower = text.toLowerCase();

  // 1. Bilingual concept projection (dims 0..15)
  for (let c = 0; c < CONCEPT_GROUPS.length; c += 1) {
    const terms = CONCEPT_GROUPS[c];
    let hits = 0;
    for (const term of terms) {
      if (lower.includes(term)) hits += 1;
    }
    if (hits > 0) {
      vec[c] = 1.6 + Math.min(hits, 4) * 0.45;
    }
  }

  // 2. Signed feature hashing for exact/subword lexical semantics (dims 16..63)
  const tokens = tokenize(lower);
  const hashSpace = LOCAL_VECTOR_DIM - CONCEPT_GROUPS.length;
  for (const token of tokens) {
    const h = fnv1a(token);
    const bucket = CONCEPT_GROUPS.length + (h % hashSpace);
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * 0.65;

    if (token.length >= 4 && /^[a-z0-9]+$/.test(token)) {
      for (let i = 0; i <= token.length - 3; i += 1) {
        const tri = token.slice(i, i + 3);
        const th = fnv1a(tri);
        const tb = CONCEPT_GROUPS.length + (th % hashSpace);
        const tsign = (th & 1) === 0 ? 1 : -1;
        vec[tb] += tsign * 0.25;
      }
    }
  }

  // L2 normalize so cosine distance is well-calibrated; return empty array when input carries no signal
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) {
    return [];
  }
  for (let i = 0; i < vec.length; i += 1) {
    vec[i] = Number((vec[i] / norm).toFixed(6));
  }

  return Array.from(vec);
}

export function serializeVectorLiteral(vec: number[]): string {
  if (vec.length === 0) {
    return `[${new Array(LOCAL_VECTOR_DIM).fill(0).join(",")}]`;
  }
  return `[${vec.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(",")}]`;
}

/**
 * Parse stored vector payloads returned by either Cloudflare D1 (`TEXT` JSON arrays
 * or `BLOB` byte arrays) or libSQL (`Uint8Array` / `ArrayBuffer`).
 */
export function parseStoredVector(raw: unknown): number[] | null {
  if (!raw) return null;

  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((n) => (typeof n === "number" && Number.isFinite(n) ? n : 0));
      }
    } catch {
      return null;
    }
    return null;
  }

  if (raw instanceof Float32Array) {
    return Array.from(raw);
  }

  if (raw instanceof Uint8Array && raw.byteLength >= 4 && raw.byteLength % 4 === 0) {
    const view = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    return Array.from(view);
  }

  if (raw instanceof ArrayBuffer && raw.byteLength >= 4 && raw.byteLength % 4 === 0) {
    return Array.from(new Float32Array(raw));
  }

  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === "number") {
    return raw as number[];
  }

  return null;
}

/**
 * Cosine distance in `[0, 2]` matching libSQL's `vector_distance_cos(a, b)` semantics.
 */
export function cosineDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 1;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 1;
  const sim = Math.max(-1, Math.min(1, dot / denom));
  return 1 - sim;
}

export function buildToolEmbeddingText(input: {
  name: string;
  tagline: string;
  taglineEn?: string;
  description: string;
  descriptionEn?: string;
  categorySlug?: string;
  resourceType?: string;
  pricing?: string;
  tags?: string[];
  platforms?: string[];
  capabilities?: string[];
  openSource?: boolean;
  mcpSupport?: boolean;
  localFirst?: boolean;
  chineseFriendly?: boolean;
}): string {
  const flags = [
    input.openSource ? "open-source oss 开源" : "",
    input.mcpSupport ? "mcp model context protocol 协议" : "",
    input.localFirst ? "local offline privacy 本地 离线" : "",
    input.chineseFriendly ? "chinese cn 中文 国产" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    input.name,
    input.tagline,
    input.taglineEn ?? "",
    input.description,
    input.descriptionEn ?? "",
    input.categorySlug ?? "",
    input.resourceType ?? "",
    input.pricing ?? "",
    (input.tags ?? []).join(" "),
    (input.platforms ?? []).join(" "),
    (input.capabilities ?? []).join(" "),
    flags,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Optional external semantic embedding via OpenAI-compatible `/embeddings` endpoint.
 * Returns null gracefully when unconfigured or unreachable so local F32_BLOB + FTS5
 * hybrid search never breaks.
 */
export async function computeOptionalSemanticVector(text: string): Promise<number[] | null> {
  const apiKey = getRuntimeEnv("EMBEDDING_API_KEY") || getRuntimeEnv("OPENAI_API_KEY");
  const baseUrl =
    getRuntimeEnv("EMBEDDING_BASE_URL") ||
    getRuntimeEnv("OPENAI_BASE_URL") ||
    "https://api.openai.com/v1";
  const model = getRuntimeEnv("EMBEDDING_MODEL") || "text-embedding-3-small";

  if (!apiKey) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/embeddings`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: text.slice(0, 4000),
        dimensions: SEMANTIC_VECTOR_DIM,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
    const emb = json.data?.[0]?.embedding;
    if (!Array.isArray(emb) || emb.length !== SEMANTIC_VECTOR_DIM) return null;
    return emb;
  } catch {
    return null;
  }
}
