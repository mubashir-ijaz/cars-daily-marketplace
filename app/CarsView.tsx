'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Car } from '@/lib/types';
import type { FeedbackType } from '@/lib/feedback';
import { FEEDBACK } from '@/lib/feedbackLabels';

const usd = (n: number | null | undefined) =>
  n == null ? '—' : (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
const miles = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));

function ago(t: number) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

type Sort = 'new' | 'profit' | 'priceAsc' | 'milesAsc' | 'yearDesc';
const SORTS: Record<Sort, (a: Car, b: Car) => number> = {
  new: (a, b) => b.firstSeen - a.firstSeen,
  profit: (a, b) => (b.profit ?? -1e9) - (a.profit ?? -1e9),
  priceAsc: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
  milesAsc: (a, b) => (a.mileage ?? 1e9) - (b.mileage ?? 1e9),
  yearDesc: (a, b) => (b.year ?? 0) - (a.year ?? 0),
};

const STATE_WORDS: Record<string, string> = { alabama: 'AL', arizona: 'AZ', arkansas: 'AR', florida: 'FL', georgia: 'GA', illinois: 'IL', iowa: 'IA', louisiana: 'LA', michigan: 'MI', mississippi: 'MS', missouri: 'MO', 'new mexico': 'NM', 'north carolina': 'NC', oklahoma: 'OK', 'south carolina': 'SC', tennessee: 'TN', texas: 'TX' };
/** "Dallas, TX" or "Dallas, Texas" -> "TX" ('' when unknown). */
function stateCode(loc: string | null | undefined) {
  const t = String(loc ?? '');
  const m = /,\s*([A-Z]{2})\b/.exec(t);
  if (m) return m[1];
  const l = t.toLowerCase();
  for (const k of Object.keys(STATE_WORDS).sort((a, b) => b.length - a.length)) if (l.includes(k)) return STATE_WORDS[k];
  return '';
}
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[$,\s]/g, '')));

const Svg = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={d} /></svg>
);
const P = {
  ext: 'M14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3zm5 16H5V5h7V3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2v-7h-2z',
  pin: 'M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7m0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5',
  copy: 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2m0 16H8V7h11z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  car: 'M18.9 6c-.2-.6-.8-1-1.4-1h-11c-.7 0-1.2.4-1.4 1L3 12v8c0 .6.4 1 1 1h1c.6 0 1-.4 1-1v-1h12v1c0 .6.4 1 1 1h1c.6 0 1-.4 1-1v-8zM6.5 16a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3M5 11l1.5-4.5h11L19 11z',
  search: 'M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.39A8 8 0 1 1 10 2m0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12',
  tune: 'M3 17v2h6v-2zM3 5v2h10V5zm10 16v-2h8v-2h-8v-2h-2v6zM7 9v2H3v2h4v2h2V9zm14 4v-2H11v2zm-6-4h2V7h4V5h-4V3h-2z',
  warn: 'M1 21h22L12 2zm12-3h-2v-2h2zm0-4h-2v-4h2z',
  store: 'M20 4H4v2h16zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6zm-9 4H6v-4h6z',
  block: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M4 12a8 8 0 0 1 12.9-6.3L5.7 16.9A8 8 0 0 1 4 12m8 8a8 8 0 0 1-4.9-1.7L18.3 7.1A8 8 0 0 1 12 20',
};
const ICON: Record<FeedbackType, string> = { good: P.check, wrong_mmr: P.warn, dealer: P.store, bad_seller: P.block };

const ORDER: FeedbackType[] = ['good', 'wrong_mmr', 'dealer', 'bad_seller'];

function CopyVin({ vin }: { vin: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(vin); } catch { /* old browser */ }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  }
  return (
    <button type="button" className="vin" onClick={copy} title="Copy VIN">
      VIN {vin} <Svg d={done ? P.check : P.copy} size={13} />
    </button>
  );
}

