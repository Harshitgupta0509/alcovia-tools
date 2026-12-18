const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function toIST(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS);
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`
  );
}

export function istDate(ms: number): string {
  return toIST(ms).slice(0, 10);
}

export function istMinuteOfDay(ms: number): number {
  const d = new Date(ms + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function validYMD(y: number, m: number, d: number): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function normaliseDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return validYMD(y, mo, d) ? t : null;
  }
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (m) {
    const [d, mo, y] = [+m[1], +m[2], +m[3]];
    return validYMD(y, mo, d) ? `${m[3]}-${m[2]}-${m[1]}` : null;
  }
  return null;
}

export type ParsedInstant =
  | { kind: "ok"; ms: number }
  | { kind: "no_timezone" }
  | { kind: "invalid" };

export function parseInstant(s: string): ParsedInstant {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s.trim());
  if (!m) return { kind: "invalid" };
  const [y, mo, d, h, mi] = [+m[1], +m[2], +m[3], +m[4], +m[5]];
  const sec = m[6] ? +m[6] : 0;
  if (!validYMD(y, mo, d) || h > 23 || mi > 59 || sec > 59) return { kind: "invalid" };
  if (!m[7]) return { kind: "no_timezone" };
  let offsetMin = 0;
  if (m[7].toUpperCase() !== "Z") {
    const sign = m[7][0] === "-" ? -1 : 1;
    const digits = m[7].slice(1).replace(":", "");
    const oh = +digits.slice(0, 2);
    const om = +digits.slice(2, 4);
    if (oh > 14 || om > 59) return { kind: "invalid" };
    offsetMin = sign * (oh * 60 + om);
  }
  const ms = Date.UTC(y, mo - 1, d, h, mi, sec) - offsetMin * MINUTE_MS;
  return Number.isFinite(ms) ? { kind: "ok", ms } : { kind: "invalid" };
}

export function parseStored(s: string): number {
  const r = parseInstant(s);
  if (r.kind !== "ok") throw new Error(`Bad stored timestamp: ${s}`);
  return r.ms;
}
