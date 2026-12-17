import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { DemoRoute } from './DemoRoute';
import { NotFoundRoute } from './NotFoundRoute';

/** Developer template playground: dev server and the E2E build only, never production. */
const devToolsEnabled = import.meta.env.DEV || import.meta.env.VITE_E2E_DIAGNOSTICS === 'true';

const devRoutes: RouteObject[] = devToolsEnabled
  ? [
      {
        path: '/__templates',
        lazy: async () => ({ Component: (await import('./dev/TemplatePlayground')).default }),
      },
    ]
  : [];

// PAGE-INVENTORY: game owns /demo, /login, /parent/* (later /play/*).
export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/demo" replace /> },
  { path: '/demo', element: <DemoRoute /> },
  // Parent area: lazy so the guest demo never loads the Supabase client.
  {
    path: '/login',
    lazy: async () => ({ Component: (await import('./parent/LoginRoute')).default }),
  },
  {
    path: '/parent/children',
    lazy: async () => ({ Component: (await import('./parent/ParentChildrenRoute')).default }),
  },
  ...devRoutes,
  { path: '*', element: <NotFoundRoute /> },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
