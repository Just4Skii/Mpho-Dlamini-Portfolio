import type {
  CompensationData,
  CompensationInterval,
  CurrencyCode,
  CurrencyConversion,
} from '../types';

export interface ExchangeRateSnapshot {
  base: 'ZAR';
  /** Units of foreign currency per 1 ZAR, or ZAR per 1 unit of foreign currency stored cleanly below. */
  zarPerUnit: Record<CurrencyCode, number>;
  rateTimestampIso: string;
  disclaimer: string;
}

/**
 * Indicative reference FX rates expressed as ZAR per 1 unit of currency.
 * Always surfaced alongside a timestamp disclaimer; never presented as a live bank quote.
 */
export const DEFAULT_EXCHANGE_RATES: ExchangeRateSnapshot = {
  base: 'ZAR',
  zarPerUnit: {
    ZAR: 1,
    USD: 18.25,
    GBP: 23.15,
    EUR: 19.75,
    CAD: 13.05,
    AUD: 11.75,
  },
  rateTimestampIso: '2026-12-23T08:00:00Z',
  disclaimer:
    'Approximate conversion using indicative reference FX rates (timestamped 2026-12-23, offline fallback). Original listing amount and currency always take precedence.',
};

const FX_CACHE_KEY = 'huntgrid_fx_rates_cache_v1';
const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const FRANKFURTER_LATEST_URL =
  'https://api.frankfurter.dev/v1/latest?base=ZAR&symbols=USD,GBP,EUR,CAD,AUD';

let inMemoryExchangeRates: ExchangeRateSnapshot | null = null;

function readCachedExchangeRates(): ExchangeRateSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      cachedAtMs?: number;
      snapshot?: ExchangeRateSnapshot;
    };
    if (
      !parsed?.snapshot ||
      typeof parsed.cachedAtMs !== 'number' ||
      Date.now() - parsed.cachedAtMs > FX_CACHE_TTL_MS
    ) {
      return null;
    }
    return parsed.snapshot;
  } catch {
    return null;
  }
}

export function getActiveExchangeRates(): ExchangeRateSnapshot {
  if (inMemoryExchangeRates) return inMemoryExchangeRates;
  const cached = readCachedExchangeRates();
  if (cached) {
    inMemoryExchangeRates = cached;
    return cached;
  }
  return DEFAULT_EXCHANGE_RATES;
}

/**
 * Fetches latest European Central Bank reference rates via the free, open-source
 * Frankfurter API (no API key required, MIT-licensed ECB data), caches them for 12h,
 * and falls back cleanly to DEFAULT_EXCHANGE_RATES when offline.
 */
