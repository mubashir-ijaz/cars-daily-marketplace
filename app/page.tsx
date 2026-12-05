import Link from 'next/link';
import { getSource, SOURCES } from '@/lib/sources';
import { store, hasDatabase } from '@/lib/db';
import { minProfit, minPrice, cleanList } from '@/lib/classify';
import { loadStatus } from '@/lib/status';
import { sheetCars, sheetStatus } from '@/lib/sheet';
import { passwordEnabled } from '@/lib/auth';
import { BRAND, TAGLINE } from '@/lib/brand';
import TopBar from './components/TopBar';
import BotStatusCard from './components/BotStatus';
import CarsView from './CarsView';
import { FEEDBACK } from '@/lib/feedbackLabels';
import { listFeedback, type FeedbackType } from '@/lib/feedback';

export const dynamic = 'force-dynamic';

type Search = Promise<{ source?: string; tab?: string; city?: string }>;
type Tab = 'deal' | 'cities' | 'checked' | 'skipped' | 'feedback';

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const usd = (n: number | null) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));

export default async function Page({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const source = getSource(sp.source);
  const tab: Tab = sp.tab === 'cities' ? 'cities' : sp.tab === 'checked' ? 'checked' : sp.tab === 'skipped' ? 'skipped' : sp.tab === 'feedback' ? 'feedback' : 'deal';
  await store.prune(source.id).catch(() => 0); // cars older than 24 h are deleted
  // Cars come from the Google Sheet the scanner writes to (and from the database, if the old scanner still posts there).
  const [stored, fromSheet, sheetSt, dbSt, feedback] = await Promise.all([
    store.list(source.id, 'deal', 'today').catch(() => []),
    sheetCars(source.id),
    sheetStatus(),
    loadStatus(source.id),
    listFeedback(source.id).catch(() => []),
  ]);
  const fbMap: Record<string, FeedbackType> = Object.fromEntries(feedback.map((f) => [f.id, f.type]));
  const since = Date.now() - 86_400_000;
  const all = cleanList([...fromSheet, ...stored].filter((c) => c.firstSeen > since && c.kind === 'deal').sort((a, b) => b.firstSeen - a.firstSeen), 'deal');
  const cars = all;
  // The bot status in the sheet is the Facebook scanner's.
  const status = source.id === 'facebook' ? (sheetSt && (!dbSt || sheetSt.at >= dbSt.at) ? sheetSt : dbSt) : dbSt;
  const dealCount = all.length;
  const skipped = (status?.skipped ?? []).filter((d) => Date.now() - d.t < 86_400_000);
  const noProfit = (status?.noProfit ?? []).filter((d) => Date.now() - d.t < 86_400_000);
  const cities = (status?.cities ?? []).filter((x) => Date.now() - x.t < 86_400_000);
  const city = cities.find((x) => String(x.t) === sp.city) ?? null;
  const money = (n: number | null) => (n != null && n < 0 ? '−' + usd(-n) : usd(n));
  const minLabel = `${usd(minProfit())}+`;
  const href = (t: Tab) => `/?source=${source.id}&tab=${t}`;

  return (
    <>
      <TopBar brand={BRAND} tagline={TAGLINE} canLogout={passwordEnabled()} />
      <main className="wrap main1">
        {!hasDatabase && (
          <div className="banner">No database connected — cars are kept in memory only. In Vercel, add Upstash Redis under Storage and redeploy.</div>
        )}

        <nav className="tabs" aria-label="Marketplaces">
          {SOURCES.map((s) => (
            <Link key={s.id} href={`/?source=${s.id}&tab=deal`} className={s.id === source.id ? 'on' : ''} aria-current={s.id === source.id ? 'page' : undefined}>
              {s.short}
            </Link>
          ))}
        </nav>

        {source.id === 'facebook' && <BotStatusCard status={status} />}

        <nav className="tabs" aria-label="Views">
          <Link href={href('deal')} className={tab === 'deal' ? 'on' : ''} aria-current={tab === 'deal' ? 'page' : undefined}>
            Deals <span className="count">{dealCount}</span>
          </Link>
          {source.id === 'facebook' && (
            <Link href={href('cities')} className={tab === 'cities' ? 'on' : ''} aria-current={tab === 'cities' ? 'page' : undefined}>
              Cities <span className="count">{cities.length}</span>
            </Link>
          )}
          {source.id === 'facebook' && (
            <Link href={href('checked')} className={tab === 'checked' ? 'on' : ''} aria-current={tab === 'checked' ? 'page' : undefined}>
              Checked but not profit <span className="count">{noProfit.length}</span>
            </Link>
          )}
          {source.id === 'facebook' && (
            <Link href={href('skipped')} className={tab === 'skipped' ? 'on' : ''} aria-current={tab === 'skipped' ? 'page' : undefined}>
              Skipped dealers <span className="count">{skipped.length}</span>
            </Link>
          )}
          <Link href={href('feedback')} className={tab === 'feedback' ? 'on' : ''} aria-current={tab === 'feedback' ? 'page' : undefined}>
            Your feedback <span className="count">{feedback.length}</span>
          </Link>
        </nav>

        {tab === 'deal' ? (
          <>
            <div className="hero">
              <h1>{source.short} deals · profit {minLabel}</h1>
              <p className="muted">{source.about} {source.sellerCheck ? `Asking at least ${usd(minPrice())}.` : ''} Cars clear after 24 hours. Use the buttons under each car to tell the bot when a car is right or wrong.</p>
            </div>
            <CarsView key={`${source.id}-deal`} cars={cars} sourceName={source.name} initialFeedback={fbMap} auction={!source.sellerCheck} />
          </>
        ) : tab === 'cities' ? (
          city ? (
            <>
              <div className="hero">
                <h1>{city.name}</h1>
                <p className="muted">
                  <Link href={href('cities')}>← All cities</Link> · scanned {ago(city.t)} · {city.cards} cars on the page, {city.fresh} new, {city.old} already checked before
                  {city.url ? <> · <a href={city.url} target="_blank" rel="noopener noreferrer">Open this Facebook search</a></> : null}
                </p>
                {!city.ok && <p className="muted">Not scanned: {city.why}</p>}
              </div>
              {!city.cars.length ? (
                <div className="empty"><h3>No new cars checked in this city</h3><p className="muted">Every car on the page was already checked in an earlier scan, or too old.</p></div>
              ) : (
                <div className="dtable">
                  <table>
                    <thead><tr><th>Car</th><th>Result</th><th className="num">Asking</th><th className="num">MMR</th><th className="num">Profit</th></tr></thead>
                    <tbody>
                      {[...city.cars].sort((a, b) => (b.mmr != null ? 1 : 0) - (a.mmr != null ? 1 : 0)).map((c, i) => (
                        <tr key={c.id + '-' + i}>
                          <td>{c.id ? <a href={`https://www.facebook.com/marketplace/item/${c.id}/`} target="_blank" rel="noopener noreferrer">{c.title || 'Car'}</a> : (c.title || 'Car')}<div className="muted">{c.location}</div></td>
                          <td><span className={`chip ${c.status === 'Profit' ? 'good' : 'bad'}`}>{c.status}</span><div className="muted">{c.reason}</div></td>
                          <td className="num">{usd(c.price)}</td>
                          <td className="num">{usd(c.mmr)}</td>
                          <td className="num">{money(c.profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="hero">
                <h1>Cities</h1>
                <p className="muted">Every city the bot scanned in the last 24 hours, newest first. Click a city to see every car checked there, with asking price, Manheim MMR and profit or loss.</p>
              </div>
              {!cities.length ? (
                <div className="empty"><h3>No cities yet</h3><p className="muted">They appear here as the bot scans.</p></div>
              ) : (
                <div className="dtable">
                  <table>
                    <thead><tr><th>City</th><th className="num">On page</th><th className="num">Checked</th><th className="num">With MMR</th><th className="num">Profit</th><th>Facebook link</th><th>When</th></tr></thead>
                    <tbody>
                      {cities.map((x) => (
                        <tr key={x.t + x.name}>
                          <td><Link href={`${href('cities')}&city=${x.t}`}><b>{x.name}</b></Link>{!x.ok && <div className="muted">{x.why}</div>}</td>
                          <td className="num">{x.cards}</td>
                          <td className="num">{x.cars.length}</td>
                          <td className="num">{x.cars.filter((c) => c.mmr != null).length}</td>
                          <td className="num">{x.cars.filter((c) => c.status === 'Profit').length}</td>
                          <td>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">Open</a> : '—'}</td>
                          <td className="muted">{ago(x.t)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )
        ) : tab === 'checked' ? (
          <>
            <div className="hero">
              <h1>Checked but not profit</h1>
              <p className="muted">Cars the bot opened and priced with Manheim, but MMR minus the asking price was under your {minLabel} profit. Last 24 hours, newest first.</p>
            </div>
            {!noProfit.length ? (
              <div className="empty"><h3>No checked cars yet</h3><p className="muted">They appear here as the bot opens and prices cars.</p></div>
            ) : (
              <div className="dtable">
                <table>
                  <thead><tr><th>Car</th><th className="num">Asking</th><th className="num">MMR</th><th className="num">Profit</th><th className="num">Miles</th><th>Checked</th></tr></thead>
                  <tbody>
                    {noProfit.map((d) => (
                      <tr key={d.url + d.t}>
                        <td>{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title || 'Car'}</a> : (d.title || 'Car')}<div className="muted">{[d.location, d.src].filter(Boolean).join(' · ')}</div></td>
                        <td className="num">{usd(d.price)}</td>
                        <td className="num">{usd(d.mmr)}</td>
                        <td className="num">{d.profit != null && d.profit < 0 ? "−" + usd(-d.profit) : usd(d.profit)}</td>
                        <td className="num">{d.miles == null ? '—' : d.miles.toLocaleString('en-US')}</td>
                        <td className="muted">{ago(d.t)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : tab === 'feedback' ? (
          <>
            <div className="hero">
              <h1>Your feedback</h1>
              <p className="muted">Every button you clicked under a car, kept for good. The bot reads this list: sellers marked Dealer or Bad seller are skipped from now on, and a Manheim match marked Wrong MMR is not used again for that car.</p>
            </div>
            {!feedback.length ? (
              <div className="empty"><h3>No feedback yet</h3><p className="muted">Click Good, Wrong MMR, Dealer or Bad seller under a car on the Deals tab.</p></div>
            ) : (
              <div className="dtable">
                <table>
                  <thead><tr><th>Marked</th><th>Car</th><th className="num">Asking</th><th className="num">Bot MMR</th><th className="num">Real MMR</th><th>When</th></tr></thead>
                  <tbody>
                    {feedback.map((f) => (
                      <tr key={f.id}>
                        <td><span className={`chip ${f.type === 'good' ? 'good' : 'bad'}`}>{FEEDBACK[f.type].label}</span></td>
                        <td>{f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer">{f.title || 'Car'}</a> : (f.title || 'Car')}{f.location ? <div className="muted">{f.location}</div> : null}</td>
                        <td className="num">{usd(f.price)}</td>
                        <td className="num">{usd(f.mmr)}</td>
                        <td className="num">{f.correctMmr ? usd(f.correctMmr) : '—'}</td>
                        <td className="muted">{ago(f.t)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="hero">
              <h1>Skipped dealers</h1>
              <p className="muted">Cars the bot did not take because the seller looks like a dealer or flipper (several other car ads, or dealership wording). Last 24 hours.</p>
            </div>
            {!skipped.length ? (
              <div className="empty"><h3>No skipped dealers yet</h3><p className="muted">They appear here as the bot filters them out.</p></div>
            ) : (
              <div className="skiplist">
                {skipped.map((d) => (
                  <a key={d.url + d.t} className="skiprow" href={d.url || undefined} target="_blank" rel="noopener noreferrer">
                    <div><b>{d.title || 'Car'}</b><span className="muted"> · {d.location}</span></div>
                    <div className="muted">{usd(d.price)} · {d.why} · {ago(d.t)}</div>
                  </a>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      <footer className="foot">© {new Date().getFullYear()} {BRAND} · MMR values from Manheim · Listings from public marketplaces</footer>
    </>
  );
}
