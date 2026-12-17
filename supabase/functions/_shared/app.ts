import { z } from 'zod';
import { bearerToken } from './auth/bearer';
import type { ChildClaims, ChildTokens } from './auth/child-token';
import type { ParentGateway, PlayStore } from './db/ports';
import { HttpError } from './http/errors';
import { listLevels } from './modules/content/service';
import { createChild, issueChildSession } from './modules/families/service';
import { requestHint, submitAttempt } from './modules/learning/service';
import { childReport } from './modules/reports/service';
import { completeSession, createSession } from './modules/sessions/service';

export interface ApiDeps {
  parents: ParentGateway;
  store: PlayStore;
  tokens: ChildTokens;
  /** CORS allowlist (ALLOWED_ORIGINS). */
  allowedOrigins: readonly string[];
  newId?: () => string;
  now?: () => Date;
  /** Structured log without tokens, bodies or child answers (SECURITY-PRIVACY). */
  log?: (entry: { requestId: string; route: string; status: number; code?: string }) => void;
}

type Route =
  | { name: 'children' | 'child-sessions' | 'levels' | 'sessions' }
  | { name: 'attempts' | 'hints' | 'complete'; sessionId: string }
  | { name: 'report'; childId: string };

const idSchema = z.uuid();

/** Maps "/functions/v1/api/v1/..." or "/v1/..." to a route; unknown paths are 404. */
function matchRoute(method: string, pathname: string): Route | null {
  const index = pathname.indexOf('/v1/', pathname.indexOf('/api'));
  const path = index >= 0 ? pathname.slice(index + 3) : pathname;
  if (method === 'POST' && path === '/children') return { name: 'children' };
  if (method === 'POST' && path === '/child-sessions') return { name: 'child-sessions' };
  if (method === 'GET' && path === '/levels') return { name: 'levels' };
  if (method === 'POST' && path === '/sessions') return { name: 'sessions' };
  const report = /^\/children\/([^/]+)\/report$/.exec(path);
  if (method === 'GET' && report?.[1]) {
    return { name: 'report', childId: report[1] };
  }
  const match = /^\/sessions\/([^/]+)\/(attempts|hints|complete)$/.exec(path);
  const action = match?.[2];
  if (
    method === 'POST' &&
    match?.[1] &&
    (action === 'attempts' || action === 'hints' || action === 'complete')
  ) {
    if (!idSchema.safeParse(match[1]).success) return null;
    return { name: action, sessionId: match[1] };
  }
  return null;
}

export function createApi(deps: ApiDeps): (request: Request) => Promise<Response> {
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const now = deps.now ?? (() => new Date());

  function corsHeaders(request: Request): Record<string, string> {
    const origin = request.headers.get('Origin');
    if (!origin || !deps.allowedOrigins.includes(origin)) return {};
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      Vary: 'Origin',
    };
  }

  async function childClaims(request: Request): Promise<ChildClaims> {
    const claims = await deps.tokens.verify(bearerToken(request));
    if (!claims)
      throw new HttpError('unauthenticated', 'Child token is missing, invalid or expired');
    return claims;
  }

  async function dispatch(route: Route, request: Request): Promise<unknown> {
    switch (route.name) {
      case 'children':
        return createChild(deps.parents, bearerToken(request), request);
      case 'child-sessions':
        return issueChildSession(deps.parents, deps.tokens, bearerToken(request), request);
      case 'levels':
        return listLevels(deps.store, await childClaims(request));
      case 'sessions':
        return createSession(deps.store, await childClaims(request), request);
      case 'attempts':
        return submitAttempt(
          deps.store,
          await childClaims(request),
          route.sessionId,
          request,
          newId,
        );
      case 'hints':
        return requestHint(deps.store, await childClaims(request), route.sessionId, request);
      case 'complete':
        return completeSession(deps.store, await childClaims(request), route.sessionId);
      case 'report':
        return childReport(
          deps.parents,
          deps.store,
          bearerToken(request),
          route.childId,
          request,
          now(),
        );
    }
  }

  return async (request) => {
    const requestId = newId();
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const headers = { ...cors, 'Content-Type': 'application/json', 'X-Request-Id': requestId };
    const route = matchRoute(request.method, new URL(request.url).pathname);
    const routeName = route?.name ?? 'unknown';
    try {
      if (!route) throw new HttpError('not_found', 'No such endpoint');
      const body = await dispatch(route, request);
      deps.log?.({ requestId, route: routeName, status: 200 });
      return new Response(JSON.stringify(body), { status: 200, headers });
    } catch (error) {
      const failure =
        error instanceof HttpError ? error : new HttpError('internal', 'Unexpected server error');
      deps.log?.({ requestId, route: routeName, status: failure.status, code: failure.code });
      return new Response(
        JSON.stringify({ code: failure.code, message: failure.message, requestId }),
        { status: failure.status, headers },
      );
    }
  };
}