export async function refreshLiveExchangeRates(
  fetchImpl: typeof fetch = fetch
): Promise<ExchangeRateSnapshot> {
  const cached = readCachedExchangeRates();
  if (cached) {
    inMemoryExchangeRates = cached;
    return cached;
  }

  try {
    const res = await fetchImpl(FRANKFURTER_LATEST_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return DEFAULT_EXCHANGE_RATES;
    const data = (await res.json()) as {
      date?: string;
      rates?: Partial<Record<CurrencyCode, number>>;
    };
    const r = data?.rates;
    if (
      !r ||
      !Number.isFinite(r.USD) ||
      !Number.isFinite(r.GBP) ||
      !Number.isFinite(r.EUR) ||
      !Number.isFinite(r.CAD) ||
      !Number.isFinite(r.AUD) ||
      (r.USD as number) <= 0
    ) {
      return DEFAULT_EXCHANGE_RATES;
    }

    const rateDate = data.date || new Date().toISOString().slice(0, 10);
    const snapshot: ExchangeRateSnapshot = {
      base: 'ZAR',
      zarPerUnit: {
        ZAR: 1,
        USD: 1 / (r.USD as number),
        GBP: 1 / (r.GBP as number),
        EUR: 1 / (r.EUR as number),
        CAD: 1 / (r.CAD as number),
        AUD: 1 / (r.AUD as number),
      },
      rateTimestampIso: `${rateDate}T00:00:00Z`,
      disclaimer: `Approximate conversion using ECB reference rates via Frankfurter (${rateDate}). Original listing amount and currency always take precedence.`,
    };

    inMemoryExchangeRates = snapshot;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(
          FX_CACHE_KEY,
          JSON.stringify({ cachedAtMs: Date.now(), snapshot })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    return snapshot;
  } catch {
    return DEFAULT_EXCHANGE_RATES;
  }
}

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  ZAR: 'R',
  USD: '$',
  GBP: '£',
  EUR: '€',
  CAD: 'CA$',
  AUD: 'A$',
};

export const INTERVAL_LABELS: Record<CompensationInterval, string> = {
  hourly: '/hr',
  weekly: '/wk',
  monthly: '/mo',
  annual: '/yr',
  'once-off': ' (once-off)',
};

const HOURS_PER_YEAR = 2080; // 40 hrs/week * 52 weeks
const WEEKS_PER_YEAR = 52;
const MONTHS_PER_YEAR = 12;

export function formatCurrencyAmount(amount: number, currency: CurrencyCode): string {
  const symbol = CURRENCY_SYMBOLS[currency];
  const rounded = Math.round(amount);
  const formatted = rounded.toLocaleString('en-US');
  return `${symbol}${formatted}`;
}

/**
 * Annualises an amount from hourly/weekly/monthly/annual intervals.
 * Once-off awards (bursaries, grants, fixed freelance milestones) are NOT multiplied into annual salaries
 * and return null for annualisation to avoid inflating compensation comparisons.
 */
export function annualiseAmount(
  amount: number | null,
  interval: CompensationInterval | null
): number | null {
  if (amount === null || !Number.isFinite(amount) || interval === null) {
    return null;
  }
  switch (interval) {
    case 'hourly':
      return Math.round(amount * HOURS_PER_YEAR);
    case 'weekly':
      return Math.round(amount * WEEKS_PER_YEAR);
    case 'monthly':
      return Math.round(amount * MONTHS_PER_YEAR);
    case 'annual':
      return Math.round(amount);
    case 'once-off':
      return null;
  }
}

/**
 * Converts an amount from one supported currency to another using the rate snapshot.
 */
export function convertCurrencyAmount(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRateSnapshot = DEFAULT_EXCHANGE_RATES
): number {
  if (fromCurrency === toCurrency) return amount;
  const fromToZar = rates.zarPerUnit[fromCurrency];
  const toToZar = rates.zarPerUnit[toCurrency];
  const amountInZar = amount * fromToZar;
  return amountInZar / toToZar;
}

/**
 * Returns the exchange multiplier: how many units of targetCurrency equal 1 unit of sourceCurrency.
 */
export function getCrossRate(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRateSnapshot = DEFAULT_EXCHANGE_RATES
): number {
  if (fromCurrency === toCurrency) return 1;
  return rates.zarPerUnit[fromCurrency] / rates.zarPerUnit[toCurrency];
}

/**
 * Always preserves the original listing amount, currency, and interval.
 * Never fabricates numbers when compensation is undisclosed.
 */
export function formatOriginalCompensation(comp: CompensationData): string {
  if (!comp.isDisclosed && comp.rawText) {
    return comp.rawText;
  }
  if (comp.minAmount === null && comp.maxAmount === null) {
    return comp.rawText?.trim() ? comp.rawText.trim() : 'Compensation undisclosed';
  }

  const currency = comp.currency;
  const suffix = comp.interval ? INTERVAL_LABELS[comp.interval] : '';

  const fmt = (n: number) =>
    currency ? formatCurrencyAmount(n, currency) : n.toLocaleString('en-US');

  if (comp.minAmount !== null && comp.maxAmount !== null) {
    if (comp.minAmount === comp.maxAmount) {
      return `${fmt(comp.minAmount)}${suffix}`;
    }
    return `${fmt(comp.minAmount)} – ${fmt(comp.maxAmount)}${suffix}`;
  }

  if (comp.minAmount !== null) {
    return `From ${fmt(comp.minAmount)}${suffix}`;
  }

  return `Up to ${fmt(comp.maxAmount as number)}${suffix}`;
}

/**
 * Produces a transparent conversion to the user's target currency (e.g. ZAR),
 * keeping original numbers untouched and attaching rate timestamp + disclaimer.
 */
export function buildCompensationConversion(
  comp: CompensationData,
  targetCurrency: CurrencyCode,
  rates: ExchangeRateSnapshot = getActiveExchangeRates()
): CurrencyConversion {
  if (comp.currency === null || (comp.minAmount === null && comp.maxAmount === null)) {
    return {
      targetCurrency,
      minConverted: null,
      maxConverted: null,
      annualisedOriginalMin: null,
      annualisedOriginalMax: null,
      annualisedTargetMin: null,
      annualisedTargetMax: null,
      exchangeRateUsed: null,
      rateTimestampIso: rates.rateTimestampIso,
      isApproximate: false,
      disclaimer: 'Compensation amount or currency not disclosed by the source.',
    };
  }

  const rate = getCrossRate(comp.currency, targetCurrency, rates);
  const minConverted =
    comp.minAmount !== null ? Math.round(comp.minAmount * rate) : null;
  const maxConverted =
    comp.maxAmount !== null ? Math.round(comp.maxAmount * rate) : null;

  const annualisedOriginalMin = annualiseAmount(comp.minAmount, comp.interval);
  const annualisedOriginalMax = annualiseAmount(comp.maxAmount, comp.interval);

  const annualisedTargetMin =
    annualisedOriginalMin !== null ? Math.round(annualisedOriginalMin * rate) : null;
  const annualisedTargetMax =
    annualisedOriginalMax !== null ? Math.round(annualisedOriginalMax * rate) : null;

  const isSameCurrency = comp.currency === targetCurrency;

  return {
    targetCurrency,
    minConverted,
    maxConverted,
    annualisedOriginalMin,
    annualisedOriginalMax,
    annualisedTargetMin,
    annualisedTargetMax,
    exchangeRateUsed: Number(rate.toFixed(4)),
    rateTimestampIso: rates.rateTimestampIso,
    isApproximate: !isSameCurrency,
    disclaimer: isSameCurrency
      ? `Listed directly in ${targetCurrency}.`
      : `${rates.disclaimer} (1 ${comp.currency} ≈ ${rate.toFixed(2)} ${targetCurrency})`,
  };
}

export interface FormattedCompensationSummary {
  originalText: string;
  convertedText: string | null;
  annualisedTargetText: string | null;
  disclaimer: string | null;
}

export function formatCompensationWithConversion(
  comp: CompensationData,
  targetCurrency: CurrencyCode,
  rates: ExchangeRateSnapshot = getActiveExchangeRates()
): FormattedCompensationSummary {
  const originalText = formatOriginalCompensation(comp);
  if (comp.currency === null || (comp.minAmount === null && comp.maxAmount === null)) {
    return {
      originalText,
      convertedText: null,
      annualisedTargetText: null,
      disclaimer: null,
    };
  }

  const conv = buildCompensationConversion(comp, targetCurrency, rates);
  const intervalSuffix = comp.interval ? INTERVAL_LABELS[comp.interval] : '';

  let convertedText: string | null = null;
  if (comp.currency !== targetCurrency && (conv.minConverted !== null || conv.maxConverted !== null)) {
    if (conv.minConverted !== null && conv.maxConverted !== null && conv.minConverted !== conv.maxConverted) {
      convertedText = `≈ ${formatCurrencyAmount(conv.minConverted, targetCurrency)} – ${formatCurrencyAmount(conv.maxConverted, targetCurrency)}${intervalSuffix}`;
    } else {
      const val = (conv.minConverted ?? conv.maxConverted) as number;
      convertedText = `≈ ${formatCurrencyAmount(val, targetCurrency)}${intervalSuffix}`;
    }
  }

  let annualisedTargetText: string | null = null;
  if (
    comp.interval &&
    comp.interval !== 'annual' &&
    comp.interval !== 'once-off' &&
    (conv.annualisedTargetMin !== null || conv.annualisedTargetMax !== null)
  ) {
    if (
      conv.annualisedTargetMin !== null &&
      conv.annualisedTargetMax !== null &&
      conv.annualisedTargetMin !== conv.annualisedTargetMax
    ) {
      annualisedTargetText = `≈ ${formatCurrencyAmount(conv.annualisedTargetMin, targetCurrency)} – ${formatCurrencyAmount(conv.annualisedTargetMax, targetCurrency)}/yr annualised`;
    } else {
      const val = (conv.annualisedTargetMin ?? conv.annualisedTargetMax) as number;
      annualisedTargetText = `≈ ${formatCurrencyAmount(val, targetCurrency)}/yr annualised`;
    }
  }

  return {
    originalText,
    convertedText,
    annualisedTargetText,
    disclaimer: conv.disclaimer,
  };
}

/**
 * Safely returns an empty/undisclosed CompensationData object.
 */
export function undisclosedCompensation(rawText: string | null = null): CompensationData {
  return {
    minAmount: null,
    maxAmount: null,
    currency: null,
    interval: null,
    rawText: rawText && rawText.trim() ? rawText.trim() : null,
    isDisclosed: false,
  };
}

export function normalizeCurrencyCode(raw: string | null | undefined): CurrencyCode | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'ZAR' || upper === 'R') return 'ZAR';
  if (upper === 'USD' || upper === '$') return 'USD';
  if (upper === 'GBP' || upper === '£') return 'GBP';
  if (upper === 'EUR' || upper === '€') return 'EUR';
  if (upper === 'CAD' || upper === 'CA$') return 'CAD';
  if (upper === 'AUD' || upper === 'A$') return 'AUD';
  return null;
}

