import { paintOrchard } from './orchard';
import type { LevelTask } from '@learnquest/contracts';
import { createCompareView } from './compare-view';
import { createDistributeView } from './distribute-view';
import { createOrderView } from './order-view';
import type { TemplateContext, TemplateView } from './types';

export type { HitArea, TemplateContext, TemplateView } from './types';

export function createTemplateView(ctx: TemplateContext, task: LevelTask): TemplateView {
  paintOrchard(ctx.scene);
  switch (task.type) {
    case 'distribute':
      return createDistributeView(ctx, task.targets);
    case 'compare':
      return createCompareView(ctx, task.groups);
    case 'order':
      return createOrderView(ctx, task.groups.length, task.direction);
  }
}
