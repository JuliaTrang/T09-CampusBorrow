import { describe, expect, it } from '@jest/globals';
import { collectBeforePreview, shortId, show, toIso, toUtc7Input } from './api';

describe('UTC+7 time helpers (G02)', () => {
  it('reads a datetime-local value as UTC+7', () => {
    expect(toIso('2026-12-14T08:00')).toBe('2026-12-14T01:00:00.000Z');
  });

  it('keeps an explicit offset and rejects bad input', () => {
    expect(toIso('2026-12-14T08:00Z')).toBe('2026-12-14T08:00:00.000Z');
    expect(toIso('')).toBe('');
    expect(toIso('not a date')).toBe('');
  });

  it('turns an instant back into a UTC+7 input value', () => {
    expect(toUtc7Input('2026-12-14T01:00:00.000Z')).toBe('2026-12-14T08:00');
    expect(toUtc7Input('2026-12-31T20:30:00.000Z')).toBe('2027-01-01T03:30');
    expect(toUtc7Input('nope')).toBe('');
  });

  it('shows an instant in UTC+7, en-GB style', () => {
    expect(show('2026-12-14T01:00:00.000Z')).toBe('14 Dec 2026, 08:00');
    expect(show(null)).toBe('–');
    expect(show('nope')).toBe('–');
  });
});

describe('collectBeforePreview (S05-07)', () => {
  const returnDue = '2026-12-16T11:00:00.000Z';

  it('is pickup + 24 h when that comes first', () => {
    expect(collectBeforePreview('2026-12-14T08:00', returnDue)).toBe(
      '2026-12-15T01:00:00.000Z',
    );
  });

  it('is the return deadline when that comes first', () => {
    expect(collectBeforePreview('2026-12-16T08:00', returnDue)).toBe(returnDue);
  });

  it('is the shared value when both are equal', () => {
    // 15 Dec 18:00 UTC+7 + 24 h = 16 Dec 11:00 UTC = the return deadline.
    expect(collectBeforePreview('2026-12-15T18:00', returnDue)).toBe(returnDue);
  });

  it('is null for an empty pickup', () => {
    expect(collectBeforePreview('', returnDue)).toBeNull();
  });
});

describe('shortId', () => {
  it('keeps short ids and shortens long ones', () => {
    expect(shortId('abc')).toBe('abc');
    expect(shortId('017a6c24-effc-40e7-adef-c2576d1a1f4d')).toBe('017a…1f4d');
  });
});
