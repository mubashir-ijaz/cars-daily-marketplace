import { Redis } from '@upstash/redis';

// "Clear all cars" on the dashboard: the time of the last clear is kept in Redis (cleared:<source>);
// everything the scanner reported before that time is hidden. New cars still appear right away.
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
const g = globalThis as unknown as { __cleared?: Record<string, number> };
const KEY = (source: string) => `cleared:${source}`;

export async function getCleared(source: string): Promise<number> {
  try {
    if (!redis) return (g.__cleared ?? {})[source] ?? 0;
    const v = Number(await redis.get(KEY(source)));
    return Number.isFinite(v) ? v : 0;
  } catch { return 0; }
}

export async function setCleared(source: string, t: number) {
  if (!redis) { (g.__cleared ??= {})[source] = t; return; }
  await redis.set(KEY(source), String(t));
}
