import { z } from 'zod';
import { bearerToken } from './auth/bearer';
import type { ChildClaims, ChildTokens } from './auth/child-token';
import type { AdminStore, ParentGateway, PinStore, PlayStore } from './db/ports';
import { HttpError } from './http/errors';
import {
  adminLevelDetail,
  adminMe,
  previewAttempt,
  createLevel,
  listAdminLevels,
  publishVersion,
  requireStaff,
  saveDraft,
  transitionVersion,
  updateLevelSettings,
} from './modules/admin/service';
import {
  billingStatus,
  cancelSubscription,
  completeSandboxCheckout,
  createCheckout,
  receiveWebhook,
  type BillingDeps,
} from './modules/billing/service';
import { listLevels } from './modules/content/service';
import { pinStatus, setPin, verifyPin } from './modules/families/parent-pin';
import { createChild, issueChildSession } from './modules/families/service';
import { requestHint, submitAttempt } from './modules/learning/service';
import { childReport } from './modules/reports/service';
import { completeSession, createSession } from './modules/sessions/service';

export interface ApiDeps {
  parents: ParentGateway;
  store: PlayStore;
  /** Content administration (T10). */
  admin: AdminStore;
  /** Billing (T12); absent when PAYMENT_WEBHOOK_SECRET / BILLING_PROVIDER are not configured. */
  billing?: BillingDeps;
  /** Parent PIN (ADR-035); absent only in tests that do not use /family/pin. */
  pins?: PinStore;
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
  | { name: 'pin-status' | 'pin-set' | 'pin-verify' }
  | { name: 'attempts' | 'hints' | 'complete'; sessionId: string }
  | { name: 'report'; childId: string }
  | { name: 'admin-me' | 'admin-levels' | 'admin-create-level' }
  | {
      name: 'admin-level' | 'admin-drafts' | 'admin-publish' | 'admin-settings' | 'admin-preview';
      levelId: string;
    }
  | { name: 'admin-submit' | 'admin-reject' | 'admin-archive'; versionId: string }
  | { name: 'billing-status' | 'billing-checkout' | 'billing-cancel' | 'billing-webhook' }
  | { name: 'billing-sandbox-complete'; checkoutId: string };

const idSchema = z.uuid();

/** Maps "/functions/v1/api/v1/..." or "/v1/..." to a route; unknown paths are 404. */
function matchRoute(method: string, pathname: string): Route | null {
  const index = pathname.indexOf('/v1/', pathname.indexOf('/api'));
  const path = index >= 0 ? pathname.slice(index + 3) : pathname;
  if (method === 'POST' && path === '/children') return { name: 'children' };
  if (method === 'POST' && path === '/child-sessions') return { name: 'child-sessions' };
  if (method === 'GET' && path === '/levels') return { name: 'levels' };
  if (method === 'GET' && path === '/family/pin') return { name: 'pin-status' };
  if (method === 'POST' && path === '/family/pin') return { name: 'pin-set' };
  if (method === 'POST' && path === '/family/pin/verify') return { name: 'pin-verify' };
  if (method === 'POST' && path === '/sessions') return { name: 'sessions' };
  const admin = matchAdminRoute(method, path);
  if (admin !== undefined) return admin;
  const billing = matchBillingRoute(method, path);
  if (billing !== undefined) return billing;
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

/** /admin/* routes (T10); undefined when the path is not an admin path. */
function matchAdminRoute(method: string, path: string): Route | null | undefined {
  if (!path.startsWith('/admin/')) return undefined;
  if (method === 'GET' && path === '/admin/me') return { name: 'admin-me' };
  if (path === '/admin/levels') {
    if (method === 'GET') return { name: 'admin-levels' };
    if (method === 'POST') return { name: 'admin-create-level' };
    return null;
  }
  const level = /^\/admin\/levels\/([^/]+)(?:\/(drafts|publish|settings|preview))?$/.exec(path);
  if (level?.[1] && idSchema.safeParse(level[1]).success) {
    const levelId = level[1];
    if (method === 'GET' && !level[2]) return { name: 'admin-level', levelId };
    if (method === 'POST' && level[2] === 'drafts') return { name: 'admin-drafts', levelId };
    if (method === 'POST' && level[2] === 'publish') return { name: 'admin-publish', levelId };
    if (method === 'POST' && level[2] === 'preview') return { name: 'admin-preview', levelId };
    if (method === 'POST' && level[2] === 'settings') return { name: 'admin-settings', levelId };
    return null;
  }
  const version = /^\/admin\/versions\/([^/]+)\/(submit|reject|archive)$/.exec(path);
  if (method === 'POST' && version?.[1] && idSchema.safeParse(version[1]).success) {
    const versionId = version[1];
    if (version[2] === 'submit') return { name: 'admin-submit', versionId };
    if (version[2] === 'reject') return { name: 'admin-reject', versionId };
    if (version[2] === 'archive') return { name: 'admin-archive', versionId };
  }
  return null;
}

/** /billing/* routes (T12); undefined when the path is not a billing path. */
function matchBillingRoute(method: string, path: string): Route | null | undefined {
  if (!path.startsWith('/billing/')) return undefined;
  if (method === 'GET' && path === '/billing/subscription') return { name: 'billing-status' };
  if (method === 'POST' && path === '/billing/checkout') return { name: 'billing-checkout' };
  if (method === 'POST' && path === '/billing/cancel') return { name: 'billing-cancel' };
  if (method === 'POST' && path === '/billing/webhook') return { name: 'billing-webhook' };
  const sandbox = /^\/billing\/sandbox\/checkouts\/([^/]+)\/complete$/.exec(path);
  if (method === 'POST' && sandbox?.[1] && idSchema.safeParse(sandbox[1]).success) {
    return { name: 'billing-sandbox-complete', checkoutId: sandbox[1] };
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

  function staff(request: Request, role?: 'editor' | 'reviewer') {
    return requireStaff(deps.parents, deps.admin, bearerToken(request), role);
  }

  function pins(): PinStore {
    if (!deps.pins) throw new HttpError('internal', 'Parent PIN is not configured');
    return deps.pins;
  }

  function billing(): BillingDeps {
    if (!deps.billing) throw new HttpError('internal', 'Billing is not configured');
    return deps.billing;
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
      case 'admin-me':
        return adminMe(await staff(request));
      case 'admin-levels':
        await staff(request);
        return listAdminLevels(deps.admin);
      case 'admin-level':
        return adminLevelDetail(deps.admin, await staff(request), route.levelId);
      case 'admin-create-level':
        return createLevel(deps.admin, await staff(request, 'editor'), request);
      case 'admin-drafts':
        return saveDraft(deps.admin, await staff(request, 'editor'), route.levelId, request);
      case 'admin-preview':
        await staff(request, 'reviewer');
        return previewAttempt(deps.admin, route.levelId, request);
      case 'admin-settings':
        return updateLevelSettings(
          deps.admin,
          await staff(request, 'editor'),
          route.levelId,
          request,
        );
      case 'admin-publish':
        return publishVersion(deps.admin, await staff(request, 'reviewer'), route.levelId, request);
      case 'admin-submit':
        return transitionVersion(
          deps.admin,
          await staff(request, 'editor'),
          route.versionId,
          'submit',
          request,
        );
      case 'admin-reject':
      case 'admin-archive':
        return transitionVersion(
          deps.admin,
          await staff(request, 'reviewer'),
          route.versionId,
          route.name === 'admin-reject' ? 'reject' : 'archive',
          request,
        );
      case 'pin-status':
        return pinStatus(deps.parents, pins(), bearerToken(request), now());
      case 'pin-set':
        return setPin(deps.parents, pins(), bearerToken(request), request, now());
      case 'pin-verify':
        return verifyPin(deps.parents, pins(), bearerToken(request), request, now());
      case 'billing-status':
        return billingStatus(deps.parents, billing(), bearerToken(request), now());
      case 'billing-checkout':
        return createCheckout(deps.parents, billing(), bearerToken(request), request, now());
      case 'billing-cancel':
        return cancelSubscription(deps.parents, billing(), bearerToken(request), now());
      case 'billing-sandbox-complete':
        return completeSandboxCheckout(
          deps.parents,
          billing(),
          bearerToken(request),
          route.checkoutId,
          request,
          now(),
        );
      case 'billing-webhook':
        return receiveWebhook(billing(), request, now());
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
