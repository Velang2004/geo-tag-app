export type Fix = { lat: number; lng: number; accuracy: number; at: number };
export type Scene = {
  anchor: Fix;
  fix: Fix;
  title: string;
  address: string;
  map: HTMLCanvasElement | null;
};
export function distance(a: Fix, b: Fix) {
  const r = Math.PI / 180;
  return (
    6371000 *
    2 *
    Math.asin(
      Math.min(
        1,
        Math.hypot(
          Math.sin(((a.lat - b.lat) * r) / 2),
          Math.sqrt(Math.cos(a.lat * r) * Math.cos(b.lat * r)) *
            Math.sin(((a.lng - b.lng) * r) / 2),
        ),
      ),
    )
  );
}
export function clock(t: number) {
  const iso = new Date(t + 19800000).toISOString(),
    hr = Number(iso.slice(11, 13));
  return (
    iso.slice(0, 10).split("-").reverse().join("/") +
    " " +
    String(hr % 12 || 12).padStart(2, "0") +
    iso.slice(13, 16) +
    (hr >= 12 ? " PM" : " AM") +
    " GMT +05:30"
  );
}
const join = (parts: unknown[]) =>
  Array.from(
    new Set(parts.filter((v) => typeof v === "string" && v.trim())),
  ).join(", ");
export async function addressFor(f: Fix) {
  const res = await fetch(
    "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" +
      f.lat +
      "&longitude=" +
      f.lng +
      "&localityLanguage=en",
    {
      signal: AbortSignal.timeout(10000),
      referrerPolicy: "no-referrer",
      cache: "no-store",
    },
  );
  if (!res.ok) throw Error("Address service unavailable.");
  const a: any = await res.json();
  if (
    (typeof a.latitude === "number" && Math.abs(a.latitude - f.lat) > 0.001) ||
    (typeof a.longitude === "number" &&
      Math.abs(a.longitude - f.lng) > 0.001) ||
    /ip/i.test(String(a.lookupSource || ""))
  )
    throw Error("Location response does not match the GPS reading.");
  const district = a.localityInfo?.administrative?.find((x: any) =>
    /district/i.test(x.description || ""),
  )?.name;
  const title = join([
    a.city || a.locality,
    a.principalSubdivision,
    a.countryName,
  ]);
  const address = join([
    a.streetName,
    a.neighbourhood,
    a.locality,
    a.city,
    district,
    a.principalSubdivision,
    String(a.postcode || ""),
    a.countryName,
  ]);
  if (
    !address ||
    !title ||
    a.lookupSource === "ip" ||
    (!a.city && !a.locality && !a.principalSubdivision)
  )
    throw Error("No address resolved.");
  return { title, address };
}
export function world(f: Fix) {
  const scale = 256 * 2 ** 16,
    phi = (Math.max(-85.0511, Math.min(85.0511, f.lat)) * Math.PI) / 180;
  return [
    ((f.lng + 180) / 360) * scale,
    ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * scale,
  ];
}
export async function mapFor(f: Fix) {
  if (Math.abs(f.lat) > 85.05) throw Error("Outside map coverage");
  const [x, y] = world(f),
    map = document.createElement("canvas"),
    size = 192;
  map.width = map.height = size;
  const ctx = map.getContext("2d")!,
    left = Math.round(x - size / 2),
    top = Math.round(y - size / 2);
  const tasks: Promise<void>[] = [];
  for (
    let i = Math.floor(left / 256);
    i <= Math.floor((left + size - 1) / 256);
    i++
  ) {
    for (
      let j = Math.floor(top / 256);
      j <= Math.floor((top + size - 1) / 256);
      j++
    ) {
      tasks.push(
        (async () => {
          const response = await fetch(
            "https://tile.openstreetmap.org/16/" +
              ((i + 65536) % 65536) +
              "/" +
              j +
              ".png",
            { referrerPolicy: "origin", signal: AbortSignal.timeout(9000) },
          );
          if (!response.ok) throw Error("Map unavailable");
          const tile = await createImageBitmap(await response.blob());
          ctx.drawImage(tile, i * 256 - left, j * 256 - top);
          tile.close();
        })(),
      );
    }
  }
  await Promise.all(tasks);
  return map;
}
export function paint(c: HTMLCanvasElement, scene: Scene, time: number) {
  const w = c.width,
    h = c.height,
    ctx = c.getContext("2d")!,
    { fix, map } = scene;
  const wide = w > h * 1.45;
  const pad = w * (wide ? 0.058 : 0.033),
    fs = w / (wide ? 64 : w > h ? 52 : 35),
    gap = fs * 0.68,
    side = Math.min(w * 0.245, fs * 7.5);
  const tx = pad + side + gap,
    max = w - tx - pad;
  ctx.save();
  function font(n: number, bold = false) {
    ctx.font = (bold ? "bold " : "") + n + "px Arial, sans-serif";
  }
  font(fs);
  let lines: string[] = [],
    line = "";
  for (const word of scene.address.split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const row = fs * 1.36,
    total = row * (lines.length + 3) + fs * 0.32,
    band = Math.max(total, side) + fs * 1.55;
  ctx.fillStyle = "rgba(0,0,0,.76)";
  ctx.fillRect(0, h - band, w, band);
  const cy = h - band / 2,
    top = cy - side / 2;
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(pad, top, side, side, side * 0.065);
  else ctx.rect(pad, top, side, side);
  ctx.clip();
  if (map) {
    ctx.drawImage(map, pad, top, side, side);
    const [x, y] = world(fix),
      [mx, my] = world(scene.anchor);
    ctx.save();
    ctx.translate(
      pad + side * (0.5 + (x - mx) / 192),
      cy + side * ((y - my) / 192),
    );
    ctx.scale(side / 100, side / 100);
    ctx.fillStyle = "#ed3439";
    ctx.strokeStyle = "#a91a24";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-3, -9, -11, -14, -11, -22);
    ctx.arc(0, -22, 11, Math.PI, 2 * Math.PI);
    ctx.bezierCurveTo(11, -14, 3, -9, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, -22, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,.94)";
    ctx.fillRect(pad, top + side * 0.85, side, side * 0.15);
    ctx.fillStyle = "#162534";
    ctx.textAlign = "center";
    font(side * 0.105);
    ctx.fillText(
      "© OpenStreetMap",
      pad + side / 2,
      top + side * 0.962,
      side * 0.96,
    );
  } else {
    ctx.fillStyle = "#213142";
    ctx.fillRect(pad, top, side, side);
    ctx.fillStyle = "white";
    ctx.textAlign = "center";
    font(fs * 0.9);
    ctx.fillText("Map offline", pad + side / 2, cy + fs * 0.25, side * 0.9);
  }
  ctx.restore();
  ctx.shadowColor = "rgba(0,0,0,.65)";
  ctx.shadowBlur = fs * 0.1;
  ctx.fillStyle = "white";
  ctx.textAlign = "left";
  let y = cy - total / 2 + fs * 1.17;
  font(fs * 1.3, true);
  ctx.fillText(scene.title, tx, y, max);
  font(fs);
  for (const text of [
    ...lines,
    "Lat " + fix.lat.toFixed(6) + "°   Long " + fix.lng.toFixed(6) + "°",
    clock(time),
  ]) {
    y += row;
    ctx.fillText(text, tx, y, max);
  }
  ctx.restore();
}
