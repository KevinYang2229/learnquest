import type { PaymentProvider } from '@learnquest/contracts';
import { z } from 'zod';
import type { BillingEvent } from '../../db/ports';

/** The raw webhook as it arrives: body text exactly as sent, and the signature header. */
export interface WebhookDelivery {
  body: string;
  signature: string;
}

export type VerifyResult = BillingEvent | 'bad_signature' | 'bad_payload';

/**
 * A payment provider behind the API (ADR-026). Only the sandbox exists in P0; a real provider
 * implements the same verify/checkoutUrl and calls its own API to cancel.
 */
export interface PaymentGateway {
  readonly provider: PaymentProvider;
  /** Header carrying the signature of POST /billing/webhook. */
  readonly signatureHeader: string;
  checkoutUrl: (checkoutId: string) => string;
  verify: (delivery: WebhookDelivery, now: Date) => Promise<VerifyResult>;
}

/**
 * Built-in sandbox provider: stands in for a hosted payment page and the provider's webhook.
 * It signs its events with PAYMENT_WEBHOOK_SECRET exactly like an external provider would, and
 * the API verifies them on the same path as POST /billing/webhook. Nothing is ever charged.
 */
export interface SandboxGateway extends PaymentGateway {
  readonly provider: 'sandbox';
  /** The provider-side result of the sandbox payment page. */
  checkoutResult: (
    checkoutId: string,
    result: 'paid' | 'failed',
    now: Date,
  ) => Promise<WebhookDelivery>;
  /** The provider-side confirmation of a cancellation request. */
  cancellation: (externalId: string, now: Date) => Promise<WebhookDelivery>;
  /** Signs any sandbox event (tests send renewals, expiries, refunds and replays). */
  sign: (event: SandboxEvent, now: Date) => Promise<WebhookDelivery>;
}

export const SANDBOX_SIGNATURE_HEADER = 'LearnQuest-Sandbox-Signature';
/** Signed deliveries older or newer than this are rejected (replay protection). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;
/** A sandbox subscription period. */
export const SANDBOX_PERIOD_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const sandboxEventSchema = z.strictObject({
  id: z.string().min(1).max(100),
  created: z.iso.datetime(),
  type: z.enum([
    'checkout.completed',
    'checkout.failed',
    'subscription.renewed',
    'subscription.canceled',
    'subscription.expired',
    'subscription.refunded',
  ]),
  data: z.strictObject({
    checkoutId: z.uuid().optional(),
    subscriptionId: z.string().min(1).max(100).optional(),
    periodEnd: z.iso.datetime().optional(),
  }),
});
export type SandboxEvent = z.infer<typeof sandboxEventSchema>;

const encoder = new TextEncoder();

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^(?:[0-9a-f]{2})+$/.test(text)) return null;
  const bytes = new Uint8Array(new ArrayBuffer(text.length / 2));
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Translates a verified sandbox event into the provider-neutral BillingEvent. */
function toBillingEvent(event: SandboxEvent): BillingEvent | null {
  const base = { provider: 'sandbox' as const, eventId: event.id, occurredAt: event.created };
  const { checkoutId, subscriptionId, periodEnd } = event.data;
  switch (event.type) {
    case 'checkout.completed':
      return checkoutId && subscriptionId && periodEnd
        ? { ...base, type: event.type, checkoutId, externalId: subscriptionId, periodEnd }
        : null;
    case 'checkout.failed':
      return checkoutId ? { ...base, type: event.type, checkoutId } : null;
    case 'subscription.renewed':
      return subscriptionId && periodEnd
        ? { ...base, type: event.type, externalId: subscriptionId, periodEnd }
        : null;
    case 'subscription.canceled':
    case 'subscription.expired':
    case 'subscription.refunded':
      return subscriptionId ? { ...base, type: event.type, externalId: subscriptionId } : null;
  }
}

export async function createSandboxGateway(
  secret: string,
  newId: () => string = () => crypto.randomUUID(),
): Promise<SandboxGateway> {
  if (encoder.encode(secret).byteLength < 32) {
    throw new Error('PAYMENT_WEBHOOK_SECRET must be at least 32 bytes');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

  async function sign(event: SandboxEvent, now: Date): Promise<WebhookDelivery> {
    const body = JSON.stringify(event);
    const t = Math.floor(now.getTime() / 1000);
    const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`${t}.${body}`));
    return { body, signature: `t=${t},v1=${hex(mac)}` };
  }

  return {
    provider: 'sandbox',
    signatureHeader: SANDBOX_SIGNATURE_HEADER,
    checkoutUrl: (checkoutId) => `/parent/billing/sandbox/${checkoutId}`,
    sign,
    checkoutResult(checkoutId, result, now) {
      return sign(
        result === 'paid'
          ? {
              id: `evt_${newId()}`,
              created: now.toISOString(),
              type: 'checkout.completed',
              data: {
                checkoutId,
                subscriptionId: `sub_${newId()}`,
                periodEnd: new Date(now.getTime() + SANDBOX_PERIOD_DAYS * DAY_MS).toISOString(),
              },
            }
          : {
              id: `evt_${newId()}`,
              created: now.toISOString(),
              type: 'checkout.failed',
              data: { checkoutId },
            },
        now,
      );
    },
    cancellation(externalId, now) {
      return sign(
        {
          id: `evt_${newId()}`,
          created: now.toISOString(),
          type: 'subscription.canceled',
          data: { subscriptionId: externalId },
        },
        now,
      );
    },
    async verify({ body, signature }, now) {
      const parts = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(signature);
      const mac = parts?.[2] ? fromHex(parts[2]) : null;
      if (!parts?.[1] || !mac) return 'bad_signature';
      const t = Number(parts[1]);
      if (Math.abs(now.getTime() / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return 'bad_signature';
      // Constant-time comparison inside Web Crypto.
      const valid = await crypto.subtle.verify('HMAC', key, mac, encoder.encode(`${t}.${body}`));
      if (!valid) return 'bad_signature';
      let raw: unknown;
      try {
        raw = JSON.parse(body);
      } catch {
        return 'bad_payload';
      }
      const parsed = sandboxEventSchema.safeParse(raw);
      if (!parsed.success) return 'bad_payload';
      return toBillingEvent(parsed.data) ?? 'bad_payload';
    },
  };
}
