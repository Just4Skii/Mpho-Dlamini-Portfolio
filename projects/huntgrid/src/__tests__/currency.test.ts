import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXCHANGE_RATES,
  annualiseAmount,
  buildCompensationConversion,
  convertCurrencyAmount,
  formatCompensationWithConversion,
  formatOriginalCompensation,
  parseCompensationText,
  undisclosedCompensation,
} from '../services/currency';
import type { CompensationData } from '../types';

describe('currency service', () => {
  it('preserves original amount, currency, and hourly/monthly/annual intervals verbatim', () => {
    const hourlyUsd: CompensationData = {
      minAmount: 12,
      maxAmount: 18,
      currency: 'USD',
      interval: 'hourly',
      rawText: '$12 - $18/hr',
      isDisclosed: true,
    };
    expect(formatOriginalCompensation(hourlyUsd)).toBe('$12 – $18/hr');

    const monthlyEur: CompensationData = {
      minAmount: 3500,
      maxAmount: 3500,
      currency: 'EUR',
      interval: 'monthly',
      rawText: null,
      isDisclosed: true,
    };
    expect(formatOriginalCompensation(monthlyEur)).toBe('€3,500/mo');

    const annualZar: CompensationData = {
      minAmount: 240000,
      maxAmount: 380000,
      currency: 'ZAR',
      interval: 'annual',
      rawText: null,
      isDisclosed: true,
    };
    expect(formatOriginalCompensation(annualZar)).toBe('R240,000 – R380,000/yr');
  });

  it('normalizes hourly, weekly, monthly, and annual intervals while keeping once-off non-annualised', () => {
    expect(annualiseAmount(20, 'hourly')).toBe(20 * 2080);
    expect(annualiseAmount(1000, 'weekly')).toBe(1000 * 52);
    expect(annualiseAmount(2000, 'monthly')).toBe(2000 * 12);
    expect(annualiseAmount(500000, 'annual')).toBe(500000);
    expect(annualiseAmount(150000, 'once-off')).toBeNull();
    expect(annualiseAmount(null, 'annual')).toBeNull();
  });

  it('computes cross-currency conversions with explicit rate timestamp and disclaimer', () => {
    const usdHourly: CompensationData = {
      minAmount: 12,
      maxAmount: 18,
      currency: 'USD',
      interval: 'hourly',
      rawText: '$12 - $18/hr',
      isDisclosed: true,
    };

    const conv = buildCompensationConversion(usdHourly, 'ZAR');
    expect(conv.targetCurrency).toBe('ZAR');
    expect(conv.isApproximate).toBe(true);
    expect(conv.rateTimestampIso).toBe(DEFAULT_EXCHANGE_RATES.rateTimestampIso);
    expect(conv.disclaimer).toContain('2026-12-23');
    expect(conv.disclaimer).toContain('1 USD ≈');
    expect(conv.minConverted).toBe(Math.round(12 * DEFAULT_EXCHANGE_RATES.zarPerUnit.USD));
    expect(conv.maxConverted).toBe(Math.round(18 * DEFAULT_EXCHANGE_RATES.zarPerUnit.USD));
    expect(conv.annualisedOriginalMin).toBe(12 * 2080);
    expect(conv.annualisedTargetMax).toBe(Math.round(18 * 2080 * DEFAULT_EXCHANGE_RATES.zarPerUnit.USD));

    const summary = formatCompensationWithConversion(usdHourly, 'ZAR');
    expect(summary.originalText).toBe('$12 – $18/hr');
    expect(summary.convertedText).toContain('/hr');
    expect(summary.annualisedTargetText).toContain('/yr annualised');
    expect(summary.disclaimer).toContain('timestamped');
  });

  it('does not fabricate conversion numbers when compensation is undisclosed', () => {
    const undisclosed = undisclosedCompensation(null);
    expect(formatOriginalCompensation(undisclosed)).toBe('Compensation undisclosed');

    const conv = buildCompensationConversion(undisclosed, 'ZAR');
    expect(conv.minConverted).toBeNull();
    expect(conv.maxConverted).toBeNull();
    expect(conv.annualisedTargetMin).toBeNull();
    expect(conv.exchangeRateUsed).toBeNull();
    expect(conv.isApproximate).toBe(false);
  });

  it('parses text compensation strings and converts between non-ZAR currencies', () => {
    const parsedUsd = parseCompensationText('$90k - $120k / year');
    expect(parsedUsd.isDisclosed).toBe(true);
    expect(parsedUsd.currency).toBe('USD');
    expect(parsedUsd.interval).toBe('annual');
    expect(parsedUsd.minAmount).toBe(90000);
    expect(parsedUsd.maxAmount).toBe(120000);

    const parsedEur = parseCompensationText('€45/hr');
    expect(parsedEur.currency).toBe('EUR');
    expect(parsedEur.interval).toBe('hourly');
    expect(parsedEur.minAmount).toBe(45);

    const eurToGbp = convertCurrencyAmount(100, 'EUR', 'GBP');
    expect(eurToGbp).toBeCloseTo((100 * DEFAULT_EXCHANGE_RATES.zarPerUnit.EUR) / DEFAULT_EXCHANGE_RATES.zarPerUnit.GBP, 4);
  });
});
