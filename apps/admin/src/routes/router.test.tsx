import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AdminServicesContext } from './admin-services';
import { routes } from './router';

describe('admin routes', () => {
  it.each(['/', '/admin'])('%s opens the level list, which asks to sign in first', async (path) => {
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(
      <AdminServicesContext.Provider value={null}>
        <RouterProvider router={router} />
      </AdminServicesContext.Provider>,
    );
    // Not configured here (no Supabase settings): the sign-in page still renders.
    expect(await screen.findByRole('heading', { name: '登入' })).toBeInTheDocument();
    expect(screen.getByTestId('primary-button')).toBeEnabled();
    expect(router.state.location.pathname).toBe('/admin/login');
  });
});
