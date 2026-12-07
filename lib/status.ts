import { Redis } from '@upstash/redis';

/** What the scanner reports about itself: is it running, which places, which filters, which dealers it skipped. */
export type BotStatus = {
  at: number;
  running: boolean;
  current: string;
  lastScan: number;
  round: { done: number; total: number };
  byState: { name: string; done: number; total: number }[];
  areas: { name: string; done: boolean }[];
  filters: [string, string][];
  today: { checked: number; good: number; skipped: number; reasons: [string, number][] };
  skipped: { t: number; title: string; price: number | null; location: string; url: string; why: string }[];
  /** Cars the bot opened and priced, but the profit was below the minimum (last 24 h). */
  noProfit: { t: number; title: string; price: number | null; location: string; url: string; mmr: number | null; profit: number | null; miles: number | null; src: string; why: string; city: string }[];
  /** One row per city scanned (last 24 h, newest first) with every car checked there. */
  cities: CityRow[];
};

export type CityCar = { id: string; title: string; price: number | null; mmr: number | null; profit: number | null; status: string; reason: string; location: string };
/** cards = ads on the page, fresh = not seen before, opened = ads opened, recent = opened and inside the age limit (5 h),
 *  indiv = private sellers' cars checked, limited = left for the next scan, maxAge = minutes since the oldest ad checked was posted. */
export type CityRow = { t: number; name: string; url: string; ok: boolean; why: string; cards: number; fresh: number; old: number; opened: number; recent: number; indiv: number; limited: number; maxAge: number; nProfit: number; nMmr: number; cars: CityCar[] };

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = (source: string) => `status:${source}`;
const redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
const g = globalThis as unknown as { __botStatus?: Record<string, string> };

export async function saveStatus(source: string, s: BotStatus) {
  const json = JSON.stringify(s);
  if (redis) await redis.set(KEY(source), json, { ex: 7 * 86400 });
  else (g.__botStatus ??= {})[source] = json;
}

export async function loadStatus(source: string): Promise<BotStatus | null> {
  try {
    const raw = redis ? ((await redis.get(KEY(source))) as string | null) : (g.__botStatus ?? {})[source];
    return raw ? (JSON.parse(raw) as BotStatus) : null;
  } catch { return null; }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

/** Cleans whatever the scanner sent (size limits, types) into a BotStatus. */
export function cleanStatus(raw: unknown): BotStatus {
  const r = (raw ?? {}) as Record<string, unknown>;
  const round = (r.round ?? {}) as Record<string, unknown>;
  const today = (r.today ?? {}) as Record<string, unknown>;
  return {
    at: Date.now(),
    running: r.running === true,
    current: str(r.current, 120),
    lastScan: int(r.lastScan),
    round: { done: int(round.done), total: int(round.total) },
    byState: arr(r.byState, 60).map((x) => { const o = x as Record<string, unknown>; return { name: str(o.name, 40), done: int(o.done), total: int(o.total) }; }),
    areas: arr(r.areas, 60).map((a) => ({ name: str((a as { name?: unknown })?.name, 80), done: (a as { done?: unknown })?.done === true })),
    filters: arr(r.filters, 30).map((f) => [str((f as unknown[])?.[0], 40), str((f as unknown[])?.[1], 200)] as [string, string]),
    today: {
      checked: int(today.checked), good: int(today.good), skipped: int(today.skipped),
      reasons: arr(today.reasons, 12).map((x) => [str((x as unknown[])?.[0], 120), int((x as unknown[])?.[1])] as [string, number]),
    },
    skipped: arr(r.skipped, 60).map((d) => {
      const o = d as Record<string, unknown>;
      const u = str(o.url, 500);
      return { t: int(o.t), title: str(o.title, 160), price: typeof o.price === 'number' ? o.price : null, location: str(o.location, 100), url: /^https:\/\//.test(u) ? u : '', why: str(o.why, 160) };
    }),
    cities: Array.isArray(r.cr) ? arr(r.cr, 600).map((x): CityRow => {
      // compact row: [minute, city, Facebook city id, ok, why, ads on page, new, opened, posted within age, private sellers, left for next scan, oldest age, profit cars, cars with MMR]
      const a = Array.isArray(x) ? x : [];
      const fid = str(a[2], 30).replace(/\D/g, '');
      return {
        t: int(a[0]) * 60000, name: str(a[1], 80), url: fid ? `https://www.facebook.com/marketplace/${fid}/search/?category_id=546583916084032&query=Vehicles&sortBy=creation_time_descend` : '',
        ok: a[3] === 1, why: str(a[4], 200), cards: int(a[5]), fresh: int(a[6]), old: 0, opened: int(a[7]), recent: int(a[8]), indiv: int(a[9]), limited: int(a[10]), maxAge: int(a[11]),
        nProfit: int(a[12]), nMmr: int(a[13]), cars: [],
      };
    }) : arr(r.cities, 60).map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const u = str(o.url, 600);
      return {
        t: int(o.t), name: str(o.name, 80), url: /^https:\/\/(www\.)?facebook\.com\//.test(u) ? u : '', ok: o.ok === true, why: str(o.why, 200),
        cards: int(o.cards), fresh: int(o.fresh), old: int(o.old), opened: int(o.opened), recent: int(o.recent), indiv: int(o.indiv), limited: int(o.limited), maxAge: int(o.maxAge), nProfit: -1, nMmr: -1,
        cars: arr(o.cars, 80).map((c) => {
          const a = Array.isArray(c) ? c : [];
          return { id: str(a[0], 30).replace(/\D/g, ''), title: str(a[1], 100), price: num(a[2]), mmr: num(a[3]), profit: num(a[4]), status: str(a[5], 20), reason: str(a[6], 100), location: str(a[7], 60) };
        }),
      };
    }),
    noProfit: Array.isArray(r.np) ? arr(r.np, 200).map((x) => {
      // compact row: [minute, ad id, title, asking, mmr, profit, miles, why, city scanned, car location, mmr basis]
      const a = Array.isArray(x) ? x : [];
      const id = str(a[1], 30).replace(/\D/g, '');
      return { t: int(a[0]) * 60000, title: str(a[2], 160), price: num(a[3]), location: str(a[9], 100), url: id ? `https://www.facebook.com/marketplace/item/${id}/` : '', mmr: num(a[4]), profit: num(a[5]), miles: num(a[6]), src: str(a[10], 80), why: str(a[7], 160), city: str(a[8], 60) };
    }) : arr(r.noProfit, 150).map((d) => {
      const o = d as Record<string, unknown>;
      const u = str(o.url, 500);
      return { t: int(o.t), title: str(o.title, 160), price: num(o.price), location: str(o.location, 100), url: /^https:\/\//.test(u) ? u : '', mmr: num(o.mmr), profit: num(o.profit), miles: num(o.miles), src: str(o.src, 80), why: str(o.why, 160), city: str(o.city, 60) };
    }),
  };
}
