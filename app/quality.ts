// Reported horizontal accuracy is an estimate, not a guarantee of physical presence.
export const MAX_METRES = 30;
export const MAX_AGE = 20000;
export function fixError(
  lat: number,
  lng: number,
  accuracy: number,
  at: number,
  when: number,
) {
  if (
    ![lat, lng, accuracy, at, when].every(Number.isFinite) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    accuracy <= 0 ||
    at <= 0
  )
    return "Invalid GPS reading. Enable precise location and retry.";
  if (at > when + 1000 || when - at > MAX_AGE)
    return "GPS reading is out of date. Refresh GPS and retry.";
  if (accuracy > MAX_METRES)
    return "Waiting for a stronger GPS signal. Turn on precise location or move outdoors.";
  return "";
}
