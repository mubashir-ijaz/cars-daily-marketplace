import { Redis } from '@upstash/redis';

// What the people using the dashboard say about a car (the buttons under each card).
// Kept for good in Redis (hash feedback:<source>, car id -> JSON). The scanner reads it back through
// GET /api/feedback and learns from it: Dealer / Bad seller -> that seller is skipped from then on,
// Wrong MMR -> that Manheim model + trim is not used again for that car.
export const FEEDBACK_TYPES = ['good', 'wrong_mmr', 'dealer', 'bad_seller'] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
export const isFeedbackType = (v: unknown): v is FeedbackType => typeof v === 'string' && (FEEDBACK_TYPES as readonly string[]).includes(v);

export type Feedback = {
  id: string;
  type: FeedbackType;
  t: number;
  title: string | null;
  url: string | null;
  price: number | null;
  mmr: number | null;
  /** What the dashboard user says the MMR really is (optional, Wrong MMR only). */
  correctMmr: number | null;
  mmrNote: string | null;
  location: string | null;
  sellerId: string | null;
};

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const key = (source: string) => `feedback:${source}`;

const g = globalThis as unknown as { __fbRedis?: Redis; __fbMem?: Map<string, Feedback> };
const redis = () => (url && token ? (g.__fbRedis ??= new Redis({ url, token, automaticDeserialization: false })) : null);
const mem = () => (g.__fbMem ??= new Map());

export async function listFeedback(source: string): Promise<Feedback[]> {
  const r = redis();
  if (!r) return [...mem().entries()].filter(([k]) => k.startsWith(source + ':')).map(([, v]) => v);
  // With automaticDeserialization off, HGETALL comes back as [field, value, field, value…]; older clients give an object.
  const raw = (await r.hgetall(key(source))) as string[] | Record<string, string> | null;
  const values = Array.isArray(raw) ? raw.filter((_, i) => i % 2 === 1) : Object.values(raw ?? {});
  return values.flatMap((v) => {
    try { const f = JSON.parse(v) as Feedback; return f && f.id && isFeedbackType(f.type) ? [f] : []; } catch { return []; }
  }).sort((a, b) => b.t - a.t);
}

export async function saveFeedback(source: string, f: Feedback) {
  const r = redis();
  if (!r) { mem().set(`${source}:${f.id}`, f); return; }
  await r.hset(key(source), { [f.id]: JSON.stringify(f) });
}

export async function removeFeedback(source: string, id: string) {
  const r = redis();
  if (!r) { mem().delete(`${source}:${id}`); return; }
  await r.hdel(key(source), id);
}
