import { db } from "../db";
import { timingSafeEqual } from "node:crypto";
import { digest } from "../team";
import { fixError } from "../quality";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
function reply(obj: any, status = 200) {
  return Response.json(obj, { headers, status });
}
function fail(error: string, status = 400) {
  return reply({ error }, status);
}
async function handle(r: Request) {
  const u = new URL(r.url),
    q = u.searchParams,
    act = q.get("a"),
    now = Date.now();
  const post = r.method === "POST";
  if (
    post &&
    (r.headers.get("x-geo") !== "1" ||
      r.headers.get("sec-fetch-site") === "cross-site")
  )
    return fail("Invalid request", 403);
  if (act === "check" || act === "upload") {
    const token = r.headers.get("x-assignment") || "";
    if (!/^[0-9a-f-]{36}$/.test(token))
      return fail("Open the private link from your administrator.", 403);
    const row: any = await db
      .prepare("SELECT id,employee,status,expires FROM cases WHERE token=?")
      .bind(token)
      .first();
    if (!row || row.expires < now)
      return fail(
        "This link has expired or was replaced. Ask your admin for a new link.",
        403,
      );
    if (act === "check" || row.status === "Completed")
      return reply({
        ...row,
        employee: row.employee?.startsWith("Mobile:")
          ? "••••••" + row.employee.slice(-4)
          : row.employee,
      });
    if (
      !post ||
      !r.headers.get("content-type")?.startsWith("multipart/form-data")
    )
      return fail("Invalid upload");
    if (Number(r.headers.get("content-length")) > 5500000)
      return fail("Photo exceeds 5 MB.");
    const f = await r.formData(),
      photo = f.get("photo"),
      address = String(f.get("address") || "").trim();
    const [lat, lng, accuracy, captured] = [
      "lat",
      "lng",
      "accuracy",
      "captured",
    ].map((k) => Number(f.get(k) || NaN));
    if (
      !(photo instanceof File) ||
      photo.type !== "image/jpeg" ||
      photo.size < 512 ||
      photo.size > 5000000
    )
      return fail("Invalid JPEG or photo exceeds 5 MB. Retake the photo.");
    const raw = await photo.arrayBuffer(),
      v = new Uint8Array(raw);
    if (
      v[0] !== 255 ||
      v[1] !== 216 ||
      v[2] !== 255 ||
      v[v.length - 2] !== 255 ||
      v[v.length - 1] !== 217
    )
      return fail("Damaged image. Retake the photo.");
    if (
      ![lat, lng, accuracy, captured].every(Number.isFinite) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180 ||
      accuracy < 0 ||
      !address ||
      address.length > 500
    )
      return fail("Location missing or invalid. Retake the photo.");
    const issue = fixError(
      lat,
      lng,
      accuracy,
      Number(f.get("fixAt")),
      captured,
    );
    if (issue) return fail(issue + " Retake the photo.");
    if (/^address unavailable$/i.test(address))
      return fail("A resolved location is required. Retake the photo.");
    if (captured > now + 120000 || captured < now - 1800000)
      return fail("Check the device clock and retake the photo.");
    const key = crypto.randomUUID() + ".jpg";
    const [result] = await db.batch([
      db
        .prepare(
          "UPDATE cases SET photo=?,lat=?,lng=?,accuracy=?,address=?,captured=?,uploaded=?,status='Completed' WHERE id=? AND token=? AND photo IS NULL AND expires>?",
        )
        .bind(
          key,
          lat,
          lng,
          accuracy,
          address,
          captured,
          now,
          row.id,
          token,
          Date.now(),
        ),
      db
        .prepare("INSERT INTO photos(path,data) SELECT ?,? WHERE changes()=1")
        .bind(key, raw),
    ]);
    if (!result.changes) {
      return fail("Submission changed. Reload to check its status.", 409);
    }
    return reply({ status: "Completed", id: row.id });
  }
  const sessionKey = r.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)geo_session=([a-f0-9-]{36})(?:;|$)/)?.[1];
  if (act === "start" && post && !sessionKey)
    return fail("Sign in to continue.", 401);
  const session = await digest(sessionKey || "");
  const cookie = (value: string) =>
    "geo_session=" +
    value +
    "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
    (value ? 28800 : 0) +
    (u.protocol === "https:" || process.env.NODE_ENV === "production"
      ? "; Secure"
      : "");
  if (act === "logout" && post) {
    await db.prepare("DELETE FROM sessions WHERE hash=?").bind(session).run();
    return Response.json(
      { ok: true },
      { headers: { ...headers, "Set-Cookie": cookie("") } },
    );
  }
  if (act === "login" && post) {
    const { id, password } = (await r.json()) as any;
    if (
      typeof id !== "string" ||
      !/^(ADMIN|EMP[1-6])$/.test(id) ||
      typeof password !== "string" ||
      password.length > 128
    )
      return fail("Invalid credentials.", 401);
    const key = crypto.randomUUID(),
      hash = await digest(password);
    const adminKey = process.env.ADMIN_PASSWORD;
    const ok =
      id === "ADMIN"
        ? adminKey &&
          adminKey.length >= 32 &&
          timingSafeEqual(
            Buffer.from(await digest(adminKey)),
            Buffer.from(hash),
          )
        : false;
    const created = await db
      .prepare(
        `INSERT INTO sessions(hash,owner,expires) SELECT ?,?,?
 WHERE ?=1 OR EXISTS(SELECT 1 FROM staff WHERE id=? AND uid=? AND enabled=1)`,
      )
      .bind(await digest(key), id, now + 28800000, ok ? 1 : 0, id, hash)
      .run();
    if (!created.meta.changes)
      return fail("Invalid credentials or account paused.", 401);
    await db.prepare("DELETE FROM sessions WHERE expires<=?").bind(now).run();
    return Response.json(
      { ok: true },
      { headers: { ...headers, "Set-Cookie": cookie(key) } },
    );
  }
  const identity = await db
    .prepare(
      "SELECT owner FROM sessions WHERE hash=? AND expires>? AND (owner='ADMIN' OR EXISTS(SELECT 1 FROM staff WHERE id=owner AND enabled=1))",
    )
    .bind(session, now)
    .first<string>("owner");
  if (!identity) return fail("Sign in to continue.", 401);
  const admin = identity === "ADMIN",
    owner = admin ? "" : identity;
  if (act === "start" && post) return reply({ email: identity, owner });
  if (
    !admin &&
    !["list", "detail", "changes", "image", "send", "report"].includes(
      act || "",
    )
  )
    return fail("Administrator access required.", 403);
  // Only server-derived employee IDs can enter the fixed SQL scope.
  if (owner && !/^EMP[1-6]$/.test(owner)) return fail("Invalid account", 403);
  const scope = owner ? "cases.employee='" + owner + "'" : "1";
  if (act === "manage" && admin && post) {
    const { id, action } = (await r.json()) as any;
    if (!/^EMP[1-6]$/.test(id)) return fail("Unknown employee");
    if (action === "invite") {
      const code = crypto.randomUUID();
      const changed = await db
        .prepare(
          "UPDATE staff SET uid=?,email=?,enabled=1 WHERE id=? AND uid IS NULL",
        )
        .bind(await digest(code), id, id)
        .run();
      return changed.meta.changes
        ? reply({ code })
        : fail("Reset the linked account before inviting another user.");
    }
    const statements: Record<string, string> = {
      disable: "enabled=0,invite=NULL,until=NULL",
      enable: "enabled=1",
      reset: "enabled=0,uid=NULL,email=NULL,invite=NULL,until=NULL",
    };
    if (!Object.hasOwn(statements, action)) return fail("Unknown action");
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE owner=?").bind(id),
      db
        .prepare(
          "UPDATE staff SET " +
            statements[action] +
            " WHERE id=?" +
            (action === "enable" ? " AND uid IS NOT NULL" : ""),
        )
        .bind(id),
    ]);
    return reply({ ok: true });
  }
  if (act === "move" && admin && post) {
    const { id, employee } = (await r.json()) as any;
    if (!/^EMP[1-6]$/.test(employee)) return fail("Choose an employee.");
    const change = await db
      .prepare(
        "UPDATE cases SET priorEmployee=employee,employee=?,assignedAt=?,token=NULL,expires=NULL WHERE id=? AND employee IS NOT ? AND photo IS NULL AND EXISTS(SELECT 1 FROM staff WHERE id=?)",
      )
      .bind(employee, now, id, employee, employee)
      .run();
    return change.meta.changes
      ? reply({ ok: true })
      : fail("Only pending records can move to another employee.");
  }
  const from = q.get("from") || "",
    to = q.get("to") || "";
  const validDate = (v: string) =>
    !v ||
    (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v);
  if (
    (act === "list" || act === "register") &&
    (!validDate(from) || !validDate(to) || (from && to && from > to))
  )
    return fail("Choose a valid creation date range.");
  const bounds = [from, to || "9999-12-31"];
  const inRange = "substr(created,1,10) BETWEEN ?2 AND ?3";
  if (act === "register") {
    const s = (q.get("s") || "").trim().slice(0, 80),
      group = q.get("group") || "";
    const filter: Record<string, string> = {
      missing: "refs IS NULL",
      dob: "flag=1",
      review: "lookup IN ('Name differs','Multiple records')",
      multi: "lookup='Multiple records'",
      diff: "lookup='Name differs'",
    };
    const clause = Object.hasOwn(filter, group) ? filter[group] : "1";
    const offset = Math.min(
      20000,
      Math.max(0, parseInt(q.get("page") || "0") || 0) * 20,
    );
    const rows = (fields: string, end = "") =>
      db
        .prepare(
          "SELECT " +
            fields +
            " FROM drivers WHERE " +
            clause +
            " AND (?1='' OR instr(lower(candidate),lower(?1)) OR instr(lower(refs),lower(?1)) OR instr(mobile,?1) OR instr(created,?1) OR instr(dob,?1) OR CAST(source AS TEXT)=?1) AND " +
            inRange +
            end,
        )
        .bind(s, ...bounds);
    const [cnt, items] = await db.batch([
      rows("count(*) n"),
      rows("*", " ORDER BY source LIMIT 20 OFFSET " + offset),
    ]);
    return reply({ count: (cnt.results[0] as any).n, rows: items.results });
  }
  if (act === "image") {
    const key = await db
      .prepare("SELECT photo FROM cases WHERE id=? AND " + scope)
      .bind(q.get("id"))
      .first<string>("photo");
    const obj =
      key &&
      (await db
        .prepare("SELECT data FROM photos WHERE path=?")
        .bind(key)
        .first<ArrayBuffer>("data"));
    if (!obj) return fail("Photo unavailable", 404);
    return new Response(obj, {
      headers: {
        ...headers,
        "Content-Type": "image/jpeg",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }
  if (act === "list") {
    const match = (q.get("s") || "").trim().slice(0, 80),
      status = q.get("status") || "",
      state = q.get("state") || "",
      person = owner || q.get("employee") || "";
    const offset = Math.min(
      1e7,
      Math.max(0, parseInt(q.get("page") || "0") || 0) * 12,
    );
    const kind = q.get("kind");
    const date =
      kind === "assigned" || kind === "submitted"
        ? "date(" +
          (kind === "assigned" ? "assignedAt" : "uploaded") +
          "/1000,'unixepoch','+330 minutes')"
        : "(SELECT substr(created,1,10) FROM drivers WHERE source=cases.source)";
    const where =
      " FROM cases WHERE " +
      scope +
      " AND (?1='' OR employee=?1) AND (?2='' AND ?3='9999-12-31' OR " +
      date +
      " BETWEEN ?2 AND ?3)";
    const base = [person, ...bounds];
    const search =
      " AND (?4='' OR instr(lower(id),lower(?4)) OR instr(lower(name),lower(?4)) OR instr(phone,?4) OR source IN (SELECT source FROM drivers WHERE instr(lower(candidate),lower(?4))) OR instr(lower(coalesce(employee,'')),lower(?4))) AND (?5='' OR status=?5) AND (?6='' OR state=?6)";
    const filtered = (sql: string, end = "") =>
      db
        .prepare(sql + where + search + end)
        .bind(...base, match, status, state);
    const [stats, count, rows, states] = await db.batch([
      db
        .prepare(
          "SELECT count(*) total,count(uploaded) done,count(distinct employee) staff,(SELECT count(uploaded) FROM cases WHERE " +
            scope +
            ") liveDone,(SELECT count(*) FROM cases WHERE " +
            scope +
            ") assigned" +
            where,
        )
        .bind(...base),
      filtered("SELECT count(*) n"),
      filtered(
        `SELECT id,name,state,status,address,uploaded,employee,assignedAt,expires,token IS NOT NULL AS assigned,
 (SELECT created FROM drivers WHERE source=cases.source) AS created,
 (SELECT state FROM messages WHERE ref=cases.id ORDER BY created DESC LIMIT 1) AS delivery` +
          (admin
            ? ",(SELECT dob FROM drivers WHERE source=cases.source) AS dob,(SELECT flag FROM drivers WHERE source=cases.source) AS flag"
            : ""),
        " ORDER BY uploaded DESC,rowid LIMIT 12 OFFSET " + offset,
      ),
      db.prepare(
        "SELECT DISTINCT state FROM cases WHERE " + scope + " ORDER BY state",
      ),
    ]);
    return reply({
      stats: stats.results[0],
      count: (count.results[0] as any).n,
      rows: rows.results,
      states: states.results.map((x: any) => x.state),
    });
  }
  if (act === "template")
    return reply(
      (
        await db
          .prepare(
            "SELECT id FROM cases WHERE photo IS NULL AND (token IS NULL OR expires<?) ORDER BY id",
          )
          .bind(now)
          .all()
      ).results.map((x) => x.id),
    );
  if (act === "team")
    return reply(
      (
        await db
          .prepare(
            `SELECT s.id employee,s.email,s.enabled,s.until,s.initial,s.started,count(c.id) total,count(c.uploaded) done,max(c.uploaded) last FROM staff s LEFT JOIN cases c ON c.employee=s.id GROUP BY s.id ORDER BY s.id`,
          )
          .all()
      ).results,
    );
  if (act === "detail") {
    const fields = admin
      ? "cases.*,d.candidate,d.created,d.dob,d.flag,d.lookup,d.employment,d.mobile,d.region,d.refs,d.review"
      : "cases.id,cases.name,cases.phone,cases.state,cases.employee,cases.assignedAt,cases.status,cases.photo,cases.lat,cases.lng,cases.address,cases.captured,cases.uploaded,d.created,'[]' dates";
    const data = await db
      .prepare(
        "SELECT " +
          fields +
          " FROM cases LEFT JOIN drivers d ON d.source=cases.source WHERE cases.id=? AND " +
          scope,
      )
      .bind(q.get("id"))
      .first();
    if (!data) return fail("Unknown GSM ID", 404);
    const history = (
      await db
        .prepare(
          "SELECT id,state,created,updated,actor FROM messages WHERE ref=? ORDER BY created DESC LIMIT 10",
        )
        .bind(data.id)
        .all()
    ).results;
    return reply({
      ...data,
      history,
      photo: !!data.photo,
      token: data.photo ? null : data.token,
    });
  }
  if (act === "changes")
    return reply(
      await db
        .prepare(
          "SELECT count(uploaded) done,count(*) assigned,max(uploaded) last FROM cases WHERE " +
            scope,
        )
        .first(),
    );
  if (!post) return fail("Unknown request", 404);
  if (act === "send") {
    const { id, again, consent } = (await r.json()) as any;
    if (consent !== true)
      return fail("Confirm permission to send this message.");
    const actor = owner || "Admin",
      msg = crypto.randomUUID();
    const [reserved, links] = await db.batch([
      db
        .prepare(
          `INSERT INTO messages(id,ref,actor,state,created,updated)
 SELECT ?,cases.id,?,?,?,? FROM cases WHERE cases.id=? AND ${scope} AND photo IS NULL
 AND length(phone)=10 AND phone NOT GLOB '*[^0-9]*'
 AND NOT EXISTS(SELECT 1 FROM messages WHERE ref=cases.id AND (created>? OR ?=0))
 RETURNING id`,
        )
        .bind(
          msg,
          actor,
          "Draft prepared",
          now,
          now,
          id,
          now - 60000,
          again === true ? 1 : 0,
        ),
      db
        .prepare(
          `UPDATE cases SET token=CASE WHEN token IS NULL OR expires<=? THEN ? ELSE token END,expires=?
 WHERE id=? AND ${scope} AND EXISTS (SELECT 1 FROM messages WHERE id=?) RETURNING phone,token`,
        )
        .bind(now, crypto.randomUUID(), now + 604800000, id, msg),
    ]);
    if (!reserved.results.length || !links.results.length)
      return fail(
        "No message created. Check the mobile number and assignment. For repeat requests, wait one minute and reopen the record.",
        409,
      );
    const line = links.results[0] as { phone: string; token: string },
      url = (process.env.APP_ORIGIN || u.origin) + "/?capture#" + line.token;
    return reply({
      msg,
      href:
        "https://wa.me/91" +
        line.phone +
        "?text=" +
        encodeURIComponent(
          "Geo Tag App physical verification for " +
            id +
            ". Open this private link within 7 days to take and submit your GPS photo. Do not forward it. " +
            url,
        ),
    });
  }
  if (act === "report") {
    const { msg, sent } = (await r.json()) as any;
    const change = await db
      .prepare(
        "UPDATE messages SET state=?,updated=? WHERE id=? AND actor=? AND state='Draft prepared' AND ref IN (SELECT id FROM cases WHERE " +
          scope +
          ")",
      )
      .bind(
        sent === true ? "Sent (manual)" : "Not sent",
        now,
        msg,
        owner || "Admin",
      )
      .run();
    return change.meta.changes
      ? reply({ ok: true })
      : fail("Refresh the record and check the message history.");
  }
  if (act === "revoke") {
    await db
      .prepare(
        "UPDATE cases SET token=NULL,expires=NULL WHERE id=? AND photo IS NULL",
      )
      .bind(q.get("id"))
      .run();
    return reply({ ok: true });
  }
  if (act === "assign") {
    const input = (await r.json()) as string[][];
    const mode = q.get("by") || "employee";
    if (!["candidate", "employee"].includes(mode))
      return fail("Select an assignment method.");
    if (!Array.isArray(input) || !input.length || input.length > 5000)
      return fail("Enter 1–5,000 assignments.");
    const known = new Set(),
      out: any[] = [],
      valid: any[] = [];
    for (const pair of input) {
      if (
        !Array.isArray(pair) ||
        pair.length < 2 ||
        pair.length > (mode === "candidate" ? 3 : 2)
      )
        return fail("Check the columns in your file.");
      const id = String(pair[0] || "")
          .trim()
          .toUpperCase(),
        value = String(pair[1] || "").trim();
      if (!/^GSM-[A-Z0-9-]{1,45}$/.test(id) || known.has(id))
        return fail(
          "Enter a valid GSM ID once per batch. Check " + id.slice(0, 50),
        );
      known.add(id);
      let employee: string | null = value,
        phone = null;
      if (mode !== "employee") {
        const digits = value
          .replace(/[ ()-]/g, "")
          .replace(/^([+]91|91|0)(?=[0-9]{10}$)/, "");
        if (!/^[0-9]{10}$/.test(digits))
          return fail(
            id + " requires a 10-digit mobile number. You can include +91.",
          );
        if (mode === "candidate") {
          phone = digits;
          employee = String(pair[2] || "").trim() || null;
        } else employee = "Mobile:" + digits;
      }
      if (
        mode !== "mobile" &&
        employee !== null &&
        !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/.test(employee)
      )
        return fail("Check the employee ID for " + id + ".");
      valid.push({ id, employee, phone, token: crypto.randomUUID() });
    }
    const batches = [];
    for (let i = 0; i < valid.length; i += 150) {
      const pack = JSON.stringify(valid.slice(i, i + 150));
      batches.push(
        db
          .prepare(
            `UPDATE cases SET token=j.value->>'token',expires=? FROM json_each(?) j WHERE cases.id=j.value->>'id' AND ((j.value->>'employee') IS NULL OR cases.employee=j.value->>'employee') AND ((j.value->>'phone') IS NULL OR cases.phone=j.value->>'phone') AND photo IS NULL AND (token IS NULL OR expires<?) RETURNING id,employee,token`,
          )
          .bind(now + 604800000, pack, now),
      );
    }
    for (const res of await db.batch(batches)) out.push(...res.results);
    if (!out.length && valid.length === 1) {
      const row: any = await db
        .prepare("SELECT phone,status,employee FROM cases WHERE id=?")
        .bind(valid[0].id)
        .first();
      if (!row) return fail("GSM ID not found. Check the reference and retry.");
      if (valid[0].employee && valid[0].employee !== row.employee)
        return fail(
          "This ID is assigned to " +
            row.employee +
            ". Reassign it in candidate details first.",
        );
      if (valid[0].phone && valid[0].phone !== row.phone)
        return fail(
          "This mobile number does not match the candidate’s GSM ID in Excel.",
        );
      return fail(
        row.status === "Completed"
          ? "This candidate already has a submitted photo."
          : "There is already an active link. Open the candidate to copy or revoke it.",
        409,
      );
    }
    return reply(out);
  }
  return fail("Unknown action");
}
async function route(r: Request) {
  try {
    return await handle(r);
  } catch (error) {
    // Do not log SQL, request bodies, cookies, or database URLs.
    const message = error instanceof Error ? error.message : "";
    const reason = /no such (table|column)/i.test(message)
      ? "schema"
      : /unauthorized|forbidden|401|403/i.test(message)
        ? "database access"
        : /DATABASE_URL/.test(message)
          ? "database configuration"
          : "service error";
    const action = new URL(r.url).searchParams.get("a");
    console.error("Geo Tag request failed", {
      action: action === "start" || action === "login" ? action : "other",
      reason,
    });
    return fail(
      "Workspace service unavailable. Retry shortly or contact your administrator.",
      503,
    );
  }
}
export { route as GET, route as POST };
