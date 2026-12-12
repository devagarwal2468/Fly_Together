import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './spinner';

export type ButtonVariant =
  'accent' | 'primary' | 'secondary' | 'ghost' | 'link' | 'danger' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold select-none ' +
  'transition-[background-color,border-color,color,transform] duration-[var(--ft-dur-fast)] ease-[var(--ease-out)] ' +
  'motion-safe:active:scale-[0.98] disabled:cursor-not-allowed aria-disabled:cursor-not-allowed';

const variants: Record<ButtonVariant, string> = {
  // One per view: the action this screen exists for.
  accent:
    'bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-100 disabled:text-gray-500 shadow-xs',
  primary: 'bg-navy-900 text-white hover:bg-navy-800 disabled:bg-gray-100 disabled:text-gray-500',
  secondary:
    'bg-white text-navy-900 border border-gray-300 hover:bg-gray-50 hover:border-gray-400 disabled:text-gray-500 shadow-xs',
  ghost: 'bg-transparent text-navy-800 hover:bg-gray-100 disabled:text-gray-500',
  link: 'bg-transparent text-navy-600 underline underline-offset-[3px] hover:text-navy-800 !px-0 !h-auto',
  danger:
    'bg-danger-600 text-white hover:bg-danger-700 disabled:bg-gray-100 disabled:text-gray-500',
  inverse: 'bg-white text-navy-950 hover:bg-navy-50 disabled:opacity-60',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm rounded-lg',
  md: 'h-11 px-4 text-sm sm:text-base rounded-lg',
  lg: 'h-13 px-6 text-base rounded-xl',
};

export function buttonClasses(opts: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
}) {
  return cn(
    base,
    variants[opts.variant ?? 'primary'],
    sizes[opts.size ?? 'md'],
    opts.block && 'w-full',
    opts.className,
  );
}

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant,
  size,
  block,
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, block, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner className="size-[1.125rem]" /> : icon}
      {children}
    </button>
  );
}

interface ButtonLinkProps extends ComponentProps<typeof Link> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  icon?: ReactNode;
}

export function ButtonLink({
  variant,
  size,
  block,
  icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, block, className })} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
