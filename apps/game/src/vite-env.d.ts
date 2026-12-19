/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_REVIEW_ADMIN_ORIGIN?: string;
  readonly VITE_E2E_DIAGNOSTICS?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_API_BASE_URL?: string;
}
