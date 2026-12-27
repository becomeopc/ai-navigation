import { Effect } from "effect";
import { closeDatabase, getDbContext } from "../src/db/index.ts";
import { ensureSeeded } from "../src/db/seed.ts";
import { runAllEnabledSyncsEffect, runDataSourceSyncEffect } from "../src/server/effect/sync.ts";

const target = process.argv[2];

async function main() {
  const ctx = await getDbContext();
  await ensureSeeded(ctx);

  const runs = target
    ? [await Effect.runPromise(runDataSourceSyncEffect(target, ctx))]
    : await Effect.runPromise(runAllEnabledSyncsEffect(ctx));

  for (const run of runs) {
    console.log(
      `[${run.status.toUpperCase()}] ${run.sourceSlug}: fetched=${run.fetchedCount} added=${run.addedCount} updated=${run.updatedCount} failed=${run.failedCount} (${run.durationMs}ms) — ${run.message ?? ""}`,
    );
  }
  closeDatabase();
}

await main();
