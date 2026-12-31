import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "geo-test-"));
const env = {
  ...process.env,
  VERCEL: "0",
  RENDER: "false",
  DATABASE_AUTH_TOKEN: "",
  DATABASE_URL: "file:" + join(dir, "test.db"),
  ADMIN_PASSWORD: randomUUID(),
  NEXT_TELEMETRY_DISABLED: "1",
};
const port = String(20000 + Math.floor(Math.random() * 20000));
const child = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port],
  { env, stdio: "inherit" },
);
const url = "http://127.0.0.1:" + port;
async function call(act, cookie = "", body, status = 200, token = "") {
  const res = await fetch(url + "/api?a=" + act, {
    method: body ? "POST" : "GET",
    headers: { cookie, "X-Geo": "1", "X-Assignment": token },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  assert.equal(res.status, status, act + " status " + res.status);
  if (act === "login" && res.ok)
    return res.headers.get("set-cookie").split(";")[0];
  return res.json();
}
try {
  for (let n = 0; n < 80; n++) {
    try {
      await fetch(url);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 125));
    }
  }
  assert.equal((await fetch(url + "/healthz")).status, 503);
  // The sign-in page must work before the database has been provisioned.
  await call("start", "", {}, 401);
  await call("start", "geo_session=invalid", {}, 401);
  const stale = "geo_session=" + randomUUID();
  const unavailable = await call("start", stale, {}, 503);
  assert.match(unavailable.error, /Workspace service unavailable/);
  execFileSync(process.execPath, ["scripts/setup.mjs"], { env });
  execFileSync(process.execPath, ["scripts/check-db.mjs"], { env });
  assert.equal((await fetch(url + "/healthz")).status, 200);
  await call("start", stale, {}, 401);
  await call("team", "", undefined, 401);
  const admin = await call("login", "", {
    id: "ADMIN",
    password: env.ADMIN_PASSWORD,
  });
  assert.equal((await call("start", admin, {})).email, "ADMIN");
  const team = await call("team", admin);
  assert.deepEqual(
    team.map((x) => x.total),
    [3, 3, 3, 3, 3, 3],
  );
  const { code } = await call("manage", admin, {
    action: "invite",
    id: "EMP1",
  });
  const worker = await call("login", "", { id: "EMP1", password: code });
  assert.equal((await call("start", worker, {})).owner, "EMP1");
  await call("team", worker, undefined, 403);
  const list = await call("list&employee=EMP2", worker);
  assert.equal(list.count, 3);
  assert(list.rows.every((r) => r.employee === "EMP1"));
  const other = (await call("list&employee=EMP2", admin)).rows[0].id;
  await call("detail&id=" + other, worker, undefined, 404);
  const id = list.rows[0].id;
  const { href } = await call("send", worker, { id, consent: true });
  await call("send", worker, { id, consent: true }, 409);
  const token = new URL(href).searchParams.get("text").split("#").at(-1);
  assert.equal((await call("check", "", undefined, 200, token)).id, id);
  const form = new FormData();
  form.set(
    "photo",
    new Blob(
      [new Uint8Array([255, 216, 255, ...Array(600).fill(0), 255, 217])],
      { type: "image/jpeg" },
    ),
    "test.jpg",
  );
  for (const [k, v] of Object.entries({
    lat: 0,
    lng: 0,
    accuracy: 5,
    fixAt: Date.now(),
    captured: Date.now(),
    address: "Test",
  }))
    form.set(k, v);
  await call("upload", "", form, 200, token);
  assert.equal((await call("changes", worker)).done, 1);
  await call("manage", admin, { id: "EMP1", action: "disable" });
  await call("list", worker, undefined, 401);
  console.log("Passed role, assignment, draft, upload and session tests");
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
