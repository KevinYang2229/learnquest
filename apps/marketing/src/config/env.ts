import { z } from 'zod';

/** Public build-time settings, validated once so a missing value fails the build, not the page. */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_GAME_URL: z.url({ protocol: /^https?$/ }),
});

const parsed = publicEnvSchema.safeParse({
  // Must be referenced literally so Next can inline NEXT_PUBLIC_ values.
  NEXT_PUBLIC_GAME_URL: process.env.NEXT_PUBLIC_GAME_URL,
});

if (!parsed.success) {
  throw new Error(
    `Invalid public env: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')} (see apps/marketing/.env.example)`,
  );
}

export const publicEnv = parsed.data;

/** Absolute URL of the guest demo in the game app. */
export const demoUrl = new URL('/demo', publicEnv.NEXT_PUBLIC_GAME_URL).toString();
