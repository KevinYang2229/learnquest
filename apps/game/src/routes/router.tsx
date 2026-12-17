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

// PAGE-INVENTORY: game owns /demo (later /login, /play/*, /parent/*).
export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/demo" replace /> },
  { path: '/demo', element: <DemoRoute /> },
  ...devRoutes,
  { path: '*', element: <NotFoundRoute /> },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
