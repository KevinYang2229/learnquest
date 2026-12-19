import { z } from 'zod';
import {
  createAdminStore,
  createApi,
  createBillingStore,
  createChildTokens,
  createParentGateway,
  createPinStore,
  createPlayStore,
  createSandboxGateway,
  type BillingDeps,
} from '../_shared/index';

// SUPABASE_* are injected by the platform; CHILD_TOKEN_SIGNING_KEY and ALLOWED_ORIGINS are
// function secrets (BACKEND-ARCHITECTURE). Values are never logged; only missing names are.
const envSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  CHILD_TOKEN_SIGNING_KEY: z.string().min(32),
  ALLOWED_ORIGINS: z.string().default(''),
});

// Billing (T12, ADR-026) is optional: without both values only /billing/* answers "not
// configured". BILLING_PROVIDER accepts only the sandbox; there is no real-charge provider.
const billingEnvSchema = z.object({
  PAYMENT_WEBHOOK_SECRET: z.string().min(32),
  BILLING_PROVIDER: z.literal('sandbox'),
});
const billingEnv = billingEnvSchema.safeParse({
  PAYMENT_WEBHOOK_SECRET: Deno.env.get('PAYMENT_WEBHOOK_SECRET'),
  BILLING_PROVIDER: Deno.env.get('BILLING_PROVIDER'),
});

const env = envSchema.safeParse({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  CHILD_TOKEN_SIGNING_KEY: Deno.env.get('CHILD_TOKEN_SIGNING_KEY'),
  ALLOWED_ORIGINS: Deno.env.get('ALLOWED_ORIGINS'),
});

async function handler(): Promise<(request: Request) => Promise<Response>> {
  if (!env.success) {
    const missing = env.error.issues.map((i) => i.path.join('.')).join(', ');
    console.error(JSON.stringify({ level: 'error', msg: 'invalid function env', missing }));
    return () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            code: 'internal',
            message: 'Service is not configured',
            requestId: 'n/a',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      );
  }
  const { data } = env;
  let billing: BillingDeps | undefined;
  if (billingEnv.success) {
    billing = {
      store: createBillingStore(data.SUPABASE_URL, data.SUPABASE_SERVICE_ROLE_KEY),
      gateway: await createSandboxGateway(billingEnv.data.PAYMENT_WEBHOOK_SECRET),
    };
  } else {
    console.warn(JSON.stringify({ level: 'warn', msg: 'billing not configured' }));
  }
  return createApi({
    parents: createParentGateway(data.SUPABASE_URL, data.SUPABASE_ANON_KEY),
    store: createPlayStore(data.SUPABASE_URL, data.SUPABASE_SERVICE_ROLE_KEY),
    admin: createAdminStore(data.SUPABASE_URL, data.SUPABASE_SERVICE_ROLE_KEY),
    ...(billing ? { billing } : {}),
    pins: createPinStore(data.SUPABASE_URL, data.SUPABASE_SERVICE_ROLE_KEY),
    tokens: await createChildTokens(data.CHILD_TOKEN_SIGNING_KEY),
    allowedOrigins: data.ALLOWED_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    log: (entry) => console.log(JSON.stringify(entry)),
  });
}

const serve = await handler();
Deno.serve(serve);
