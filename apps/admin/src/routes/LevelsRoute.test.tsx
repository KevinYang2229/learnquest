import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { fakeServices, LEVEL_ID } from '@/testing/fake-services';
import { AdminServicesContext, type AdminServices } from './admin-services';
import { LevelsRoute } from './LevelsRoute';

function renderRoute(services: AdminServices) {
  const router = createMemoryRouter(
    [
      { path: '/admin/levels', element: <LevelsRoute /> },
      { path: '/admin/levels/:levelId', element: <p>level page</p> },
      { path: '/admin/login', element: <p>login page</p> },
    ],
    { initialEntries: ['/admin/levels'] },
  );
  render(
    <AdminServicesContext.Provider value={services}>
      <RouterProvider router={router} />
    </AdminServicesContext.Provider>,
  );
}

describe('LevelsRoute', () => {
  it('sends a signed-out visitor to the login page', async () => {
    renderRoute(fakeServices({ roles: 'signed-out' }).services);
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('tells a signed-in account without a staff role that it has no access', async () => {
    const { services, api } = fakeServices({ roles: [] });
    renderRoute(services);
    expect(await screen.findByTestId('not-staff')).toBeInTheDocument();
    expect(api.listLevels).not.toHaveBeenCalled();
  });

  it('lists levels with their review state; reviewers cannot create levels', async () => {
    renderRoute(fakeServices({ roles: ['reviewer'] }).services);
    expect(await screen.findByRole('link', { name: 'equal-groups-01' })).toBeInTheDocument();
    expect(screen.getByText('未發布')).toBeInTheDocument();
    expect(screen.getByTestId('staff-roles')).toHaveTextContent('審核者');
    expect(screen.queryByRole('button', { name: '建立關卡' })).not.toBeInTheDocument();
  });

  it('editors create a level and land on it; bad slugs never reach the API', async () => {
    const user = userEvent.setup();
    const { services, api } = fakeServices({ roles: ['editor'] });
    renderRoute(services);
    const slug = await screen.findByLabelText(/關卡代號/);
    await user.type(slug, 'Bad Slug');
    await user.click(screen.getByRole('button', { name: '建立關卡' }));
    expect(screen.getByText(/只能用小寫英文/)).toBeInTheDocument();
    expect(api.createLevel).not.toHaveBeenCalled();

    await user.clear(slug);
    await user.type(slug, 'equal-groups-02');
    await user.click(screen.getByLabelText('小二'));
    await user.click(screen.getByRole('button', { name: '建立關卡' }));
    expect(api.createLevel).toHaveBeenCalledWith({
      slug: 'equal-groups-02',
      grade: 2,
      accessTier: 'free',
    });
    expect(await screen.findByText('level page')).toBeInTheDocument();
    expect(LEVEL_ID).toBeTruthy();
  });
});
