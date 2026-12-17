import { HttpError } from '../http/errors';

export function bearerToken(request: Request): string {
  const header = request.headers.get('Authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(header);
  if (!match?.[1]) throw new HttpError('unauthenticated', 'Missing bearer token');
  return match[1];
}
