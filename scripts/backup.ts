import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { closeDatabase, getDbContext } from "../src/db/index.ts";

async function main() {
  const ctx = await getDbContext();
  if (!ctx.url.startsWith("file:")) {
    console.log(
      `Remote Turso URL detected (${ctx.url}); use \`turso db shell\` or Turso snapshots for remote backups.`,
    );
    closeDatabase();
    return;
  }

  const backupDir = join(process.cwd(), "data", "backups");
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outPath = join(backupDir, `ai-navigation-${stamp}.db`);

  await ctx.client.execute(`VACUUM INTO '${outPath.replace(/'/g, "''")}'`);
  console.log(`Atomic online SQLite backup written to ${outPath}`);
  closeDatabase();
}

await main();
