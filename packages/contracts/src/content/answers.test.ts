import { describe, expect, it } from 'vitest';
import { derivedCompareIndex, derivedOrder } from './answers';

describe('derivedCompareIndex', () => {
  it('finds the unique group with more or fewer objects', () => {
    expect(derivedCompareIndex({ groups: [5, 7, 3], pick: 'more' })).toBe(1);
    expect(derivedCompareIndex({ groups: [5, 7, 3], pick: 'fewer' })).toBe(2);
  });

  it('returns undefined when the extreme is tied', () => {
    expect(derivedCompareIndex({ groups: [7, 7, 3], pick: 'more' })).toBeUndefined();
  });
});

describe('derivedOrder', () => {
  it('orders group indices by quantity', () => {
    expect(derivedOrder({ groups: [3, 1, 2], direction: 'ascending' })).toEqual([1, 2, 0]);
    expect(derivedOrder({ groups: [3, 1, 2], direction: 'descending' })).toEqual([0, 2, 1]);
  });

  it('returns undefined for duplicate quantities', () => {
    expect(derivedOrder({ groups: [3, 3], direction: 'ascending' })).toBeUndefined();
  });
});