function Photo({ src }: { src: string | null }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <div className="noimg"><Svg d={P.car} size={40} /></div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
}

/** The short MMR line on a card; the full Manheim basis is one click away. */
function mmrShort(c: Car) {
  const note = c.mmrNote ?? '';
  const pick = /([A-Z0-9][A-Z0-9 \-]+?)\s*(?:\(lowest[^)]*\))?\s*·\s*typical miles/.exec(note)?.[1]?.trim();
  if (c.mmrBy === 'vin' || /exact VIN|Manheim MMR \(VIN\)/i.test(note)) return 'Manheim MMR by VIN';
  return pick ? `Matched by name: ${pick}` : c.mmrBy === 'name' ? 'Matched by name (no VIN)' : '';
}

function FeedbackBar({ car, value, onSet }: { car: Car; value: FeedbackType | undefined; onSet: (c: Car, t: FeedbackType | null, real?: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  const [real, setReal] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(t: FeedbackType | null, r?: string) {
    setBusy(true);
    const ok = await onSet(car, t, r);
    setBusy(false);
    if (ok) { setAsking(false); setReal(''); }
  }
  if (value) {
    const f = FEEDBACK[value];
    return (
      <div className={`fb-done ${f.tone}`}>
        <span><Svg d={ICON[value]} size={15} /> {f.done}</span>
        <button type="button" onClick={() => go(null)} disabled={busy}>Undo</button>
      </div>
    );
  }
  if (asking) {
    return (
      <form className="fb-ask" onSubmit={(e) => { e.preventDefault(); go('wrong_mmr', real); }}>
        <label>What is the real MMR? <span className="muted">(optional)</span>
          <input inputMode="numeric" placeholder="$ e.g. 44000" value={real} onChange={(e) => setReal(e.target.value)} autoFocus />
        </label>
        <div className="fb-ask-row">
          <button type="submit" className="fb bad" disabled={busy}>Save wrong MMR</button>
          <button type="button" className="fb" onClick={() => setAsking(false)} disabled={busy}>Cancel</button>
        </div>
      </form>
    );
  }
  return (
    <div className="fb-row" role="group" aria-label="Is this car right?">
      {ORDER.map((t) => (
        <button key={t} type="button" className={`fb ${FEEDBACK[t].tone}`} disabled={busy}
          onClick={() => (t === 'wrong_mmr' ? setAsking(true) : go(t))}>
          <Svg d={ICON[t]} size={15} /><span>{FEEDBACK[t].label}</span>
        </button>
      ))}
    </div>
  );
}

export default function CarsView({ cars, sourceName, initialFeedback, auction }: {
  cars: Car[]; sourceName: string; initialFeedback: Record<string, FeedbackType>; auction: boolean;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [states, setStates] = useState<Set<string>>(new Set());
  const [minProfitF, setMinProfitF] = useState('');
  const [maxPriceF, setMaxPriceF] = useState('');
  const [minYearF, setMinYearF] = useState('');
  const [maxMilesF, setMaxMilesF] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showMarked, setShowMarked] = useState(false);
  const [fb, setFb] = useState<Record<string, FeedbackType>>(initialFeedback);
  const [toast, setToast] = useState('');
  useEffect(() => { setFb(initialFeedback); }, [initialFeedback]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const stateCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of cars) { const s = stateCode(c.location); if (s) m[s] = (m[s] || 0) + 1; }
    return m;
  }, [cars]);

  const isOut = (c: Car) => !!fb[c.id] && fb[c.id] !== 'good';
  const marked = cars.filter(isOut).length;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const mp = num(minProfitF), xp = num(maxPriceF), my = num(minYearF), xm = num(maxMilesF);
    return cars
      .filter((c) => showMarked || !(fb[c.id] && fb[c.id] !== 'good'))
      .filter((c) => !states.size || states.has(stateCode(c.location)))
      .filter((c) => mp == null || (c.profit ?? -1e9) >= mp)
      .filter((c) => xp == null || (c.price ?? 0) <= xp)
      .filter((c) => my == null || (c.year ?? 0) >= my)
      .filter((c) => xm == null || (c.mileage ?? 0) <= xm)
      .filter((c) => !needle || [c.title, c.vin, c.location, c.description].join(' ').toLowerCase().includes(needle))
      .sort(SORTS[sort]);
  }, [cars, q, sort, states, minProfitF, maxPriceF, minYearF, maxMilesF, fb, showMarked]);

  const nFilters = states.size + [minProfitF, maxPriceF, minYearF, maxMilesF].filter(Boolean).length;
  const filtering = !!q.trim() || nFilters > 0;
  function toggleState(s: string) { setStates((x) => { const n = new Set(x); if (n.has(s)) n.delete(s); else n.add(s); return n; }); }
  function clearFilters() { setQ(''); setStates(new Set()); setMinProfitF(''); setMaxPriceF(''); setMinYearF(''); setMaxMilesF(''); }

  async function setFeedback(c: Car, type: FeedbackType | null, real?: string) {
    const before = fb[c.id];
    setFb((m) => { const n = { ...m }; if (type) n[c.id] = type; else delete n[c.id]; return n; });
    const r = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: c.source, id: c.id, type, correctMmr: real || null,
        car: { title: c.title, url: c.url, price: c.price, mmr: c.mmr, mmrNote: c.mmrNote, location: c.location, sellerId: c.sellerId } }),
    }).catch(() => null);
    if (!r?.ok) {
      setFb((m) => { const n = { ...m }; if (before) n[c.id] = before; else delete n[c.id]; return n; });
      setToast('Could not save. Check your connection and try again.');
      return false;
    }
    setToast(type ? `Saved: ${FEEDBACK[type].done.toLowerCase()}. The bot learns from it.` : 'Feedback removed');
    return true;
  }

  const shown = cars.filter((c) => !isOut(c));
  const best = shown.reduce<number | null>((m, c) => (c.profit != null && (m == null || c.profit > m) ? c.profit : m), null);
  const reviewed = cars.filter((c) => fb[c.id]).length;
  const fresh = shown.filter((c) => Date.now() - c.firstSeen < 3600_000).length;

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="k">Deals</div><div className="v">{shown.length}</div></div>
        <div className="stat"><div className="k">New in last hour</div><div className="v">{fresh}</div></div>
        <div className="stat accent"><div className="k">Best deal</div><div className="v">{best != null ? '+' + usd(best) : '—'}</div></div>
        <div className="stat"><div className="k">Checked by you</div><div className="v">{reviewed}<small> / {cars.length}</small></div></div>
      </div>

      <div className="toolbar">
        <div className="bar">
          <label className="searchbox">
            <Svg d={P.search} />
            <input type="search" placeholder="Search make, model, VIN, city…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cars" />
          </label>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="new">Newest first</option>
            <option value="profit">Biggest profit</option>
            <option value="priceAsc">Price low → high</option>
            <option value="milesAsc">Miles low → high</option>
            <option value="yearDesc">Year new → old</option>
          </select>
          <button type="button" className={`tbtn ${showFilters || nFilters ? 'on' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
            <Svg d={P.tune} /> Filters{nFilters ? ` (${nFilters})` : ''}
          </button>
          {marked > 0 && (
            <button type="button" className={`tbtn ${showMarked ? 'on' : ''}`} onClick={() => setShowMarked((v) => !v)} aria-pressed={showMarked}>
              {showMarked ? 'Hide' : 'Show'} marked ({marked})
            </button>
          )}
        </div>
        {showFilters && (
          <div className="filters">
            <div className="rangebar">
              <label>Min profit<input type="number" inputMode="numeric" min={0} step={500} placeholder="$ 1000" value={minProfitF} onChange={(e) => setMinProfitF(e.target.value)} /></label>
              <label>Max price<input type="number" inputMode="numeric" min={0} step={1000} placeholder="$ 25000" value={maxPriceF} onChange={(e) => setMaxPriceF(e.target.value)} /></label>
              <label>Year from<input type="number" inputMode="numeric" min={1990} max={2030} placeholder="2015" value={minYearF} onChange={(e) => setMinYearF(e.target.value)} /></label>
              <label>Max miles<input type="number" inputMode="numeric" min={0} step={5000} placeholder="125000" value={maxMilesF} onChange={(e) => setMaxMilesF(e.target.value)} /></label>
            </div>
            {!!Object.keys(stateCounts).length && (
              <div className="flags" role="group" aria-label="States">
                {Object.keys(stateCounts).sort().map((s) => (
                  <button key={s} type="button" className={states.has(s) ? 'on' : ''} aria-pressed={states.has(s)} onClick={() => toggleState(s)}>{s} <span className="n">{stateCounts[s]}</span></button>
                ))}
                {filtering && <button type="button" className="clear" onClick={clearFilters}>Clear</button>}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid">
        {!list.length && (
          <div className="empty">
            <div className="empty-ic"><Svg d={P.car} size={34} /></div>
            {filtering && cars.length ? (
              <><h3>No cars match these filters</h3><button type="button" className="btn" onClick={clearFilters}>Clear filters</button></>
            ) : (
              <><h3>No deals right now</h3><p className="muted">The scanner checks {sourceName} all day. New deals show up here by themselves.</p></>
            )}
          </div>
        )}
        {list.map((c) => {
          const isNew = Date.now() - c.firstSeen < 3600_000;
          const short = mmrShort(c);
          const recheck = /RE-CHECK|Check the MMR/i.test(c.mmrNote ?? '');
          const out = isOut(c);
          return (
            <article className={`car ${out ? 'marked' : ''}`} key={c.id} id={`car-${c.id}`}>
              <div className="ph">
                <Photo src={c.img} />
                <div className="ph-top">
                  {c.profit != null && <span className="badge">+{usd(c.profit)}</span>}
                  {isNew && <span className="badge new">New</span>}
                </div>
              </div>
              <div className="cb">
                <div>
                  <h3 className="ti">{c.title || 'Vehicle'}</h3>
                  <div className="sub">
                    {c.location && <span className="loc"><Svg d={P.pin} size={13} /> {c.location}</span>}
                    <span>{c.listed ? `Listed ${c.listed}` : `Found ${ago(c.firstSeen)}`}</span>
                  </div>
                </div>
                <div className="nums">
                  <div className="n"><div className="k">Asking</div><div className="v">{usd(c.price)}</div></div>
                  <div className="n"><div className="k">MMR</div><div className="v">{usd(c.mmr)}</div></div>
                  <div className="n"><div className="k">Miles</div><div className="v">{miles(c.mileage)}</div></div>
                </div>
                {(short || c.mmrNote) && (
                  <details className={`mmr ${recheck ? 'warn' : ''}`}>
                    <summary>{recheck ? 'Check MMR · ' : ''}{short || 'How the MMR was found'}</summary>
                    <p>{c.mmrNote}</p>
                  </details>
                )}
                {c.vin && <CopyVin vin={c.vin} />}
                {!auction && c.sellerCars != null && <div className="seller">Private seller · {c.sellerCars} other car ad{c.sellerCars === 1 ? '' : 's'}</div>}
                {c.description && (
                  <details className="desc"><summary>Seller&apos;s description</summary><p>{c.description}</p></details>
                )}
                <div className="foot2">
                  <FeedbackBar car={c} value={fb[c.id]} onSet={setFeedback} />
                  <a className="btn primary" href={c.url} target="_blank" rel="noopener noreferrer">View listing <Svg d={P.ext} size={14} /></a>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