export function normalizeCompensationInterval(
  raw: string | null | undefined
): CompensationInterval | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower.includes('hour') || lower === 'hr' || lower === '/hr') return 'hourly';
  if (lower.includes('week') || lower === 'wk' || lower === '/wk') return 'weekly';
  if (lower.includes('month') || lower === 'mo' || lower === '/mo') return 'monthly';
  if (
    lower.includes('year') ||
    lower.includes('annual') ||
    lower === 'yr' ||
    lower === '/yr' ||
    lower === 'pa' ||
    lower === 'p.a.'
  ) {
    return 'annual';
  }
  if (lower.includes('once') || lower.includes('stipend-once') || lower.includes('fixed')) {
    return 'once-off';
  }
  return null;
}

/**
 * Parses unstructured compensation strings (e.g. "$90k - $120k / year", "R25,000/month", "€45/hr")
 * into structured CompensationData without ever inventing missing figures.
 */
export function parseCompensationText(raw: string | null | undefined): CompensationData {
  if (!raw || !raw.trim()) {
    return undisclosedCompensation(null);
  }

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  let currency: CurrencyCode | null = null;
  if (lower.includes('zar') || /(^|\s)r\s*\d/.test(lower)) currency = 'ZAR';
  else if (lower.includes('cad') || lower.includes('ca$') || lower.includes('c$')) currency = 'CAD';
  else if (lower.includes('aud') || lower.includes('a$')) currency = 'AUD';
  else if (lower.includes('gbp') || trimmed.includes('£')) currency = 'GBP';
  else if (lower.includes('eur') || trimmed.includes('€')) currency = 'EUR';
  else if (lower.includes('usd') || trimmed.includes('$')) currency = 'USD';

  let interval: CompensationInterval | null = normalizeCompensationInterval(trimmed);

  // Extract numbers like 90k, 120,000, 45.50
  const numberMatches = Array.from(
    trimmed.matchAll(/(\d[\d,.]*)\s*(k)?/gi)
  ).map((m) => {
    const numStr = m[1].replace(/,/g, '');
    const parsed = Number.parseFloat(numStr);
    if (!Number.isFinite(parsed)) return null;
    const isK = Boolean(m[2]);
    return isK ? parsed * 1000 : parsed;
  }).filter((n): n is number => n !== null && n > 0);

  if (numberMatches.length === 0 || currency === null) {
    return undisclosedCompensation(trimmed);
  }

  const minAmount = numberMatches[0];
  const maxAmount = numberMatches.length > 1 ? Math.max(minAmount, numberMatches[1]) : minAmount;

  // Infer interval only from unambiguous cues if not explicitly tagged
  if (interval === null) {
    if (/\/h(r|our)?\b|\bper hour\b|\bhourly\b/i.test(trimmed)) interval = 'hourly';
    else if (/\/w(k|eek)?\b|\bper week\b|\bweekly\b/i.test(trimmed)) interval = 'weekly';
    else if (/\/m(o|onth)?\b|\bper month\b|\bmonthly\b|\bp\.m\./i.test(trimmed)) interval = 'monthly';
    else if (/\/y(r|ear)?\b|\bper year\b|\bannually\b|\bannual\b|\bp\.a\./i.test(trimmed)) interval = 'annual';
    else if (minAmount >= 20000 && currency !== 'ZAR') interval = 'annual';
    else if (minAmount >= 150000 && currency === 'ZAR') interval = 'annual';
    else interval = null;
  }

  return {
    minAmount,
    maxAmount,
    currency,
    interval,
    rawText: trimmed,
    isDisclosed: true,
  };
}
