import type { ComponentProps, ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

export function Label({ className, ...rest }: ComponentProps<'label'>) {
  return <label className={cn('block text-sm font-semibold text-navy-900', className)} {...rest} />;
}

export function Hint({ className, ...rest }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-gray-600', className)} {...rest} />;
}

export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-medium text-danger-700">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export const inputClasses =
  'block h-11 w-full rounded-md border border-gray-400 bg-white px-3 text-base text-navy-900 shadow-xs ' +
  'placeholder:text-gray-500 transition-colors duration-[var(--ft-dur-fast)] ' +
  'hover:border-gray-500 focus-visible:border-navy-700 focus-visible:outline-2 focus-visible:outline-offset-0 ' +
  'disabled:bg-gray-100 disabled:text-gray-500 aria-invalid:border-danger-600';

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={cn(inputClasses, className)} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<'textarea'>) {
  return <textarea className={cn(inputClasses, 'h-auto min-h-24 py-2.5', className)} {...rest} />;
}

export function Select({ className, ...rest }: ComponentProps<'select'>) {
  return <select className={cn(inputClasses, 'appearance-auto pr-8', className)} {...rest} />;
}

/** Label + control + hint + error, wired with ids for aria-describedby. */
export function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
  className,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="ml-1 font-normal text-gray-600">(optional)</span> : null}
      </Label>
      {children}
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

/** aria props for a control rendered inside <Field>. */
export function fieldAria(id: string, opts: { hint?: boolean; error?: string }) {
  const describedBy = [opts.hint ? `${id}-hint` : null, opts.error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  return {
    id,
    'aria-invalid': opts.error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  } as const;
}

/** Native checkbox, styled; never pre-ticked by callers that record consent. */
export function Checkbox({
  className,
  label,
  description,
  id,
  ...rest
}: Omit<ComponentProps<'input'>, 'type'> & {
  label: ReactNode;
  description?: ReactNode;
  id: string;
}) {
  return (
    <div className={cn('flex gap-3', className)}>
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 rounded-xs border-gray-400 accent-navy-900"
        {...rest}
      />
      <div className="text-sm leading-snug">
        <label htmlFor={id} className="font-medium text-navy-900">
          {label}
        </label>
        {description ? <div className="mt-0.5 text-gray-600">{description}</div> : null}
      </div>
    </div>
  );
}

/** Indian mobile number with a fixed +91 segment. The server normalises to +91XXXXXXXXXX. */
export function PhoneInput({ className, ...rest }: ComponentProps<'input'>) {
  return (
    <div className={cn('flex', className)}>
      <span
        aria-hidden
        className="inline-flex h-11 items-center rounded-l-md border border-r-0 border-gray-400 bg-gray-50 px-3 text-base font-medium text-gray-700"
      >
        +91
      </span>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        className={cn(inputClasses, 'rounded-l-none')}
        {...rest}
      />
    </div>
  );
}
