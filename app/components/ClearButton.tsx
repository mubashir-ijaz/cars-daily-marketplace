'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** "Clear all cars": hides every car, city and checked car shown so far. New cars from the bot still come in. */
export default function ClearButton({ source }: { source: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');

  async function clear() {
    setErr('');
    const r = await fetch('/api/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source }) }).catch(() => null);
    if (!r || !r.ok) { setErr('Could not clear. Try again.'); return; }
    setAsk(false);
    start(() => router.refresh());
  }

  if (!ask) return <button type="button" className="btn ghost" onClick={() => setAsk(true)} disabled={pending}>{pending ? 'Clearing…' : 'Clear all cars'}</button>;
  return (
    <span className="clear-ask">
      Clear every car, city and checked car from the dashboard?{' '}
      <button type="button" className="btn danger" onClick={clear}>Yes, clear</button>{' '}
      <button type="button" className="btn ghost" onClick={() => setAsk(false)}>Cancel</button>
      {err && <span className="muted"> {err}</span>}
    </span>
  );
}
