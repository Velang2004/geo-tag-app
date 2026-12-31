import { createClient, type Client, type InStatement } from "@libsql/client";
let client: Client;
function connection() {
  const url = process.env.DATABASE_URL;
  if ((process.env.VERCEL === "1" || process.env.RENDER === "true") && (!url || /^file:/i.test(url)))
    throw Error("Remote DATABASE_URL required on hosted deployments");
  if (!client)
    client = createClient({
      url: url || "file:geo.db",
      authToken: process.env.DATABASE_AUTH_TOKEN,
    });
  return client;
}
class Statement {
  args: any[] = [];
  constructor(public sql: string) {}
  bind(...args: any[]) {
    this.args = args;
    return this;
  }
  query(): InStatement {
    // Expand SQLite numbered parameters for the HTTP driver.
    const args: any[] = [];
    const sql = this.sql.replace(/\?(\d+)/g, (_, n) => {
      args.push(this.args[Number(n) - 1]);
      return "?";
    });
    return { sql, args: args.length ? args : this.args };
  }
  async first<T = any>(field?: string): Promise<T | null> {
    const row = (await connection().execute(this.query())).rows[0];
    return row ? ((field ? row[field] : row) as T) : null;
  }
  async all() {
    return { results: (await connection().execute(this.query())).rows };
  }
  async run() {
    return {
      meta: {
        changes: (await connection().execute(this.query())).rowsAffected,
      },
    };
  }
}
export const db = {
  prepare: (sql: string) => new Statement(sql),
  async batch(queries: Statement[]) {
    const results = await connection().batch(
      queries.map((s) => s.query()),
      "write",
    );
    return results.map((x) => ({
      results: x.rows as any[],
      changes: x.rowsAffected,
    }));
  },
};
