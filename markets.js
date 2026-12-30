export const FOREX_WATCHLIST = [
  'EUR/USD',
  'USD/MXN',
  'USD/ZAR',
  'USD/TRY',
  'USD/ARS',
  'USD/BOB',
  'USD/BDT',
  'USD/VND'
];

const META = {
  'EUR/USD': { bank: 'FX Global 24/5', start: 0, end: 24, alwaysFx: true },
  'USD/MXN': { bank: 'Banxico (MX)', start: 10, end: 17, alwaysFx: false },
  'USD/ZAR': { bank: 'SARB (ZA)', start: 4, end: 12, alwaysFx: false },
  'USD/TRY': { bank: 'CBRT (TR)', start: 4, end: 11, alwaysFx: false },
  'USD/ARS': { bank: 'BCRA (AR)', start: 10, end: 15, alwaysFx: false },
  'USD/BOB': { bank: 'BCB (BO)', start: 9, end: 16, alwaysFx: false },
  'USD/BDT': { bank: 'Bangladesh Bank', start: 22, end: 5, alwaysFx: false },
  'USD/VND': { bank: 'State Bank Vietnam', start: 21, end: 4, alwaysFx: false }
};

export function getMarketInfo(pair, now = new Date()) {
  const m = META[pair] || { bank: 'FX', start: 0, end: 24, alwaysFx: true };
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago',
    weekday: 'short',
    hour: '2-digit',
    hour12: false
  }).formatToParts(now);
  const wd = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  const hr = parseInt(parts.find((p) => p.type === 'hour')?.value || '12', 10);
  const weekend = wd === 'Sat' || wd === 'Sun';

  if (weekend) {
    return { status: 'OTC', cls: 'otc', label: `OTC • Reabre Lun 00:00 (Chile)`, bank: m.bank };
  }
  if (m.alwaysFx) {
    return { status: 'ABIERTO', cls: 'open', label: `ABIERTO • ${m.bank}`, bank: m.bank };
  }
  const inBank = m.start < m.end ? hr >= m.start && hr < m.end : hr >= m.start || hr < m.end;
  if (inBank) {
    return { status: 'ABIERTO', cls: 'open', label: `ABIERTO • ${m.bank}`, bank: m.bank };
  }
  const reopenHour = String(m.start).padStart(2, '0') + ':00';
  return {
    status: 'CERRADO / OTC',
    cls: 'closed',
    label: `OTC/Cerrado • Banca ${m.bank} reabre ~${reopenHour} CL`,
    bank: m.bank
  };
}
