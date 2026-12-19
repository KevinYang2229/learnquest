import { levelListResponseSchema } from '@learnquest/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure, apiBaseUrl, createApiClient } from './client';

const BASE = 'https://edge.test/functions/v1/api/v1';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createApiClient', () => {
  it('sends the bearer token and JSON body, and validates the response', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(json(200, { levels: [], totalStars: 3 })),
    );
    const client = createApiClient(BASE, fetchImpl);
    const result = await client.request('POST', '/levels', levelListResponseSchema, {
      token: 'tok',
      body: { a: 1 },
    });
    expect(result.totalStars).toBe(3);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/levels`);
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer tok',
      'Content-Type': 'application/json',
    });
    expect(init?.body).toBe('{"a":1}');
  });

  it('maps an ApiError body to its code and status', async () => {
    const client = createApiClient(BASE, () =>
      Promise.resolve(json(401, { code: 'unauthenticated', message: 'x', requestId: 'r' })),
    );
    const failure = await client
      .request('GET', '/levels', levelListResponseSchema, { token: 't' })
      .catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiFailure);
    expect(failure).toMatchObject({ code: 'unauthenticated', status: 401, unauthenticated: true });
  });

  it('a network error is retryable; an unexpected body is bad_response', async () => {
    const offline = createApiClient(BASE, () => Promise.reject(new TypeError('offline')));
    await expect(
      offline.request('GET', '/levels', levelListResponseSchema, { token: 't' }),
    ).rejects.toMatchObject({ code: 'network', status: 0 });

    const odd = createApiClient(BASE, () => Promise.resolve(json(200, { levels: 'nope' })));
    await expect(
      odd.request('GET', '/levels', levelListResponseSchema, { token: 't' }),
    ).rejects.toMatchObject({ code: 'bad_response' });
  });
});

describe('apiBaseUrl', () => {
  it('prefers VITE_API_BASE_URL, otherwise derives it from the Supabase URL', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co/');
    expect(apiBaseUrl()).toBe('https://abc.supabase.co/functions/v1/api/v1');
    vi.stubEnv('VITE_API_BASE_URL', 'http://127.0.0.1:54321/functions/v1/api/v1/');
    expect(apiBaseUrl()).toBe('http://127.0.0.1:54321/functions/v1/api/v1');
  });

  it('is null when nothing is configured', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    expect(apiBaseUrl()).toBeNull();
  });
});
