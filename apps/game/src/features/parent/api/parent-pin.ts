import {
  parentPinStatusResponseSchema,
  verifyParentPinResponseSchema,
  type ParentPinStatusResponse,
  type VerifyParentPinResponse,
} from '@learnquest/contracts';
import type { ApiClient } from '@/services/api/client';

/** Family PIN calls (ADR-035). The server keeps the hash and counts wrong entries. */
export interface PinApi {
  status: () => Promise<ParentPinStatusResponse>;
  /** First PIN, or a new one after a fresh sign-in (otherwise ApiFailure reauth_required). */
  set: (pin: string) => Promise<ParentPinStatusResponse>;
  verify: (pin: string) => Promise<VerifyParentPinResponse>;
}

export function createPinApi(client: ApiClient, parentToken: () => Promise<string>): PinApi {
  return {
    status: async () =>
      client.request('GET', '/family/pin', parentPinStatusResponseSchema, {
        token: await parentToken(),
      }),
    set: async (pin) =>
      client.request('POST', '/family/pin', parentPinStatusResponseSchema, {
        token: await parentToken(),
        body: { pin },
      }),
    verify: async (pin) =>
      client.request('POST', '/family/pin/verify', verifyParentPinResponseSchema, {
        token: await parentToken(),
        body: { pin },
      }),
  };
}
