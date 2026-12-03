import { execFileSync } from "node:child_process";
function lit(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (Array.isArray(v)) return `ARRAY[${v.map(lit).join(",")}]::text[]`;
  if (v instanceof Date) return `'${v.toISOString()}'::timestamptz AT TIME ZONE 'UTC'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}
function build(strings: TemplateStringsArray, values: unknown[]) {
  return strings.reduce((sql, s, i) => sql + s + (i < values.length ? lit(values[i]) : ""), "");
}
function run(sql: string) {
  return execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "ntest", "-v", "ON_ERROR_STOP=1", "-At", "-c", sql], { encoding: "utf8" });
}
const site = new Map<string, string>();
export const bookings = new Map<string, any>();
export const prisma: any = {
  $executeRawUnsafe: async (sql: string) => { run(sql); return 0; },
  $executeRaw: async (s: TemplateStringsArray, ...v: unknown[]) => { run(build(s, v)); return 1; },
  $queryRaw: async (s: TemplateStringsArray, ...v: unknown[]) => {
    const q = build(s, v);
    const out = run(`WITH t AS (${q}) SELECT coalesce(json_agg(t),'[]') FROM t`).trim();
    return JSON.parse(out).map((row: any) => { for (const k of Object.keys(row)) if (/At$/.test(k) && typeof row[k] === "string") row[k] = new Date(row[k] + (row[k].endsWith("Z") ? "" : "Z")); return row; });
  },
  siteContent: {
    findUnique: async ({ where }: any) => site.has(where.key) ? { key: where.key, value: site.get(where.key) } : null,
    upsert: async ({ where, create, update }: any) => { site.set(where.key, site.has(where.key) ? update.value : create.value); },
    create: async ({ data }: any) => { if (site.has(data.key)) { const e: any = new Error("dup"); e.code = "P2002"; throw e; } site.set(data.key, data.value); },
  },
  booking: { findUnique: async ({ where }: any) => bookings.get(where.id) || null },
  bookingMessage: { upsert: async () => ({}) },
  bookingConversation: { update: async () => ({}) },
};
export const siteMap = site;
