// Only used for a new camera JPEG encoded by canvas. Insert a little-endian
// TIFF in APP1, immediately after any JFIF APP0 segment. Keep pixels untouched.
type Entry = [number, number, Uint8Array];
const ascii = (s: string) => new TextEncoder().encode(s + "\0");
function longs(...a: number[]) {
  const b = new Uint8Array(4 * a.length),
    v = new DataView(b.buffer);
  a.forEach((x, i) => v.setUint32(4 * i, x, true));
  return b;
}
function dms(n: number) {
  const u = Math.round(Math.abs(n) * 3600 * 1000000);
  return longs(
    Math.floor(u / 3600000000),
    1,
    Math.floor(u / 60000000) % 60,
    1,
    u % 60000000,
    1000000,
  );
}
function exif(time: number, lat: number, lng: number, accuracy: number) {
  const utc = new Date(time),
    local = new Date(time + 19800000).toISOString();
  const date = local.slice(0, 19).replaceAll("-", ":").replace("T", " ");
  const offset = ascii("+05:30");
  const photo: Entry[] = [
    [0x9000, 7, new Uint8Array([48, 50, 51, 50])],
    [0x9003, 2, ascii(date)],
    [0x9004, 2, ascii(date)],
    [0x9010, 2, offset],
    [0x9011, 2, offset],
    [0x9012, 2, offset],
    [0x9291, 2, ascii(local.slice(20, 23))],
  ];
  const gps: Entry[] = [
    [0, 1, new Uint8Array([2, 3, 0, 0])],
    [1, 2, ascii(lat < 0 ? "S" : "N")],
    [2, 5, dms(lat)],
    [3, 2, ascii(lng < 0 ? "W" : "E")],
    [4, 5, dms(lng)],
    [
      7,
      5,
      longs(
        utc.getUTCHours(),
        1,
        utc.getUTCMinutes(),
        1,
        utc.getUTCSeconds() * 1000 + utc.getUTCMilliseconds(),
        1000,
      ),
    ],
    [18, 2, ascii("WGS-84")],
    [29, 2, ascii(utc.toISOString().slice(0, 10).replaceAll("-", ":"))],
    [31, 5, longs(Math.round(Math.min(accuracy, 40000000) * 100), 100)],
  ];
  const table = (count: number) => 6 + 12 * count;
  const photoAt = 8 + table(4),
    gpsAt = photoAt + table(photo.length);
  const root: Entry[] = [
    [0x131, 2, ascii("Geo Tag App")],
    [0x132, 2, ascii(date)],
    [0x8769, 4, longs(photoAt)],
    [0x8825, 4, longs(gpsAt)],
  ];
  const buf = new Uint8Array(1024),
    view = new DataView(buf.buffer, 10);
  buf.set([255, 225, 0, 0, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0]);
  let cursor = gpsAt + table(gps.length);
  function write(at: number, entries: Entry[]) {
    view.setUint16(at, entries.length, true);
    at += 2;
    for (const [tag, type, bytes] of entries) {
      view.setUint16(at, tag, true);
      view.setUint16(at + 2, type, true);
      view.setUint32(
        at + 4,
        bytes.length / (type === 5 ? 8 : type === 4 ? 4 : 1),
        true,
      );
      if (bytes.length <= 4) buf.set(bytes, 10 + at + 8);
      else {
        view.setUint32(at + 8, cursor, true);
        buf.set(bytes, cursor + 10);
        cursor += bytes.length + (bytes.length % 2);
      }
      at += 12;
    }
  }
  write(8, root);
  write(photoAt, photo);
  write(gpsAt, gps);
  new DataView(buf.buffer).setUint16(2, cursor + 8, false);
  return buf.slice(0, cursor + 10);
}
export async function stampJPEG(
  jpeg: Blob,
  meta: { captured: number; lat: number; lng: number; accuracy: number },
) {
  const { captured, lat, lng, accuracy } = meta;
  if (
    ![captured, lat, lng, accuracy].every(Number.isFinite) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    accuracy < 0
  )
    throw Error("Refresh GPS and try again.");
  const prefix = new DataView(await jpeg.slice(0, 6).arrayBuffer());
  if (prefix.getUint16(0) !== 0xffd8)
    throw Error("JPEG capture unavailable. Please retry in Chrome or Safari.");
  const pos = prefix.getUint16(2) === 0xffe0 ? 4 + prefix.getUint16(4) : 2;
  return new Blob(
    [jpeg.slice(0, pos), exif(captured, lat, lng, accuracy), jpeg.slice(pos)],
    { type: "image/jpeg" },
  );
}
