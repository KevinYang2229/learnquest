// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, buttonClasses } from './Button';

afterEach(cleanup);

describe('Button', () => {
  it('renders a native button with type="button" by default', () => {
    render(<Button>開始冒險</Button>);
    const button = screen.getByRole('button', { name: '開始冒險' });
    expect(button).toHaveAttribute('type', 'button');
  });

  it('uses only static token classes for the primary child variant', () => {
    render(<Button>開始</Button>);
    const { className } = screen.getByRole('button');
    for (const cls of [
      'bg-brand',
      'text-white',
      'min-h-touch',
      'text-child',
      'focus-visible:outline-brand',
    ]) {
      expect(className.split(' ')).toContain(cls);
    }
  });

  it('maps secondary/parent props to their static classes', () => {
    render(
      <Button variant="secondary" size="parent">
        家長設定
      </Button>,
    );
    const { className } = screen.getByRole('button');
    expect(className.split(' ')).toEqual(expect.arrayContaining(['border-brand', 'text-parent']));
    expect(className).not.toContain('text-child');
  });

  it('does not fire onClick when disabled', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        送出
      </Button>,
    );
    screen.getByRole('button').click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('buttonClasses gives links the same look as the matching Button', () => {
    render(<Button variant="secondary">a</Button>);
    expect(screen.getByRole('button').className).toBe(buttonClasses({ variant: 'secondary' }));
  });
});
