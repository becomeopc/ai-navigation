import { closeDatabase, getDbContext } from "../src/db/index.ts";
import { seedDatabase } from "../src/db/seed.ts";

const force = process.argv.includes("--force");

async function main() {
  const ctx = await getDbContext();
  const result = await seedDatabase(ctx, { force });
  console.log(
    result.skipped
      ? `Database already populated (${result.tools} tools). Pass --force to re-seed.`
      : `Seeded ${result.categories} categories, ${result.tools} tools (with FTS5 + F32_BLOB vectors), and ${result.sources} data sources in ${ctx.url}`,
  );
  closeDatabase();
}

await main();
