import { createClient } from "@libsql/client";
import { existsSync } from "node:fs";

const url = process.env.DATABASE_URL;
if (!url || (url.startsWith("file:") &&
    (process.env.VERCEL === "1" || !existsSync(url.slice(5))))) {
  console.error("Set DATABASE_URL to an existing database. Vercel requires remote storage.");
  process.exit(1);
}
let client;
let stage = "connection (check URL, network and database token)";
try {
  client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  await client.execute("SELECT 1");
  for (const [table, columns] of Object.entries({
    sessions: "hash, owner, expires",
    staff: "id, uid, enabled",
    cases: "id, employee, uploaded, assignedAt, priorEmployee",
    photos: "path, data",
  })) {
    stage = table + " schema (check selected database and migrations)";
    await client.execute("SELECT " + columns + " FROM " + table + " LIMIT 0");
  }
  console.log("Database reachable. Session and dashboard column checks passed. Writes untested.");
} catch {
  console.error("Database check failed at " + stage);
  process.exitCode = 1;
} finally {
  client?.close();
}
