import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { AUTH_COOKIE, isAuthed } from '@/lib/auth';
import { isSource } from '@/lib/sources';
import { getCleared, setCleared } from '@/lib/cleared';

export const dynamic = 'force-dynamic';

//   GET  /api/clear?source=facebook  -> { ok, t }   time of the last "Clear all cars" (0 = never)
//   POST /api/clear { source }                       hides every car reported until now (needs the dashboard login)
export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get('source') ?? 'facebook';
  if (!isSource(source)) return NextResponse.json({ ok: false, error: 'Unknown source.' }, { status: 400 });
  return NextResponse.json({ ok: true, t: await getCleared(source) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const jar = await cookies();
  if (!(await isAuthed(jar.get(AUTH_COOKIE)?.value))) return NextResponse.json({ ok: false, error: 'Login required' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { source?: unknown };
  if (!isSource(body.source)) return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 });
  const t = Date.now();
  await setCleared(body.source, t);
  return NextResponse.json({ ok: true, t });
}
