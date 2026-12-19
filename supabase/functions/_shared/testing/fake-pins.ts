import type { PinCheckOutcome, PinStore } from '../db/ports';

interface StoredPin {
  pin: string;
  failedAttempts: number;
  lockedUntil: Date | null;
}

/**
 * In-memory PinStore with the rules of verify_family_pin (tests only; the database keeps a bcrypt
 * hash, never the PIN).
 */
export class FakePinStore implements PinStore {
  readonly pins = new Map<string, StoredPin>();

  status: PinStore['status'] = (familyId, now) => {
    const row = this.pins.get(familyId);
    const locked = row?.lockedUntil && row.lockedUntil > now ? row.lockedUntil : null;
    return Promise.resolve({
      isSet: row !== undefined,
      lockedUntil: locked?.toISOString() ?? null,
    });
  };

  set: PinStore['set'] = (familyId, pin, replace) => {
    if (this.pins.has(familyId) && !replace) return Promise.resolve('exists');
    this.pins.set(familyId, { pin, failedAttempts: 0, lockedUntil: null });
    return Promise.resolve('set');
  };

  verify: PinStore['verify'] = (familyId, pin, now, { maxAttempts, lockSeconds }) => {
    const row = this.pins.get(familyId);
    let result: PinCheckOutcome;
    if (!row) {
      result = { outcome: 'not_set' };
    } else if (row.lockedUntil && row.lockedUntil > now) {
      result = { outcome: 'locked', lockedUntil: row.lockedUntil.toISOString() };
    } else if (row.pin === pin) {
      row.failedAttempts = 0;
      row.lockedUntil = null;
      result = { outcome: 'ok' };
    } else if (row.failedAttempts + 1 >= maxAttempts) {
      row.failedAttempts = 0;
      row.lockedUntil = new Date(now.getTime() + lockSeconds * 1000);
      result = { outcome: 'locked', lockedUntil: row.lockedUntil.toISOString() };
    } else {
      row.failedAttempts += 1;
      row.lockedUntil = null;
      result = { outcome: 'incorrect', remainingAttempts: maxAttempts - row.failedAttempts };
    }
    return Promise.resolve(result);
  };
}
