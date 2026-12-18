const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** ISO-8601 timestamp in IST with +05:30, seconds precision, contract format. */
export function istIsoNow(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return `${shifted.toISOString().slice(0, 19)}+05:30`;
}
