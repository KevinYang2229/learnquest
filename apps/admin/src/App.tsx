import { RouterProvider } from 'react-router';
import { createAppRouter } from '@/routes/router';

const router = createAppRouter();

export function App() {
  return <RouterProvider router={router} />;
}
