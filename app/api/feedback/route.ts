import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { AUTH_COOKIE, isAuthed } from '@/lib/auth';
import { isSource } from '@/lib/sources';
import { isFeedbackType, listFeedback, removeFeedback, saveFeedback } from '@/lib/feedback';

export const dynamic = 'force-dynamic';

//   GET  /api/feedback?source=facebook  -> { ok, items }   read by the scanner extension (no login: car ids and listing links only)
//   POST /api/feedback { source, id, type | null, correctMmr?, car: {title, url, price, mmr, mmrNote, location} }   the card buttons (needs the dashboard login)

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown) => { const n = typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '')) : v; return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : null; };

export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get('source') ?? 'facebook';
  if (!isSource(source)) return NextResponse.json({ ok: false, error: 'Unknown source.' }, { status: 400 });
  const items = (await listFeedback(source)).map((f) => ({
    id: f.id, type: f.type, t: f.t, title: f.title, url: f.url, price: f.price, mmr: f.mmr, correctMmr: f.correctMmr, sellerId: f.sellerId,
  }));
  return NextResponse.json({ ok: true, items }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const jar = await cookies();
  if (!(await isAuthed(jar.get(AUTH_COOKIE)?.value))) return NextResponse.json({ ok: false, error: 'Login required' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { source, type } = body;
  const id = str(body.id, 100);
  if (!isSource(source) || !id) return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 });
  if (type == null) { await removeFeedback(source, id); return NextResponse.json({ ok: true }); } // Undo
  if (!isFeedbackType(type)) return NextResponse.json({ ok: false, error: 'Unknown type' }, { status: 400 });
  const car = (body.car && typeof body.car === 'object' ? body.car : {}) as Record<string, unknown>;
  const link = str(car.url, 500);
  await saveFeedback(source, {
    id, type, t: Date.now(),
    title: str(car.title, 200), url: link && /^https:\/\//.test(link) ? link : null,
    price: int(car.price), mmr: int(car.mmr), correctMmr: type === 'wrong_mmr' ? int(body.correctMmr) : null,
    mmrNote: str(car.mmrNote, 400), location: str(car.location, 120), sellerId: str(car.sellerId, 40),
  });
  return NextResponse.json({ ok: true });
}
