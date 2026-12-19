import { buttonClasses } from '@learnquest/ui';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router';
import { GuestDemo } from '@/features/learning/components/GuestDemo';

// Measure mode exists only in dev, E2E and the Access-protected staging build (ADR-031);
// in production this is a constant `null` and the panel is dropped from the bundle.
const MeasurePanel =
  import.meta.env.DEV || import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'staging'
    ? lazy(() =>
        import('@/features/learning/measure/MeasurePanel').then((m) => ({
          default: m.MeasurePanel,
        })),
      )
    : null;

const parentLinkClass = buttonClasses({ variant: 'secondary', size: 'parent' });

/**
 * Parent-area entry (village toolbar, or under the intro). Signed out, /parent/children sends
 * the parent to /login; signed in, straight to the family page.
 */
const parentEntry = (
  <Link to="/parent/children" className={parentLinkClass} data-demo-pill data-testid="parent-entry">
    家長區
  </Link>
);

export function DemoRoute() {
  const measure = new URLSearchParams(window.location.search).has('measure');
  return (
    <main className="forest-demo flex min-h-dvh flex-col items-center px-2 py-4 text-center sm:px-6">
      <GuestDemo introFooter={parentEntry} />
      {MeasurePanel && measure && (
        <Suspense fallback={null}>
          <MeasurePanel />
        </Suspense>
      )}
    </main>
  );
}
