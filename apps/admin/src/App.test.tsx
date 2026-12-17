import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '@/App';

describe('App', () => {
  it('renders the shared Button from @learnopia/ui', () => {
    render(<App />);
    expect(screen.getByTestId('primary-button').tagName).toBe('BUTTON');
  });
});
