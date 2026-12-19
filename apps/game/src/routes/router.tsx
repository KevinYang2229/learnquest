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

// PAGE-INVENTORY: game owns /demo, /login, /parent/*, /play/*.
export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/demo" replace /> },
  {
    path: '/review-play',
    lazy: async () => ({ Component: (await import('./ReviewPlayRoute')).default }),
  },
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
  {
    path: '/parent/billing',
    lazy: async () => ({ Component: (await import('./parent/ParentBillingRoute')).default }),
  },
  {
    path: '/parent/billing/sandbox/:checkoutId',
    lazy: async () => ({
      Component: (await import('./parent/ParentSandboxCheckoutRoute')).default,
    }),
  },
  {
    path: '/parent/report/:childId',
    lazy: async () => ({ Component: (await import('./parent/ParentReportRoute')).default }),
  },
  // Child mode: needs a child token from the parent area; lazy like the parent area.
  {
    path: '/play',
    lazy: async () => ({ Component: (await import('./play/PlayLayout')).default }),
    children: [
      { index: true, element: <Navigate to="/play/map" replace /> },
      {
        path: 'map',
        lazy: async () => ({ Component: (await import('./play/MapRoute')).default }),
      },
      {
        path: 'level/:levelId',
        lazy: async () => ({ Component: (await import('./play/LevelRoute')).default }),
      },
      {
        path: 'result',
        lazy: async () => ({ Component: (await import('./play/ResultRoute')).default }),
      },
    ],
  },
  ...devRoutes,
  { path: '*', element: <NotFoundRoute /> },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
