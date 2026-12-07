import Link from 'next/link';
import { getSource, SOURCES } from '@/lib/sources';
import { store, hasDatabase } from '@/lib/db';
import { minProfit, minPrice, cleanList } from '@/lib/classify';
import { loadStatus, type CityRow } from '@/lib/status';
import { sheetCars, sheetStatus } from '@/lib/sheet';
import { passwordEnabled } from '@/lib/auth';
import { BRAND, TAGLINE } from '@/lib/brand';
import TopBar from './components/TopBar';
import BotStatusCard from './components/BotStatus';
import CarsView from './CarsView';
import { FEEDBACK } from '@/lib/feedbackLabels';
import { listFeedback, type FeedbackType } from '@/lib/feedback';
import { getCleared } from '@/lib/cleared';
import ClearButton from './components/ClearButton';

export const dynamic = 'force-dynamic';

type Search = Promise<{ source?: string; tab?: string; city?: string }>;
type Tab = 'deal' | 'cities' | 'checked' | 'feedback';

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const usd = (n: number | null) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const age = (m: number) => (!m ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`);
// skipped before the ad was opened (state, price, age) or a dealer: not a private seller's car the bot checked
const NOT_INDIV = /dealer|other car ads|bad seller|not one of your states|price under|price over|listed more than|could not read|could not open|could not be verified|seller not checked|profile could not/i;

export default async function Page({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const source = getSource(sp.source);
  const tab: Tab = sp.tab === 'cities' ? 'cities' : sp.tab === 'checked' ? 'checked' : sp.tab === 'feedback' ? 'feedback' : 'deal';
  await store.prune(source.id).catch(() => 0); // cars older than 24 h are deleted
  // Cars come from the Google Sheet the scanner writes to (and from the database, if the old scanner still posts there).
  const [stored, fromSheet, sheetSt, dbSt, feedback, cleared] = await Promise.all([
    store.list(source.id, 'deal', 'today').catch(() => []),
    sheetCars(source.id),
    sheetStatus(),
    loadStatus(source.id),
    listFeedback(source.id).catch(() => []),
    getCleared(source.id),
  ]);
  const fbMap: Record<string, FeedbackType> = Object.fromEntries(feedback.map((f) => [f.id, f.type]));
  const since = Math.max(Date.now() - 86_400_000, cleared); // "Clear all cars" hides everything reported before it
  const all = cleanList([...fromSheet, ...stored].filter((c) => c.firstSeen > since && c.kind === 'deal').sort((a, b) => b.firstSeen - a.firstSeen), 'deal');
  const cars = all;
  // The bot status in the sheet is the Facebook scanner's.
  const status = source.id === 'facebook' ? (sheetSt && (!dbSt || sheetSt.at >= dbSt.at) ? sheetSt : dbSt) : dbSt;
  const dealCount = all.length;
  const noProfit = (status?.noProfit ?? []).filter((d) => d.t > since && !NOT_INDIV.test(d.why));
  const cities = (status?.cities ?? []).filter((x) => x.t > since);
  const city = cities.find((x) => String(x.t) === sp.city) ?? null;
  // dealers are only remembered by the bot, never shown: the city lists show private sellers' ads only
  // a city's checked cars: its own list (older status format) or the checked cars scanned in that city
  const indiv = (x: CityRow) => x.cars.length ? x.cars.filter((c) => c.status === 'Profit' || !NOT_INDIV.test(c.reason))
    : noProfit.filter((d) => d.city === x.name).map((d) => ({ id: (/item\/(\d+)/.exec(d.url) || [])[1] ?? '', title: d.title, price: d.price, mmr: d.mmr, profit: d.profit, status: d.mmr != null && /profit below/i.test(d.why) ? 'No profit' : 'Checked', reason: d.why, location: d.location }));
  const nProfit = (x: CityRow) => (x.nProfit >= 0 ? x.nProfit : indiv(x).filter((c) => c.status === 'Profit').length);
  const nMmr = (x: CityRow) => (x.nMmr >= 0 ? x.nMmr : indiv(x).filter((c) => c.mmr != null).length);
  const nIndiv = (x: CityRow) => Math.max(x.indiv, indiv(x).length);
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
          <Link href={href('feedback')} className={tab === 'feedback' ? 'on' : ''} aria-current={tab === 'feedback' ? 'page' : undefined}>
            Your feedback <span className="count">{feedback.length}</span>
          </Link>
        </nav>

        {source.id === 'facebook' && (
          <div className="toolrow">
            <span className="muted">{cleared ? `Cleared ${ago(cleared)}. Only cars found after that are shown.` : 'Showing the last 24 hours.'}</span>
            <ClearButton source={source.id} />
          </div>
        )}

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
                  <Link href={href('cities')}>← All cities</Link> · scanned {ago(city.t)}
                  {city.url ? <> · <a href={city.url} target="_blank" rel="noopener noreferrer">Open this Facebook search</a></> : null}
                </p>
                {city.ok && (
                  <div className="stats">
                    <div className="stat"><b>{city.cards}</b><span>ads on the page</span></div>
                    <div className="stat"><b>{city.fresh}</b><span>new (not checked before)</span></div>
                    <div className="stat"><b>{city.opened}</b><span>ads opened</span></div>
                    <div className="stat"><b>{city.recent}</b><span>posted in the last {age(city.maxAge) === '—' ? '5 h' : age(city.maxAge)}</span></div>
                    <div className="stat"><b>{nIndiv(city)}</b><span>private sellers checked</span></div>
                    <div className="stat"><b>{city.limited}</b><span>left for the next scan</span></div>
                  </div>
                )}
                {!city.ok && <p className="muted">Not scanned: {city.why}</p>}
              </div>
              {!indiv(city).length ? (
                <div className="empty"><h3>No private-seller cars checked in this city</h3><p className="muted">The new ads here were from dealers, under your minimum price, or older than your age limit.</p></div>
              ) : (
                <div className="dtable">
                  <table>
                    <thead><tr><th>Car</th><th>Result</th><th className="num">Asking</th><th className="num">MMR</th><th className="num">Profit</th></tr></thead>
                    <tbody>
                      {indiv(city).sort((a, b) => (b.mmr != null ? 1 : 0) - (a.mmr != null ? 1 : 0)).map((c, i) => (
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
                <p className="muted">Every city the bot scanned in the last 24 hours, newest first. Ads on page = every ad Facebook showed (newest first); the bot opens each new one posted within your age limit. Click a city to see the private sellers' cars it checked, with asking price, Manheim MMR and profit or loss. Every car in the search is checked, from any state. Dealers are left out (the bot keeps the dealers' profiles and skips them next time).</p>
              </div>
              {!cities.length ? (
                <div className="empty"><h3>No cities yet</h3><p className="muted">They appear here as the bot scans.</p></div>
              ) : (
                <div className="dtable">
                  <table>
                    <thead><tr><th>City</th><th className="num">Ads on page</th><th className="num">New</th><th className="num">Opened</th><th className="num">Private sellers</th><th className="num">With MMR</th><th className="num">Profit</th><th className="num">Oldest checked</th><th>Facebook link</th><th>When</th></tr></thead>
                    <tbody>
                      {cities.map((x) => (
                        <tr key={x.t + x.name}>
                          <td><Link href={`${href('cities')}&city=${x.t}`}><b>{x.name}</b></Link>{!x.ok && <div className="muted">{x.why}</div>}</td>
                          <td className="num">{x.cards}</td>
                          <td className="num">{x.fresh}</td>
                          <td className="num">{x.opened}{x.limited ? <div className="muted">+{x.limited} next scan</div> : null}</td>
                          <td className="num">{nIndiv(x)}</td>
                          <td className="num">{nMmr(x)}</td>
                          <td className="num">{nProfit(x)}</td>
                          <td className="num">{age(x.maxAge)}</td>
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
              <p className="muted">Every private seller&apos;s car the bot opened: asking price, Manheim MMR, and why it is not a deal (profit under {minLabel}, bad condition, salvage, no Manheim match…). Dealers are left out. Newest first.</p>
            </div>
            {!noProfit.length ? (
              <div className="empty"><h3>No checked cars yet</h3><p className="muted">They appear here as the bot opens private sellers&apos; cars.</p></div>
            ) : (
              <div className="grid">
                {noProfit.map((d) => (
                  <div className="ck" key={d.url + d.t}>
                    <h3>{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title || 'Car'}</a> : (d.title || 'Car')}</h3>
                    <div className="muted">{[d.location, d.city && d.city !== d.location ? `scanned in ${d.city}` : '', ago(d.t)].filter(Boolean).join(' · ')}</div>
                    <div className="nums">
                      <div><small>Asking</small><b>{usd(d.price)}</b></div>
                      <div><small>MMR</small><b>{usd(d.mmr)}</b></div>
                      <div><small>Profit</small><b className={d.profit == null ? '' : d.profit < 0 ? 'neg' : 'pos'}>{d.profit != null && d.profit < 0 ? '−' + usd(-d.profit) : usd(d.profit)}</b></div>
                    </div>
                    <div className="chips">
                      <span className="chip bad">{d.why || 'Not a deal'}</span>
                      {d.miles != null && <span className="chip">{d.miles.toLocaleString('en-US')} mi</span>}
                    </div>
                    {d.src && <div className="muted" style={{ fontSize: 12 }}>{d.src}</div>}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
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
        )}
      </main>
      <footer className="foot">© {new Date().getFullYear()} {BRAND} · MMR values from Manheim · Listings from public marketplaces</footer>
    </>
  );
}
