// Every marketplace gets its own tab on the dashboard. To add one later (Craigslist, OfferUp, Cars.com, ACV, Manheim…):
//   1. Add an entry here.
//   2. Have its scanner write its cars into the Google Sheet tab named `sheetTab` (same columns as the "Cars" tab:
//      id, found, title, price, mmr, profit, miles, year, location, url, image, description, mmr_basis, seller_cars, vin)
//      or POST them to /api/ingest with `"source": "<id>"`.
// sellerCheck = the scanner checks whether the seller is a private person (Facebook). Dealer auctions (OpenLane) skip that check.
export type Source = { id: string; name: string; short: string; sheetTab: string; sellerCheck: boolean; about: string };

export const SOURCES: Source[] = [
  { id: 'facebook', name: 'Facebook Marketplace', short: 'Facebook', sheetTab: 'Cars', sellerCheck: true,
    about: 'Private sellers, priced below Manheim MMR. Ads are read in full; cars with salvage titles, structural damage or engine / transmission problems never show.' },
  { id: 'openlane', name: 'OpenLane (BacklotCars)', short: 'OpenLane', sheetTab: 'OpenLane', sellerCheck: false,
    about: 'Dealer auction cars from sellers in TX, OK, AR and LA (Mike’s area, ZIP 75244), $10,000 and up, with $1,000+ profit under Manheim MMR that passed the condition-report checks. Shipping not included (Mike’s scan, twice a day).' },
];

export const getSource = (id: string | undefined | null) =>
  SOURCES.find((s) => s.id === id) ?? SOURCES[0];

export const isSource = (id: unknown): id is string =>
  typeof id === 'string' && SOURCES.some((s) => s.id === id);
