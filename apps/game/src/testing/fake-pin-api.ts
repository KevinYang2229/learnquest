import { PARENT_PIN_MAX_ATTEMPTS } from '@learnquest/contracts';
import type { PinApi } from '@/features/parent/api/parent-pin';
import { ApiFailure } from '@/services/api/client';

/** In-memory PinApi with the server's rules (tests only). */
export class FakePinApi implements PinApi {
  pin: string | null;
  failures = 0;
  lockedUntil: string | null = null;
  /** The parent signed in recently enough to change an existing PIN. */
  freshSignIn = false;
  readonly calls: string[] = [];

  constructor(pin: string | null = null) {
    this.pin = pin;
  }

  status = () => {
    this.calls.push('status');
    return Promise.resolve({ isSet: this.pin !== null, lockedUntil: this.lockedUntil });
  };

  set = (pin: string) => {
    this.calls.push('set');
    if (this.pin !== null && !this.freshSignIn) {
      return Promise.reject(new ApiFailure('reauth_required', 403));
    }
    this.pin = pin;
    this.failures = 0;
    this.lockedUntil = null;
    return Promise.resolve({ isSet: true, lockedUntil: null });
  };

  verify = (pin: string) => {
    this.calls.push('verify');
    if (this.pin === null) return Promise.resolve({ outcome: 'not_set' as const });
    if (this.lockedUntil) {
      return Promise.resolve({ outcome: 'locked' as const, lockedUntil: this.lockedUntil });
    }
    if (pin === this.pin) {
      this.failures = 0;
      return Promise.resolve({ outcome: 'ok' as const });
    }
    this.failures += 1;
    if (this.failures >= PARENT_PIN_MAX_ATTEMPTS) {
      this.failures = 0;
      this.lockedUntil = '2026-12-19T09:15:00.000Z';
      return Promise.resolve({ outcome: 'locked' as const, lockedUntil: this.lockedUntil });
    }
    return Promise.resolve({
      outcome: 'incorrect' as const,
      remainingAttempts: PARENT_PIN_MAX_ATTEMPTS - this.failures,
    });
  };
}
