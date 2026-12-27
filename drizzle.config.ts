import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL ?? "file:./data/ai-navigation.db";
const authToken = process.env.DATABASE_AUTH_TOKEN;

export default defineConfig({
  dialect: "turso",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url,
    ...(authToken ? { authToken } : {}),
  },
});
