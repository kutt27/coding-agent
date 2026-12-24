import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

function createDb() {
  const client = postgres(env.DATABASE_URL);
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;

let cachedDb: Db | null = null;

export function getDb(): Db {
  if (!cachedDb) {
    cachedDb = createDb();
  }
  return cachedDb;
}
