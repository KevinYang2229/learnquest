// Public entry of @learnopia/edge (tests/api runs the real handler in-process).
export { createApi, type ApiDeps } from './app';
export { createChildTokens, type ChildClaims, type ChildTokens } from './auth/child-token';
export { createAdminStore, createParentGateway, createPlayStore } from './db/supabase';
export type { AdminStore, ParentGateway, PlayStore } from './db/ports';
