import type {
  ApplyEventOutcome,
  BillingEvent,
  BillingStore,
  CheckoutRow,
  SubscriptionRow,
} from '../db/ports';
import type { FakeStore } from './fakes';

interface StoredSubscription extends SubscriptionRow {
  familyId: string;
  lastEventAt: string;
}

/** In-memory billing with the rules of billing_apply_event (tests only). */
export class FakeBillingStore implements BillingStore {
  checkouts = new Map<string, CheckoutRow>();
  subscriptions: StoredSubscription[] = [];
  /** Processed events by provider:eventId, with the recorded outcome. */
  events = new Map<string, ApplyEventOutcome>();

  constructor(private readonly store: FakeStore) {
    store.premiumOf = (familyId) =>
      this.subscriptions.some(
        (s) =>
          s.familyId === familyId &&
          s.status === 'active' &&
          Date.parse(s.currentPeriodEnd) > store.clock().getTime(),
      );
  }

  createCheckout: BillingStore['createCheckout'] = (input) => {
    const checkoutId = crypto.randomUUID();
    this.checkouts.set(checkoutId, {
      checkoutId,
      familyId: input.familyId,
      provider: input.provider,
      planId: input.planId,
      status: 'open',
      expiresAt: input.expiresAt,
    });
    return Promise.resolve({ checkoutId });
  };

  findCheckout = (checkoutId: string) => Promise.resolve(this.checkouts.get(checkoutId) ?? null);

  latestSubscription = (familyId: string) => {
    const own = this.subscriptions.filter((s) => s.familyId === familyId);
    const row = own.find((s) => s.status === 'active') ?? own.at(-1) ?? null;
    return Promise.resolve(row && this.public(row));
  };

  private public(row: StoredSubscription): SubscriptionRow {
    return {
      provider: row.provider,
      externalId: row.externalId,
      planId: row.planId,
      status: row.status,
      currentPeriodEnd: row.currentPeriodEnd,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    };
  }

  applyEvent = (event: BillingEvent): Promise<ApplyEventOutcome> => {
    const key = `${event.provider}:${event.eventId}`;
    if (this.events.has(key)) return Promise.resolve('duplicate');
    const outcome = this.apply(event);
    if (outcome !== 'unknown_subscription') this.events.set(key, outcome);
    return Promise.resolve(outcome);
  };

  private apply(event: BillingEvent): ApplyEventOutcome {
    switch (event.type) {
      case 'checkout.completed': {
        const checkout = this.checkouts.get(event.checkoutId);
        if (!checkout || checkout.status !== 'open') return 'ignored';
        // A period that ended without an expiry event no longer counts as active.
        for (const s of this.subscriptions) {
          if (s.familyId === checkout.familyId && s.status === 'active') {
            if (Date.parse(s.currentPeriodEnd) <= Date.parse(event.occurredAt))
              s.status = 'expired';
          }
        }
        checkout.status = 'completed';
        if (
          this.subscriptions.some((s) => s.familyId === checkout.familyId && s.status === 'active')
        ) {
          return 'already_subscribed';
        }
        if (this.subscriptions.some((s) => s.externalId === event.externalId)) return 'ignored';
        this.subscriptions.push({
          familyId: checkout.familyId,
          provider: event.provider,
          externalId: event.externalId,
          planId: checkout.planId,
          status: 'active',
          currentPeriodEnd: event.periodEnd,
          cancelAtPeriodEnd: false,
          lastEventAt: event.occurredAt,
        });
        return 'applied';
      }
      case 'checkout.failed': {
        const checkout = this.checkouts.get(event.checkoutId);
        if (!checkout || checkout.status !== 'open') return 'ignored';
        checkout.status = 'failed';
        return 'applied';
      }
      default: {
        const sub = this.subscriptions.find(
          (s) => s.provider === event.provider && s.externalId === event.externalId,
        );
        if (!sub) return 'unknown_subscription';
        if (Date.parse(event.occurredAt) < Date.parse(sub.lastEventAt)) return 'stale';
        if (sub.status !== 'active') return 'ignored';
        switch (event.type) {
          case 'subscription.renewed':
            if (Date.parse(event.periodEnd) > Date.parse(sub.currentPeriodEnd)) {
              sub.currentPeriodEnd = event.periodEnd;
            }
            break;
          case 'subscription.canceled':
            sub.cancelAtPeriodEnd = true;
            break;
          case 'subscription.expired':
            sub.status = 'expired';
            break;
          case 'subscription.refunded':
            sub.status = 'refunded';
            break;
        }
        sub.lastEventAt = event.occurredAt;
        return 'applied';
      }
    }
  }
}
