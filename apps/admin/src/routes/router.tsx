import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';

// PAGE-INVENTORY: admin owns /admin/*.
export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/admin/levels" replace /> },
  { path: '/admin', element: <Navigate to="/admin/levels" replace /> },
  {
    path: '/admin/login',
    lazy: async () => ({ Component: (await import('./LoginRoute')).default }),
  },
  {
    path: '/admin/levels',
    lazy: async () => ({ Component: (await import('./LevelsRoute')).default }),
  },
  {
    path: '/admin/levels/:levelId',
    lazy: async () => ({ Component: (await import('./LevelRoute')).default }),
  },
  {
    path: '*',
    element: (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-parent">找不到這個頁面。</p>
      </main>
    ),
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
