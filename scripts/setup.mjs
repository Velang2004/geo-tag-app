import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
const db = createClient({
  url: process.env.DATABASE_URL || "file:geo.db",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});
const file = process.argv[2];
const records = file
  ? JSON.parse(readFileSync(file, "utf8"))
  : Array.from({ length: 18 }, (_, i) => ({
      id: "GSM-TEST-" + (i + 1),
      name: "Demo " + (i + 1),
      phone: "0000000000",
      state: "Example",
      created: new Date().toISOString().slice(0, 10),
    }));
const ids = new Set();
for (const row of records) {
  if (
    !/^GSM-[A-Z0-9-]{1,45}$/.test(row.id) ||
    ids.has(row.id) ||
    !row.name?.trim() ||
    !/^\d{10}$/.test(row.phone) ||
    !/^\d{4}-\d{2}-\d{2}/.test(row.created)
  )
    throw Error("Check IDs, name, phone and date at record " + (ids.size + 1));
  ids.add(row.id);
}
if (!ids.size) throw Error("Empty import");
for (let i = records.length - 1; i > 0; i--) {
  const j = randomInt(i + 1);
  [records[i], records[j]] = [records[j], records[i]];
}
const now = Date.now();
const queries = readFileSync(new URL("../schema.sql", import.meta.url), "utf8")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);
for (let i = 1; i <= 6; i++)
  queries.push({
    sql: "insert into staff(id,started) values(?,?)",
    args: ["EMP" + i, now],
  });
records.forEach(({ id, name, phone, state = "", created, dob = "" }, i) => {
  queries.push({
    sql: "insert into drivers values(?,?,?,?,?,?,?,'','','[]',0)",
    args: [i + 1, name, id, String(phone), created, dob, state],
  });
  queries.push({
    sql: "insert into cases(id,name,phone,state,source,dates,employee,assignedAt) values(?,?,?,?,?,'[]',?,?)",
    args: [id, name, String(phone), state, i + 1, "EMP" + (1 + (i % 6)), now],
  });
});
queries.push(
  "UPDATE staff SET initial=(SELECT count(*) FROM cases WHERE employee=staff.id)",
);
await db.batch(queries, "write");
db.close();
console.log("Assigned", records.length, "records to six employees");
