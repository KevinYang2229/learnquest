import { apiErrorSchema, type ApiErrorCode } from '@learnquest/contracts';
import { z } from 'zod';

/** A failed API call: the server's error code, or network / bad_response on the client side. */
export class ApiFailure extends Error {
  constructor(
    readonly code: ApiErrorCode | 'network' | 'bad_response',
    readonly status: number,
  ) {
    super(`API ${code} (${status})`);
  }

  /** Token missing or expired: the child must go back to the parent entry (USER-FLOW). */
  get unauthenticated(): boolean {
    return this.status === 401;
  }
}

const baseUrlSchema = z.url({ protocol: /^https?$/ });

/**
 * Edge API base URL (…/functions/v1/api/v1): VITE_API_BASE_URL, otherwise derived from the
 * public Supabase URL. null when neither is configured.
 */
export function apiBaseUrl(): string | null {
  const explicit = baseUrlSchema.safeParse(import.meta.env.VITE_API_BASE_URL);
  if (explicit.success) return explicit.data.replace(/\/$/, '');
  const supabase = baseUrlSchema.safeParse(import.meta.env.VITE_SUPABASE_URL);
  return supabase.success ? `${supabase.data.replace(/\/$/, '')}/functions/v1/api/v1` : null;
}

export interface ApiRequest {
  token: string;
  body?: unknown;
}

export interface ApiClient {
  request: <T>(
    method: 'GET' | 'POST',
    path: string,
    schema: z.ZodType<T>,
    init: ApiRequest,
  ) => Promise<T>;
}

/** JSON over fetch; every response is validated against its contract before use. */
export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = fetch): ApiClient {
  return {
    async request(method, path, schema, { token, body }) {
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      } catch {
        throw new ApiFailure('network', 0);
      }
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = apiErrorSchema.safeParse(payload);
        throw new ApiFailure(error.success ? error.data.code : 'bad_response', response.status);
      }
      const parsed = schema.safeParse(payload);
      if (!parsed.success) throw new ApiFailure('bad_response', response.status);
      return parsed.data;
    },
  };
}
