import type { ApiErrorCode } from '@learnquest/contracts';

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  unauthenticated: 401,
  forbidden: 403,
  entitlement_required: 403,
  not_found: 404,
  event_conflict: 409,
  session_closed: 409,
  no_more_hints: 409,
  level_incomplete: 409,
  invalid_transition: 409,
  already_exists: 409,
  reauth_required: 403,
  content_error: 500,
  internal: 500,
};

/** An expected API failure; rendered as {code, message, requestId} (API-SPECIFICATION). */
export class HttpError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }

  get status(): number {
    return STATUS[this.code];
  }
}
