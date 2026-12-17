import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary';
export type ButtonSize = 'child' | 'parent';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant;
  /** child: 20px text for children's UI; parent: 16px text. Both keep a 48px touch target. */
  size?: ButtonSize;
  children: ReactNode;
}

// Complete static class maps (no dynamic utility concatenation) so Tailwind can scan them.
const base =
  'inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-xl px-6 font-semibold ' +
  'transition-colors duration-150 motion-reduce:transition-none ' +
  'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-ink',
  secondary: 'border-2 border-brand bg-surface text-brand hover:bg-white',
};

const sizeClasses: Record<ButtonSize, string> = {
  child: 'text-child',
  parent: 'text-parent',
};

/** Static class string for a button look; use on links that must look like a Button. */
export function buttonClasses({
  variant = 'primary',
  size = 'child',
}: { variant?: ButtonVariant; size?: ButtonSize } = {}): string {
  return `${base} ${variantClasses[variant]} ${sizeClasses[size]}`;
}

export function Button({
  variant = 'primary',
  size = 'child',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size })}
      data-variant={variant}
      {...rest}
    >
      {children}
    </button>
  );
}
