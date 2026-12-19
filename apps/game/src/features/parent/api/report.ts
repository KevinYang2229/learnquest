import { childReportResponseSchema, type ChildReportResponse } from '@learnquest/contracts';
import type { ApiClient } from '@/services/api/client';

/** GET /children/{id}/report with the parent's JWT (default range: the last 30 days). */
export function fetchChildReport(
  client: ApiClient,
  parentToken: string,
  childId: string,
): Promise<ChildReportResponse> {
  return client.request(
    'GET',
    `/children/${encodeURIComponent(childId)}/report`,
    childReportResponseSchema,
    { token: parentToken },
  );
}
