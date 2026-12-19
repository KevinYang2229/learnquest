import type { FeedbackCode, LevelTask } from '@learnquest/contracts';

/**
 * Encouraging, non-shaming feedback text (LDD, GAME-UX). Never states the answer; text always
 * accompanies colour so feedback is not colour-only.
 */
export function feedbackMessage(task: LevelTask, code: FeedbackCode): string {
  if (code === 'correct') return '答對了！你做得很好。';
  if (code === 'quantity') return '數量好像不太對，再數一數總共有幾個。';
  if (code === 'relation') {
    switch (task.type) {
      case 'distribute':
        return '每個籃子都一樣多了嗎？再調整看看。';
      case 'compare':
        return task.pick === 'more' ? '再比一比，哪一組比較多？' : '再比一比，哪一組比較少？';
      case 'order':
        return task.direction === 'ascending'
          ? '再看看順序，由少到多排好了嗎？'
          : '再看看順序，由多到少排好了嗎？';
    }
  }
  return '再試一次吧，也可以按「提示」。';
}
