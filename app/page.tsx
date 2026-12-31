"use client";
import { MAX_AGE, fixError } from "./quality";
import { stampJPEG } from "./jpeg";
import {
  addressFor,
  distance,
  mapFor,
  paint,
  type Fix,
  type Scene,
} from "./geo";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  UserRoundCheck,
  Link2,
  MapPin,
  Search,
  Camera,
  Clock3,
  CloudCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Copy,
  X,
  Download,
  RotateCcw,
  LocateFixed,
  SwitchCamera,
  Image as Picture,
  ShieldCheck,
  CalendarDays,
  Menu,
  ScanLine,
  RefreshCw,
  LogOut,
  SlidersHorizontal,
  FileSpreadsheet,
  Plus,
  CheckCircle2,
  LockKeyhole,
  Upload,
  AlertCircle,
} from "lucide-react";
const fmt = (n: number) => n.toLocaleString("en-IN");
const when = (t: number) =>
  new Date(t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const today = () =>
  new Date().toLocaleDateString("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const link = (t: string) => location.origin + "/?capture#" + t;
async function api(action: string, body?: any, token?: string) {
  const res = await fetch("/api?a=" + action, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: { "X-Geo": "1", ...(token ? { "X-Assignment": token } : {}) },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Connection interrupted. Reload and try again.");
  const data: any = await res.json();
  if (!res.ok) {
    if ((res.status === 403 || res.status === 401) && action === "changes")
      location.reload();
    throw Error(data.error);
  }
  return data;
}
function Brand() {
  return (
    <div className="brand">
      <i>
        <b />
        <b />
        <b />
      </i>
      Geo Tag<span>App</span>
    </div>
  );
}
function Stamp({ d }: { d: any }) {
  return (
    <div className="stamp">
      <strong>
        <MapPin size={17} />
        {d.address}
      </strong>
      <div>
        {d.lat.toFixed(6)}, {d.lng.toFixed(6)}
      </div>
      <div>{when(d.captured)}</div>
    </div>
  );
}
const OpenCapture = createContext<(token: string) => void>(() => {});
function Capture({ token, onBack }: { token: string; onBack?: () => void }) {
  const cached = useRef<Scene | null>(null);
  const [locating, locate] = useState(false);
  const [item, setItem] = useState<any>(),
    [err, error] = useState(""),
    [preview, set] = useState<any>(),
    [working, busy] = useState(""),
    [live, ready] = useState(false),
    [ok, success] = useState(false);
  const resume = useRef(false);
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    front = useRef(false);
  function stop() {
    locate(false);
    resume.current = false;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    ready(false);
  }
  useEffect(() => {
    api("check", null, token)
      .then(setItem)
      .catch((e) => error(e.message));
    return stop;
  }, [token]);
  async function start() {
    stop();
    showScene(null);
    error("");
    set(null);
    busy("Opening camera…");
    try {
      if (!navigator.mediaDevices?.getUserMedia || !navigator.geolocation)
        throw Error("Use Chrome or Safari over HTTPS with location enabled.");
      locate(true);
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: front.current ? "user" : "environment" },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      if (!video.current || document.hidden) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      video.current!.srcObject = s;
      await video.current!.play();
      s.getVideoTracks()[0].onended = () => {
        stop();
        error("Camera disconnected. Open it again.");
      };
      resize(video.current!.videoWidth / video.current!.videoHeight || 4 / 3);
      ready(true);
    } catch (e: any) {
      stop();
      error(
        e.name === "NotAllowedError"
          ? "Allow camera access in your browser settings, then try again."
          : e.name === "NotFoundError"
            ? "No camera found. Open the link on a phone."
            : e.name === "Error"
              ? e.message
              : "Cannot start the camera. Close other camera apps and retry.",
      );
    } finally {
      busy("");
    }
  }
  useEffect(() => {
    function visible() {
      if (!document.hidden && resume.current) {
        resume.current = false;
        if (!preview && !working && item?.status === "Pending") start();
      }
    }
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [item, preview, working]);
  const layer = useRef<HTMLCanvasElement>(null);
  const [scene, showScene] = useState<Scene | null>(null),
    [note, setNote] = useState(""),
    [retry, reset] = useState(0),
    [ratio, resize] = useState(4 / 3);
  useEffect(() => {
    if (!locating) return;
    let closed = false,
      requesting = false,
      blocked = false,
      permission: PermissionStatus | null = null,
      sequence = 0,
      anchor: Fix | null = null,
      latest: Fix | null = null,
      resolved: Scene | null = null;
    function clear() {
      showScene(null);
      resolved = null;
      anchor = null;
      sequence++;
    }
    async function onFix(pos: GeolocationPosition) {
      if (closed) return;
      blocked = false;
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      if (latest && latest.at > pos.timestamp) return;
      const problem = fixError(lat, lng, accuracy, pos.timestamp, Date.now());
      if (problem) {
        clear();
        setNote(problem);
        latest = null;
        return;
      }
      const f = { lat, lng, accuracy, at: pos.timestamp };
      latest = f;

      if (
        anchor &&
        distance(f, anchor) < Math.min(10, 50 * Math.cos((lat * Math.PI) / 180))
      ) {
        if (resolved) {
          resolved = { ...resolved, fix: f };
          showScene(resolved);
        }
        return;
      }
      clear();
      const prior = cached.current;
      if (
        prior?.map &&
        Date.now() - prior.fix.at < 60000 &&
        distance(f, prior.anchor) <
          Math.min(5, 50 * Math.cos((lat * Math.PI) / 180))
      ) {
        anchor = prior.anchor;
        resolved = { ...prior, fix: f };
        showScene(resolved);
        setNote("");
        return;
      }
      anchor = f;
      const request = sequence;
      function current() {
        return !closed && request === sequence;
      }
      setNote("GPS ready · Finding address…");
      // Keep a successful lookup while the other service retries.
      async function lookup<T>(label: string, load: () => Promise<T>) {
        for (let attempt = 0; current(); attempt++) {
          try {
            return await load();
          } catch {
            if (!current()) return;
            setNote(label + " unavailable. Retrying…");
            await new Promise((r) =>
              setTimeout(r, Math.min(8000, 1500 * 2 ** attempt)),
            );
          }
        }
      }
      const tiles = lookup("Map", () => mapFor(f));
      const place = await lookup("Address", () => addressFor(f));
      if (!current() || !place) return;
      setNote(place.address + " · Loading map…");
      const map = await tiles;
      if (!current() || !map) return;
      if (!latest || Date.now() - latest.at > MAX_AGE) {
        clear();
        setNote("Updating GPS…");
        return;
      }
      resolved = { ...place, fix: latest, anchor: f, map };
      cached.current = resolved;
      showScene(resolved);
      setNote("");
    }
    function failed(e: GeolocationPositionError) {
      if (closed) return;
      if (e.code === 1 || !latest || Date.now() - latest.at > MAX_AGE) {
        blocked = e.code === 1;
        latest = null;
        clear();
        setNote(
          blocked
            ? "Allow location for this site in browser settings."
            : "Turn on location and move outdoors. Waiting for live GPS…",
        );
      }
    }
    setNote("Getting live location…");
    showScene(null);
    const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };
    const watch = navigator.geolocation.watchPosition(onFix, failed, options);
    function changed() {
      if (closed || !permission) return;
      if (permission.state === "granted" && blocked) {
        blocked = false;
        reset((n) => n + 1);
      }
      if (permission.state === "denied") {
        blocked = true;
        clear();
        latest = null;
        setNote("Allow location for this site in browser settings.");
      }
    }
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => {
        if (closed) return;
        permission = p;
        p.addEventListener("change", changed);
      })
      .catch(() => {});
    const began = Date.now();
    const timer = setInterval(() => {
      if (document.hidden || blocked || closed) return;
      if (!latest && Date.now() - began < 8000) return;
      if (latest && Date.now() - latest.at > MAX_AGE) {
        clear();
        setNote("Updating GPS…");
      }
      if (!requesting && (!latest || Date.now() - latest.at > 10000)) {
        requesting = true;
        navigator.geolocation.getCurrentPosition(
          (p) => {
            requesting = false;
            onFix(p);
          },
          (e) => {
            requesting = false;
            failed(e);
          },
          options,
        );
      }
    }, 2000);
    function hide() {
      if (document.hidden) {
        const waiting = !resolved;
        clear();
        stop();
        resume.current = waiting;
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      closed = true;
      permission?.removeEventListener("change", changed);
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [locating, retry]);
  useEffect(() => {
    const c = layer.current;
    if (!live || !c) return;
    function redraw() {
      if (!c) return;
      c.width = 1600;
      c.height = Math.round(1600 / ratio);
      if (scene) paint(c, scene, Date.now());
    }
    redraw();
    const timer = setInterval(redraw, 1000);
    return () => clearInterval(timer);
  }, [live, scene, ratio]);
  async function snap() {
    error("");
    if (
      !scene?.map ||
      fixError(
        scene.fix.lat,
        scene.fix.lng,
        scene.fix.accuracy,
        scene.fix.at,
        Date.now(),
      )
    ) {
      showScene(null);
      reset((n) => n + 1);
      return;
    }
    busy("Saving preview…");
    try {
      const v = video.current!,
        canvas = document.createElement("canvas"),
        scale = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight));
      if (!v.videoWidth || v.readyState < 2)
        throw Error("Wait for the camera to load.");
      canvas.width = v.videoWidth * scale;
      canvas.height = v.videoHeight * scale;
      const captured = Date.now(),
        { lat, lng, accuracy } = scene.fix;
      canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
      paint(canvas, scene, captured);
      const meta = {
        address: scene.address,
        lat,
        lng,
        accuracy,
        captured,
        fixAt: scene.fix.at,
      };
      const pixels = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Please retake the photo."))),
          "image/jpeg",
          0.89,
        ),
      );
      const photo = await stampJPEG(pixels, meta);
      stop();
      set({ photo, url: URL.createObjectURL(photo), meta });
    } catch (e: any) {
      error(e.message);
    } finally {
      busy("");
    }
  }
  async function send() {
    busy("Uploading…");
    error("");
    try {
      const form = new FormData();
      form.append("photo", preview.photo, "capture.jpg");
      Object.entries(preview.meta).forEach(([k, v]) => form.set(k, String(v)));
      await api("upload", form, token);
      URL.revokeObjectURL(preview.url);
      set(null);
      setItem({ ...item, status: "Completed" });
      success(true);
    } catch (e: any) {
      error(e.message + " Your preview is kept. Retry Continue.");
    } finally {
      busy("");
    }
  }
  const canReturn = !!onBack || item?.admin;
  function back() {
    if (
      preview &&
      !confirm("Discard this unsent photo and return to the dashboard?")
    )
      return;
    if (preview) URL.revokeObjectURL(preview.url);
    stop();
    if (onBack) onBack();
    else location.replace("/");
  }
  const backButton = canReturn ? (
    <button
      className="dashboardBack"
      disabled={working === "Uploading…" || working === "Saving preview…"}
      onClick={back}
    >
      <ChevronLeft />
      Back to dashboard
    </button>
  ) : null;
  return (
    <main className="capture">
      <Brand />
      <section>
        {!live && backButton}
        <div className="line">
          <h2>Physical verification</h2>
          <Camera />
        </div>
        {item && (
          <p>
            {item.id + (item.employee ? " · Employee " + item.employee : "")}
          </p>
        )}
        {err && (
          <div role="alert" className="error">
            {err}
          </div>
        )}
        {!item && !err && <p>Checking your link…</p>}
        {item &&
          (item.status === "Completed" ? (
            <div className="center">
              <CheckCircle2 size={46} />
              <h2>Photo submitted</h2>
              <p>This reference is complete. You can close this page.</p>
            </div>
          ) : (
            <>
              <div className={live ? "viewfinder" : "lens"}>
                {live && (
                  <div className="camtop">
                    <div className="camNav">
                      {backButton}
                      <button
                        aria-label="Close camera"
                        disabled={!!working}
                        onClick={stop}
                      >
                        <X />
                      </button>
                    </div>
                    <b>{item.id}</b>
                    <span>
                      <LocateFixed />
                      {scene ? "Live GPS" : "Locating…"}
                    </span>
                  </div>
                )}
                <div
                  className="cameraFrame"
                  style={
                    live
                      ? {
                          ...{ "--ratio": ratio },
                          width:
                            "min(100%, calc((100dvh - 168px - env(safe-area-inset-top) - env(safe-area-inset-bottom)) * " +
                            ratio +
                            "))",
                          aspectRatio: ratio,
                        }
                      : undefined
                  }
                >
                  <video
                    ref={video}
                    onResize={(e) => {
                      const v = e.currentTarget;
                      if (v.videoHeight) resize(v.videoWidth / v.videoHeight);
                    }}
                    muted
                    playsInline
                    autoPlay
                  />
                  <canvas
                    hidden={!live || !scene}
                    ref={layer}
                    aria-label="Current map, location, GPS coordinates and time"
                  />
                </div>
                {live && (
                  <>
                    <div role="status" className="camnote">
                      {err || working || note}
                      {!working &&
                        (err ||
                          note.includes("unavailable") ||
                          note.includes("retry") ||
                          note.includes("settings")) && (
                          <button
                            onClick={() => {
                              cached.current = null;
                              error("");
                              reset((n) => n + 1);
                            }}
                          >
                            Retry
                          </button>
                        )}
                    </div>
                    <div className="camfoot">
                      <button
                        aria-label="Refresh GPS and map"
                        disabled={!!working}
                        onClick={() => {
                          cached.current = null;
                          error("");
                          reset((n) => n + 1);
                        }}
                      >
                        <RefreshCw />
                      </button>
                      <button
                        aria-label="Capture photo"
                        className="shutter"
                        disabled={!scene || !!working}
                        onClick={snap}
                      />
                      <button
                        disabled={!!working}
                        onClick={() => {
                          front.current = !front.current;
                          start();
                        }}
                        aria-label="Switch camera"
                      >
                        <SwitchCamera />
                      </button>
                    </div>
                  </>
                )}
                {!preview && !live && <ScanLine size={80} />}
                {preview && (
                  <img src={preview.url} alt="Captured verification preview" />
                )}
              </div>
              {preview ? (
                <>
                  <Stamp d={preview.meta} />
                  <div className="line">
                    <button
                      disabled={!!working}
                      onClick={() => {
                        URL.revokeObjectURL(preview.url);
                        start();
                      }}
                    >
                      <RotateCcw />
                      Retake
                    </button>
                    <button
                      className="primary"
                      disabled={!!working}
                      onClick={send}
                    >
                      <Upload />
                      {working || "Continue"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Turn on location and allow camera and location access when
                    prompted. The map, address, GPS coordinates and time will
                    appear automatically.
                  </p>
                  <p>
                    Get consent first. BigDataCloud receives your coordinates
                    for the address and OpenStreetMap receives the map area. Tap
                    Continue to submit the geotagged photo.
                  </p>
                  {!live && (
                    <button
                      className="primary wide"
                      disabled={!!working}
                      onClick={start}
                    >
                      <Camera />
                      {working || "Open camera"}
                    </button>
                  )}
                </>
              )}
            </>
          ))}
      </section>
      {ok && (
        <div className="veil">
          <section className="center" role="dialog">
            <CheckCircle2 size={50} />
            <h2>Photo submitted successfully</h2>
            <p>Saved to {item.id} · Physical verification</p>
            {backButton || <button onClick={() => success(false)}>Done</button>}
          </section>
        </div>
      )}
    </main>
  );
}
function download(rows: string[][]) {
  const url = URL.createObjectURL(
    new Blob(
      [
        rows
          .map((r) =>
            r.map((s) => '"' + s.replaceAll('"', '""') + '"').join(","),
          )
          .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "Geo Tag App-assignments.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function Assign({
  d,
  refresh,
  close,
}: {
  d: any;
  refresh: () => void;
  close: () => void;
}) {
  const [input, change] = useState(""),
    [out, set] = useState<any>(),
    [msg, notice] = useState(""),
    [busy, wait] = useState(false);
  const [mode, method] = useState("candidate"),
    [id, setID] = useState(d?.id || ""),
    [staff, emp] = useState(""),
    [bulk, many] = useState(false);
  const candidate = mode === "candidate",
    mobile = mode !== "employee";
  const label = candidate
    ? "Candidate mobile number"
    : mobile
      ? "Employee mobile number"
      : "Employee ID";
  const columns = [
    "GSM ID",
    label,
    ...(candidate ? ["Employee ID (optional)"] : []),
  ];
  async function create() {
    wait(true);
    notice("");
    try {
      const rows: string[][] = bulk
        ? input
            .trim()
            .split(/\r?\n/)
            .filter((l) => l.trim())
            .map((l) =>
              l.split(/[,\t]/).map((x) => x.trim().replace(/^"|"$/g, "")),
            )
            .filter((a) => !/^gsm[ _-]?id$/i.test(a[0]))
        : [[id.trim(), input.trim(), ...(candidate ? [staff.trim()] : [])]];
      if (
        !rows.length ||
        rows.some((r) => r.length < 2 || r.length > columns.length)
      )
        throw Error("Check the columns. Expected " + columns.join(", ") + ".");
      const data = await api("assign&by=" + mode, rows),
        lookup = new Map(data.map((x: any) => [x.id, link(x.token)]));
      const result = rows.map(([ref, val, worker]) => [
        ref.toUpperCase(),
        mobile ? val.replace(/[^0-9]/g, "").slice(-10) : val,
        ...(candidate ? [worker || ""] : []),
        lookup.get(ref.toUpperCase()) || "Skipped",
      ]);
      set({ result, count: data.length });
      refresh();
    } catch (e: any) {
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="veil">
      <section
        className="modal"
        role="dialog"
        aria-label="Create employee links"
      >
        <div className="line">
          <h2>{bulk ? "Create employee links" : "Create employee link"}</h2>
          <button
            className="icon"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {!out ? (
          <>
            <fieldset disabled={busy}>
              {!d && (
                <div className="toggle">
                  {["Single link", "Bulk CSV"].map((name, i) => (
                    <button
                      key={name}
                      aria-pressed={bulk === !!i}
                      onClick={() => {
                        many(!!i);
                        change("");
                        notice("");
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
              <label className="method">
                Create link using
                <select
                  value={mode}
                  onChange={(e) => {
                    method(e.target.value);
                    change("");
                    notice("");
                  }}
                >
                  <option value="candidate">GSM ID + candidate mobile</option>
                  <option value="employee">GSM ID + employee ID</option>
                </select>
              </label>
              <p>
                {candidate
                  ? "The number must match the candidate’s Excel record. Optionally enter the existing employee ID to verify ownership."
                  : mobile
                    ? "Enter the field employee’s number. This identifies the assignment without SMS or OTP verification."
                    : "Enter the employee ID assigned to the case."}
              </p>
              {!bulk ? (
                <>
                  <label>
                    GSM ID
                    <input
                      autoFocus={!d}
                      readOnly={!!d}
                      value={id}
                      onChange={(e) => setID(e.target.value)}
                      placeholder="GSM-XXX-0001"
                    />
                  </label>
                  {d && <small>{d.name}</small>}
                  <label>
                    {label}
                    <input
                      autoFocus={!!d}
                      type={mobile ? "tel" : "text"}
                      value={input}
                      onChange={(e) => change(e.target.value)}
                      placeholder={mobile ? "10 digits or +91 number" : "EMP1"}
                    />
                  </label>
                  {candidate && (
                    <label>
                      Employee ID (optional)
                      <input
                        value={staff}
                        onChange={(e) => emp(e.target.value)}
                        placeholder="EMP1"
                      />
                    </label>
                  )}
                </>
              ) : (
                <>
                  <button
                    className="template"
                    onClick={async () => {
                      try {
                        const ids = await api("template");
                        download([
                          columns,
                          ...ids.map((id: string) => [
                            id,
                            "",
                            ...(candidate ? [""] : []),
                          ]),
                        ]);
                      } catch (e: any) {
                        notice(e.message);
                      }
                    }}
                  >
                    <Download />
                    Download IDs without active links
                  </button>
                  <label>
                    {columns.join(", ")}
                    <textarea
                      rows={4}
                      value={input}
                      onChange={(e) => change(e.target.value)}
                      placeholder="Paste columns from Excel"
                    />
                  </label>
                  <label className="file">
                    <FileSpreadsheet /> Choose CSV
                    <input
                      type="file"
                      accept=".csv,.tsv"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) change(await file.text());
                      }}
                    />
                  </label>
                  <p>
                    Unknown, mismatched, active and completed cases are skipped.
                    Use each GSM ID once.
                  </p>
                </>
              )}
              <p>Each private link expires in 7 days and accepts one photo.</p>
              <button
                className="primary wide"
                disabled={!input.trim() || (!bulk && !id.trim()) || busy}
                onClick={create}
              >
                {busy ? "Creating…" : "Create " + (bulk ? "links" : "link")}
              </button>
            </fieldset>
          </>
        ) : (
          <>
            <h3>
              {out.count} created · {out.result.length - out.count} skipped
            </h3>
            <p>
              Share each link privately. Anyone with the link can submit for
              that case.
            </p>
            {!bulk && out.count === 1 ? (
              <CopyLink value={out.result[0].at(-1)} />
            ) : (
              <button
                className="primary"
                onClick={() =>
                  download([[...columns, "Camera link"], ...out.result])
                }
              >
                <Download />
                Download results CSV
              </button>
            )}
          </>
        )}
        {msg && (
          <p role="alert" className="error">
            {msg}
          </p>
        )}
      </section>
    </div>
  );
}
function CopyLink({ value }: { value: string }) {
  const launch = useContext(OpenCapture);
  const [ok, set] = useState(false);
  return (
    <>
      <button
        className="primary wide"
        onClick={() => launch(new URL(value).hash.slice(1))}
      >
        <Camera />
        Open live camera
      </button>
      <div className="copy">
        <input readOnly value={value} onFocus={(e) => e.target.select()} />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              set(true);
            } catch {
              alert("Select the link and copy it manually.");
            }
          }}
        >
          {ok ? <Check /> : <Copy />}
          {ok ? "Copied" : "Copy"}
        </button>
      </div>
    </>
  );
}
function Avatar({ name }: { name: string }) {
  const parts = name.split(/\s+/);
  return (
    <span className={"avatar c" + (name.charCodeAt(0) % 5)}>
      {(name[0] + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase()}
    </span>
  );
}
function Status({ row }: { row: any }) {
  return (
    <span className={"badge " + row.status}>
      {row.status === "Pending" ? <Clock3 /> : <CheckCircle2 />}
      {row.status}
    </span>
  );
}
function day(x: string) {
  return x ? x.slice(0, 10).split("-").reverse().join("/") : "—";
}
function DriverInfo({ r }: { r: any }) {
  if (!r.created) return null;
  const review = JSON.parse(r.review || "[]");
  return (
    <>
      <dl className="driverFields">
        {[
          ["Creation time", day(r.created) + " " + r.created.slice(11)],
          ["Date of birth", day(r.dob)],
          ["Candidate name", r.candidate],
          ["Mobile number", r.mobile],
          ["State", r.region],
          ["Driver status", r.employment],
          ["Mobile lookup", r.lookup],
          ["GSM references", r.refs],
          ["Source row", r.source],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || "—"}</dd>
          </div>
        ))}
      </dl>
      {r.flag === 1 && (
        <p className="reviewBox">
          Check birth date. The workbook shows a year before 1900 or a date
          after record creation.
        </p>
      )}
      {review.length > 0 && (
        <div className="reviewBox">
          <b>Review · {review.length}</b>
          {review.map(
            ([mobile, name, alias, id, state, reason]: any, i: number) => (
              <p key={i}>
                <b>{id}</b> · {reason}
                <br />
                Registered name — {alias}
                <br />
                {state || "State unavailable"} · {mobile}
              </p>
            ),
          )}
        </div>
      )}
    </>
  );
}
const allDates = { from: "", to: "" };
function DateFilter({
  dates,
  change,
  label = "Created",
}: {
  label?: string;
  dates: typeof allDates;
  change: (v: typeof allDates) => void;
}) {
  const { from, to } = dates;
  return (
    <div className="dateRange" role="group" aria-label={label}>
      <strong>
        <CalendarDays size={16} />
        {label}
      </strong>
      <label>
        From
        <input
          type="date"
          value={from}
          max={to || "9999-12-31"}
          onChange={(e) => {
            const v = e.target.value;
            change({ from: v, to: to && v > to ? v : to });
          }}
        />
      </label>
      <label>
        To
        <input
          type="date"
          value={to}
          min={from}
          max="9999-12-31"
          onChange={(e) => {
            const v = e.target.value;
            change({ from: v && v < from ? v : from, to: v });
          }}
        />
      </label>
      {(from || to) && (
        <button type="button" onClick={() => change(allDates)}>
          <X size={15} />
          Clear dates
        </button>
      )}
    </div>
  );
}
function Register({ view }: { view: (id: string) => void }) {
  const [dates, setDates] = useState(allDates);
  const [query, search] = useState(""),
    [group, filter] = useState(""),
    [page, go] = useState(0),
    [data, set] = useState<any>(),
    [row, open] = useState<any>(),
    [error, warn] = useState("");
  useEffect(() => {
    let ok = true;
    const t = setTimeout(
      () =>
        api(
          "register&" +
            new URLSearchParams({
              ...dates,
              s: query,
              group,
              page: String(page),
            }),
        )
          .then((x) => {
            if (ok) {
              set(x);
              warn("");
            }
          })
          .catch((e) => {
            if (ok) warn(e.message);
          }),
      180,
    );
    return () => {
      ok = false;
      clearTimeout(t);
    };
  }, [query, group, page, dates]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") open(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const pages = Math.max(1, Math.ceil((data?.count || 0) / 20));
  return (
    <section className="panel register">
      <div className="tools">
        <h2>
          Drivers <em>{data ? fmt(data.count) : "…"}</em>
        </h2>
        <div className="filters">
          <div className="search">
            <Search />
            <input
              aria-label="Search workbook"
              placeholder="Name, mobile or GSM ID"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                go(0);
              }}
            />
          </div>
          <label className="select">
            <select
              value={group}
              aria-label="Filter driver register"
              onChange={(e) => {
                filter(e.target.value);
                go(0);
              }}
            >
              <option value="">All drivers</option>
              <option value="missing">Missing GSM ID</option>
              <option value="review">Needs review</option>
              <option value="multi">Multiple records</option>
              <option value="diff">Name differs</option>
              <option value="dob">Check birth date</option>
            </select>
            <ChevronDown />
          </label>
        </div>
      </div>
      <DateFilter
        dates={dates}
        change={(v) => {
          setDates(v);
          go(0);
        }}
      />
      {error && <p className="error">{error}</p>}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Candidate / GSM ID",
                "Mobile number",
                "Creation time",
                "Date of birth",
                "Driver status",
                "Mobile lookup",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((x: any) => (
              <tr key={x.source} onClick={() => open(x)}>
                <td>
                  <button className="plain">{x.candidate}</button>
                  <small>{x.refs || "No GSM ID"}</small>
                </td>
                <td>{x.mobile}</td>
                <td>
                  {day(x.created)}
                  <small>{x.created.slice(11)}</small>
                </td>
                <td>
                  {day(x.dob)}
                  {x.flag === 1 && <small className="flag">Check date</small>}
                </td>
                <td>{x.employment}</td>
                <td>{x.lookup}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data?.rows.length && (
        <p className="empty">
          {data ? "No matching drivers" : "Loading drivers…"}
        </p>
      )}
      <footer>
        {fmt(data?.count || 0)} drivers
        <div>
          <button
            className="icon"
            disabled={!page}
            aria-label="Previous page"
            onClick={() => go(page - 1)}
          >
            <ChevronLeft />
          </button>
          {page + 1} / {pages}
          <button
            className="icon"
            aria-label="Next page"
            disabled={page + 1 >= pages}
            onClick={() => go(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </footer>
      {row && (
        <div className="veil right" onClick={() => open(null)}>
          <section
            className="drawer"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="line">
              <h2>Driver details</h2>
              <button
                className="icon"
                onClick={() => open(null)}
                aria-label="Close"
              >
                <X />
              </button>
            </div>
            <DriverInfo r={row} />
            <h3>Physical verification</h3>
            {row.refs ? (
              row.refs.split(" / ").map((id: string) => (
                <button
                  className="wide driverCase"
                  key={id}
                  onClick={() => {
                    open(null);
                    view(id);
                  }}
                >
                  <Camera />
                  {id}
                </button>
              ))
            ) : (
              <p>
                Missing GSM ID. A confirmed GSM ID is required for photo
                uploads.
              </p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
const employees = ["EMP1", "EMP2", "EMP3", "EMP4", "EMP5", "EMP6"];
function Access({ err }: { err: string }) {
  const employee =
    typeof window !== "undefined" &&
    new URLSearchParams(location.search).has("employee");
  const [id, pick] = useState("EMP1"),
    [password, enter] = useState(""),
    [msg, notice] = useState(""),
    [busy, wait] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    wait(true);
    try {
      await api("login", { id: employee ? id : "ADMIN", password });
      location.reload();
    } catch (e: any) {
      notice(e.message);
      wait(false);
    }
  }
  return (
    <main className="capture">
      <Brand />
      <section className="center access">
        <LockKeyhole size={34} />
        <h2>{employee ? "Employee sign in" : "Admin sign in"}</h2>
        {err ? (
          <form onSubmit={submit}>
            {employee && (
              <label>
                Employee ID
                <select value={id} onChange={(e) => pick(e.target.value)}>
                  {employees.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Password
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            <p role="status">{msg || err}</p>
            <button className="primary wide" disabled={!password || busy}>
              Sign in
            </button>
            <a href={employee ? "/" : "/?employee"}>
              {employee ? "Admin sign in" : "Employee sign in"}
            </a>
          </form>
        ) : (
          <p>Opening workspace…</p>
        )}
      </section>
    </main>
  );
}
function Team({
  staff,
  select,
  refresh,
}: {
  staff: any[];
  select: (s: string) => void;
  refresh: () => void;
}) {
  const [invite, set] = useState<any>(),
    [msg, notice] = useState(""),
    [busy, wait] = useState(false);
  async function manage(id: string, action: string) {
    if (
      action !== "enable" &&
      !confirm(
        action === "invite"
          ? "Generate a private password for " +
              id +
              "? Any previous code will expire."
          : action === "reset"
            ? "Remove the login for " + id + "? Assignments stay with this ID."
            : "Pause access for " + id + "?",
      )
    )
      return;
    wait(true);
    notice("");
    set(null);
    try {
      const x = await api("manage", { id, action });
      if (x.code) set({ ...x, id });
      else notice(id + " updated.");
      refresh();
    } catch (e: any) {
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel roster">
      <div className="tools">
        <h2>
          Employees <em>{staff.length}</em>
        </h2>
        <button onClick={refresh}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      <p>
        Choose an employee ID to see their candidates. Share each password
        privately with its assigned employee.
      </p>
      {msg && <p role="status">{msg}</p>}
      {invite && (
        <div className="invitation">
          <strong>{invite.id} · Employee password</strong>
          <p>Save this password now. It will only be displayed once.</p>
          <code>{invite.code}</code>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  "Geo Tag App · " +
                    invite.id +
                    "\n" +
                    location.origin +
                    "/?employee\nPassword: " +
                    invite.code,
                );
                notice("Login link and password copied.");
              } catch {
                notice(
                  "Copy the password manually and share the employee sign-in link.",
                );
              }
            }}
          >
            Copy link and password
          </button>{" "}
          <button onClick={() => set(null)}>Close</button>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Employee",
                "Assigned",
                "Completed",
                "Pending",
                "Progress",
                "Last upload",
                "Access",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {staff.map((x) => (
              <tr key={x.employee}>
                <td>
                  <button className="plain" onClick={() => select(x.employee)}>
                    <b>{x.employee}</b>
                  </button>
                  <small>
                    {x.email ||
                      (x.until > Date.now() ? "Code issued" : "Not activated")}
                  </small>
                </td>
                <td>{fmt(x.total)}</td>
                <td>{fmt(x.done)}</td>
                <td>{fmt(x.total - x.done)}</td>
                <td>
                  <progress value={x.done} max={x.total || 1} />
                  <small>{((100 * x.done) / (x.total || 1)).toFixed(2)}%</small>
                </td>
                <td>{x.last ? when(x.last) : "—"}</td>
                <td>
                  <div className="actions">
                    {x.email ? (
                      <>
                        <button
                          disabled={busy}
                          onClick={() =>
                            manage(x.employee, x.enabled ? "disable" : "enable")
                          }
                        >
                          {x.enabled ? "Pause" : "Resume"}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => manage(x.employee, "reset")}
                        >
                          Reset
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => manage(x.employee, "invite")}
                        >
                          {x.until > Date.now()
                            ? "New code"
                            : "Create password"}
                        </button>
                        {x.until > Date.now() && (
                          <button
                            disabled={busy}
                            onClick={() => manage(x.employee, "disable")}
                          >
                            Cancel
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Contact({
  d,
  refresh,
  owner,
}: {
  d: any;
  refresh: () => void;
  owner: string;
}) {
  const [busy, wait] = useState(false),
    [msg, notice] = useState(""),
    [draft, set] = useState<any>();
  const last = d.history?.[0];
  const pending =
    draft?.msg ||
    (last?.state === "Draft prepared" && last.actor === (owner || "Admin")
      ? last.id
      : null);
  async function send() {
    if (
      !confirm(
        (last
          ? "A previous request exists. Check WhatsApp first to avoid sending twice. "
          : "") +
          "Confirm the candidate agreed to receive a verification link on +91 " +
          d.phone +
          ". Open WhatsApp?",
      )
    )
      return;
    wait(true);
    notice("");
    const win = window.open("about:blank", "_blank");
    if (win) win.opener = null;
    try {
      const x = await api("send", { id: d.id, again: !!last, consent: true });
      set(x);
      refresh();
      if (win && !win.closed) {
        win.location.replace(x.href);
        notice("Draft ready. Tap Send in WhatsApp, then confirm here.");
      } else notice("Pop-up blocked. Use Open WhatsApp below.");
    } catch (e: any) {
      win?.close();
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  async function report(sent: boolean) {
    wait(true);
    try {
      await api("report", { msg: pending, sent });
      set(null);
      notice(
        sent
          ? "Saved as sent by you. Delivery is unverified."
          : "Saved as not sent.",
      );
      refresh();
    } catch (e: any) {
      notice(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="contact">
      <strong>WhatsApp · +91 {d.phone}</strong>
      {!d.photo && !pending && (
        <button className="wide whats" disabled={busy} onClick={send}>
          {last ? "Send Geo Tag Link again" : "Send Geo Tag Link"}
        </button>
      )}
      {msg && <p role="status">{msg}</p>}
      {pending && (
        <>
          {draft && (
            <a
              className="button"
              href={draft.href}
              target="_blank"
              rel="noreferrer"
            >
              Open WhatsApp
            </a>
          )}
          <p>Did you send this link in WhatsApp?</p>
          <div className="actions">
            <button disabled={busy} onClick={() => report(true)}>
              Yes, sent
            </button>
            <button disabled={busy} onClick={() => report(false)}>
              Not sent
            </button>
          </div>
        </>
      )}
      {d.history?.map((m: any) => (
        <small key={m.id}>
          {m.state} · {m.actor} · {when(m.updated)}
        </small>
      ))}
    </div>
  );
}
function Admin() {
  const [owner, role] = useState(""),
    [kind, dateKind] = useState("created");
  async function move(id: string, employee: string) {
    if (
      !confirm(
        "Move " +
          id +
          " to " +
          employee +
          "? This will invalidate the current camera link and change the assignment totals.",
      )
    )
      return;
    try {
      await api("move", { id, employee });
      refresh();
    } catch (e: any) {
      error(e.message);
      alert(e.message);
    }
  }
  const [camera, launch] = useState("");
  const scroll = useRef(0);
  function enterCamera(token: string) {
    scroll.current = window.scrollY;
    show(null);
    open(null);
    toggle(false);
    launch(token);
    window.scrollTo(0, 0);
  }
  function leaveCamera() {
    launch("");
    refresh();
    requestAnimationFrame(() => window.scrollTo(0, scroll.current));
  }
  const [dates, setDates] = useState(allDates);
  const [register, showRegister] = useState(false);
  const [user, login] = useState(""),
    [data, set] = useState<any>(),
    [err, error] = useState(""),
    [search, find] = useState(""),
    [status, filter] = useState(""),
    [state, region] = useState(""),
    [page, go] = useState(0),
    [detail, open] = useState<any>(),
    [modal, show] = useState<any>(),
    [menu, toggle] = useState(false),
    [team, tab] = useState(false),
    [staff, fill] = useState<any[]>([]),
    [person, choose] = useState(""),
    [tick, update] = useState(0),
    [loading, wait] = useState(false);
  const refresh = () => update((v) => v + 1);
  useEffect(() => {
    api("start", {})
      .then((x) => {
        role(x.owner || "");
        login(x.email);
      })
      .catch((e) => error(e.message));
  }, []);
  useEffect(() => {
    if (!user) return;
    let valid = true;
    const task = setTimeout(async () => {
      try {
        wait(true);
        const result = await api(
          "list&" +
            new URLSearchParams({
              ...dates,
              kind,
              s: search,
              status,
              state,
              page: String(page),
              employee: person,
            }),
        );
        if (valid) {
          set(result);
          error("");
        }
        if (team) {
          const list = await api("team");
          if (valid) fill(list);
        }
        if (detail) {
          const d = await api("detail&id=" + encodeURIComponent(detail.id));
          if (valid) open((prev: any) => (prev?.id === d.id ? d : prev));
        }
      } catch (e: any) {
        if (valid) {
          if (owner) open(null);
          error(e.message);
        }
      } finally {
        if (valid) wait(false);
      }
    }, 180);
    return () => {
      valid = false;
      clearTimeout(task);
    };
  }, [user, search, status, state, page, tick, team, person, dates, kind]);
  useEffect(() => {
    if (!data) return;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const change = await api("changes");
        if (
          change.done !== data.stats.liveDone ||
          change.assigned !== data.stats.assigned ||
          err
        )
          refresh();
      } catch {
        error("Live updates paused. Reconnecting…");
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [data, err]);
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (modal) show(null);
        else open(null);
        toggle(false);
      }
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [modal]);
  async function view(id: string) {
    try {
      open(await api("detail&id=" + encodeURIComponent(id)));
    } catch (e: any) {
      error(e.message);
    }
  }
  function reset() {
    dateKind("created");
    setDates(allDates);
    choose("");
    find("");
    region("");
    filter("");
    go(0);
  }
  function navigate(t: boolean) {
    showRegister(false);
    reset();
    tab(t);
    toggle(false);
  }
  const stats = data?.stats || { total: 0, done: 0 },
    pages = Math.max(1, Math.ceil((data?.count || 0) / 12));
  if (!user) return <Access err={err} />;
  const metrics = [
    [owner ? "Assigned candidates" : "GSM records", stats.total, Users, "blue"],
    ["Photos completed", stats.done, Camera, "green"],
    ["Photos pending", stats.total - stats.done, Clock3, "amber"],
    ["Successful uploads", stats.done, CloudCheck, "purple"],
  ] as const;
  return (
    <OpenCapture.Provider value={enterCamera}>
      <div hidden={!!camera}>
        <div className="shell">
          {menu && <div className="shade" onClick={() => toggle(false)} />}
          <aside className={menu ? "shown" : ""}>
            <Brand />
            <div className="smallcap">Workspace</div>
            <button
              className={!team && !register ? "selected" : ""}
              onClick={() => navigate(false)}
            >
              <LayoutDashboard />
              Dashboard
            </button>
            {!owner && (
              <>
                <button
                  className={register ? "selected" : ""}
                  onClick={() => {
                    navigate(false);
                    showRegister(true);
                  }}
                >
                  <FileSpreadsheet />
                  Driver register
                </button>
                <button
                  className={team ? "selected" : ""}
                  onClick={() => navigate(true)}
                >
                  <Users />
                  Employees
                </button>
                <button
                  onClick={() => {
                    show({});
                    toggle(false);
                  }}
                >
                  <Link2 />
                  Employee links
                </button>
              </>
            )}
            <div className="account">
              <div className="avatar">{owner || "AD"}</div>
              <div>
                <b>{owner || "Administrator"}</b>
                <small>Geo Tag App</small>
              </div>
              <a
                title="Sign out"
                href="/"
                onClick={async (e) => {
                  e.preventDefault();
                  await api("logout", {});
                  location.replace("/");
                }}
              >
                <LogOut />
              </a>
            </div>
          </aside>
          <div className="body">
            <header>
              <button className="icon mobile" onClick={() => toggle(true)}>
                <Menu />
              </button>
              <span className="crumb">
                <MapPin />
                Geo Tag <ChevronRight />
                {register
                  ? "Driver register"
                  : team
                    ? "Employees"
                    : "Dashboard"}
              </span>
              <div className="date">
                <CalendarDays />
                {today()}
              </div>
              <div className="online">
                <i />
                {err ? "Paused" : "Live"}
              </div>
            </header>
            <main className="content">
              <div className="line intro">
                <div>
                  <h1>
                    {register
                      ? "Driver register"
                      : team
                        ? "Employee management"
                        : owner
                          ? owner + " dashboard"
                          : "Geo Tag Dashboard"}
                  </h1>
                  <p>
                    {register
                      ? "Review imported driver records and GSM references."
                      : team
                        ? "Review assignment progress and manage sign-in access."
                        : owner
                          ? "Your assigned candidates and verification photos."
                          : "6 employees · Monitor candidate photos and physical verification progress."}
                  </p>
                </div>
                {!owner && (
                  <button className="primary" onClick={() => show({})}>
                    <Plus />
                    Create links
                  </button>
                )}
              </div>
              {err && (
                <div className="error">
                  {err} <button onClick={refresh}>Retry</button>
                </div>
              )}
              {!register && (
                <div className="cards">
                  {metrics.map(([title, n, Icon, color]) => (
                    <div key={title} className="metric">
                      <div className={"tile " + color}>
                        <Icon />
                      </div>
                      <div>
                        <span>{title}</span>
                        <strong>{data ? fmt(n) : "—"}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {register ? (
                <Register view={view} />
              ) : team ? (
                <Team
                  staff={staff}
                  select={(employee) => {
                    navigate(false);
                    choose(employee);
                  }}
                  refresh={refresh}
                />
              ) : (
                <section className="panel">
                  <div className="tools">
                    <h2>
                      Candidate records <em>{data ? fmt(data.count) : "…"}</em>
                    </h2>
                    <div className="filters">
                      <div className="search">
                        <Search />
                        <input
                          aria-label="Search candidates"
                          value={search}
                          onChange={(e) => {
                            find(e.target.value);
                            go(0);
                          }}
                          placeholder="GSM ID, mobile or name"
                        />
                        {search && (
                          <button
                            className="icon"
                            onClick={() => {
                              find("");
                              go(0);
                            }}
                          >
                            <X />
                          </button>
                        )}
                      </div>
                      <label className="select">
                        <SlidersHorizontal />
                        <select
                          aria-label="Filter by status"
                          value={status}
                          onChange={(e) => {
                            filter(e.target.value);
                            go(0);
                          }}
                        >
                          <option value="">All statuses</option>
                          <option>Completed</option>
                          <option>Pending</option>
                        </select>
                        <ChevronDown />
                      </label>
                      <label className="select">
                        <select
                          aria-label="Filter by state"
                          value={state}
                          onChange={(e) => {
                            region(e.target.value);
                            go(0);
                          }}
                        >
                          <option value="">All states</option>
                          {data?.states.map((s: string) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                        <ChevronDown />
                      </label>
                    </div>
                  </div>
                  <div className="ownership">
                    {!owner && (
                      <label className="select">
                        <select
                          aria-label="Employee ID"
                          value={person}
                          onChange={(e) => {
                            choose(e.target.value);
                            go(0);
                          }}
                        >
                          <option value="">All employees</option>
                          {employees.map((id) => (
                            <option key={id}>{id}</option>
                          ))}
                        </select>
                        <ChevronDown />
                      </label>
                    )}
                    <label className="select">
                      <select
                        aria-label="Date type"
                        value={kind}
                        onChange={(e) => {
                          dateKind(e.target.value);
                          go(0);
                        }}
                      >
                        <option value="created">Creation date</option>
                        <option value="assigned">Assignment date</option>
                        <option value="submitted">Submission date</option>
                      </select>
                      <ChevronDown />
                    </label>
                    <button onClick={reset}>Reset filters</button>
                  </div>
                  <DateFilter
                    label={
                      kind === "submitted"
                        ? "Submitted (IST)"
                        : kind === "assigned"
                          ? "Assigned (IST)"
                          : "Created"
                    }
                    dates={dates}
                    change={(v) => {
                      setDates(v);
                      go(0);
                    }}
                  />

                  <div className="scroll">
                    <table className="records">
                      <thead>
                        <tr>
                          {[
                            "Candidate",
                            "GSM ID",
                            "State",
                            "Employee ID",
                            "Captured location",
                            "Photo status",
                            "",
                          ].map((s) => (
                            <th key={s}>{s}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data?.rows.map((r: any) => (
                          <tr key={r.id} onClick={() => view(r.id)}>
                            <td>
                              <button className="plain">
                                <Avatar name={r.name} />
                                <b>{r.name}</b>
                              </button>
                            </td>
                            <td className="gsm">
                              {r.id}
                              <small className="recordDates">
                                Created {day(r.created)}
                                {!owner && (
                                  <>
                                    <br />
                                    DOB {day(r.dob)}
                                    {r.flag === 1 ? " · Check" : ""}
                                  </>
                                )}
                              </small>
                            </td>
                            <td>{r.state}</td>
                            <td>
                              {r.employee || (
                                <span className="sub">
                                  {r.assigned ? "No employee ID" : "Unassigned"}
                                </span>
                              )}
                            </td>
                            <td className="place" title={r.address}>
                              {r.address || "—"}
                            </td>
                            <td>
                              <Status row={r} />
                              {r.delivery && <small>{r.delivery}</small>}
                            </td>
                            <td>
                              <ChevronRight />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!data?.rows.length && (
                    <div className="center empty">
                      {loading || !data ? (
                        "Loading records…"
                      ) : (
                        <>
                          <Search />
                          <h3>No matching candidates</h3>
                          <button onClick={reset}>Clear filters</button>
                        </>
                      )}
                    </div>
                  )}
                  <footer>
                    <span>
                      {data?.count
                        ? fmt(page * 12 + 1) +
                          "–" +
                          fmt(Math.min((page + 1) * 12, data.count))
                        : "0"}{" "}
                      of {fmt(data?.count || 0)} GSM records
                    </span>
                    <div>
                      <button
                        className="icon"
                        disabled={!page}
                        onClick={() => go(page - 1)}
                        aria-label="Previous page"
                      >
                        <ChevronLeft />
                      </button>{" "}
                      {page} / {pages}{" "}
                      <button
                        className="icon"
                        disabled={page + 1 >= pages}
                        onClick={() => go(page + 1)}
                        aria-label="Next page"
                      >
                        <ChevronRight />
                      </button>
                    </div>
                  </footer>
                </section>
              )}
              <p className="note">
                Geo Tag App · Photo totals count distinct GSM IDs. Times are
                shown in IST.
              </p>
            </main>
          </div>
          {detail && (
            <div className="veil right" onClick={() => open(null)}>
              <section
                role="dialog"
                aria-label="Candidate details"
                className="drawer"
                onClick={(e) => e.stopPropagation()}
              >
                <button className="dashboardBack" onClick={() => open(null)}>
                  <ChevronLeft />
                  Back to {register ? "driver register" : "dashboard"}
                </button>
                <h2>Candidate details</h2>
                <div className="profile">
                  <Avatar name={detail.name} />
                  <div>
                    <h3>{detail.name}</h3>
                    <span className="gsm">{detail.id}</span>
                  </div>
                </div>
                <dl>
                  {[
                    ["Phone number", detail.phone],
                    ["State", detail.state],
                    ...(JSON.parse(detail.dates).length
                      ? [
                          [
                            "Previous record dates",
                            JSON.parse(detail.dates).map(day).join(", "),
                          ],
                        ]
                      : []),
                    [
                      "Employee ID",
                      detail.employee ||
                        (detail.expires ? "No employee ID" : "Unassigned"),
                    ],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <p>
                  Assigned {detail.assignedAt ? when(detail.assignedAt) : "—"}
                  {detail.created ? " · Created " + day(detail.created) : ""}
                </p>
                {!owner && (
                  <>
                    <DriverInfo r={detail} />
                    {!detail.photo && (
                      <label className="select">
                        Reassign
                        <select
                          value={detail.employee || ""}
                          onChange={(e) => move(detail.id, e.target.value)}
                        >
                          {employees.map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                        <ChevronDown />
                      </label>
                    )}
                  </>
                )}
                <Contact
                  key={detail.id}
                  d={detail}
                  refresh={refresh}
                  owner={owner}
                />
                <div className="line verify">
                  <h3>Physical verification</h3>
                  <Status row={detail} />
                </div>
                {detail.photo ? (
                  <>
                    <a
                      href={"/api?a=image&id=" + encodeURIComponent(detail.id)}
                      target="_blank"
                      rel="noreferrer"
                      title="Open full-size geotagged photo"
                    >
                      <img
                        className="photo"
                        alt="Physical verification photo"
                        src={"/api?a=image&id=" + encodeURIComponent(detail.id)}
                      />
                    </a>
                    <Stamp d={detail} />
                    <p>Uploaded {when(detail.uploaded)}</p>
                    <div className="photoActions">
                      <a
                        className="button"
                        download={detail.id + "-GPS.jpg"}
                        href={
                          "/api?a=image&id=" + encodeURIComponent(detail.id)
                        }
                      >
                        <Download />
                        Download photo
                      </a>
                      <a
                        className="button"
                        href={
                          "https://www.google.com/maps/search/?api=1&query=" +
                          detail.lat +
                          "," +
                          detail.lng
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MapPin />
                        View on map
                      </a>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="blank">
                      <Camera />
                      <b>Awaiting photo</b>
                      <span>The confirmed capture will appear here.</span>
                    </div>
                    {!owner &&
                      (detail.token && detail.expires > Date.now() ? (
                        <>
                          <p>
                            Private camera link · Expires {when(detail.expires)}
                          </p>
                          <CopyLink value={link(detail.token)} />
                          <button
                            className="danger"
                            onClick={async () => {
                              if (
                                confirm(
                                  "Disable this link? The employee assignment will stay the same.",
                                )
                              ) {
                                try {
                                  await api(
                                    "revoke&id=" +
                                      encodeURIComponent(detail.id),
                                    {},
                                  );
                                  refresh();
                                } catch (e: any) {
                                  alert(e.message);
                                }
                              }
                            }}
                          >
                            Revoke link
                          </button>
                        </>
                      ) : (
                        <button
                          className="primary wide"
                          onClick={() => show({ d: detail })}
                        >
                          <Link2 />
                          {detail.token
                            ? "Replace expired link"
                            : "Create employee link"}
                        </button>
                      ))}
                  </>
                )}
              </section>
            </div>
          )}
          {modal && (
            <Assign d={modal.d} refresh={refresh} close={() => show(null)} />
          )}
        </div>
      </div>
      {camera && <Capture token={camera} onBack={leaveCamera} />}
    </OpenCapture.Provider>
  );
}
export default function Home() {
  const [mode, set] = useState<string | null>(null);
  useEffect(() => {
    const change = () =>
      set(
        new URLSearchParams(location.search).has("capture")
          ? location.hash.slice(1)
          : "admin",
      );
    change();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (mode === null)
    return (
      <main className="capture">
        <Brand />
      </main>
    );
  return mode === "admin" ? <Admin /> : <Capture key={mode} token={mode} />;
}
