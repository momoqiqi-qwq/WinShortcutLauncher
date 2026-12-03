import { describe, expect, it } from 'vitest';
import { landingRetryDelay, LANDING_MAX_ATTEMPTS } from '../linkDropRetry';

describe('landingRetryDelay', () => {
  it('第一次失败等 1.5s，之后越来越久', () => {
    expect(landingRetryDelay(0)).toBe(0);
    expect(landingRetryDelay(1)).toBe(1500);
    expect(landingRetryDelay(2)).toBe(5000);
    expect(landingRetryDelay(3)).toBe(15000);
    expect(landingRetryDelay(4)).toBe(45000);
  });

  it('用完额度就放弃', () => {
    expect(LANDING_MAX_ATTEMPTS).toBe(5);
    expect(landingRetryDelay(5)).toBeNull();
    expect(landingRetryDelay(99)).toBeNull();
  });
});
