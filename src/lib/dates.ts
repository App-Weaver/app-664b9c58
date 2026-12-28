/** Calendar day in the viewer's own timezone, YYYY-MM-DD. */
export function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Accept only days that are "today" somewhere on Earth. */
export function isCurrentDateKey(key: unknown, now = Date.now()): key is string {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return [-1, 0, 1].some((d) => new Date(now + d * 86_400_000).toISOString().slice(0, 10) === key);
}
