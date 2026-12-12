'use client';

import { X } from 'lucide-react';
import {
  cloneElement,
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';

type Clickable = ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }>;

const CloseContext = createContext<() => void>(() => {});

/**
 * Accessible modal on the native `<dialog>` element (design spec §3.13): `showModal()` gives the
 * focus trap, Escape, top-layer stacking and inert background; focus returns to the element that
 * opened it. Centred on desktop, a bottom sheet on small screens with a visible close button
 * (WCAG 2.5.7). Content is rendered only while open, so forms start fresh each time.
 */
export function Dialog({
  open: openProp,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  className,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: Clickable;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const pressedBackdrop = useRef(false);
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = openProp ?? uncontrolled;
  const openRef = useRef(open);

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    openRef.current = open;
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const active = document.activeElement;
      returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  // Fires for Escape, the close buttons and programmatic closes alike.
  const onClose = () => {
    if (openRef.current) {
      openRef.current = false;
      setOpen(false);
    }
    const target = returnTo.current;
    returnTo.current = null;
    if (target?.isConnected) target.focus();
  };

  const close = () => ref.current?.close();

  const triggerEl = trigger
    ? cloneElement(trigger, {
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
        'aria-controls': open ? id : undefined,
        onClick: (e: MouseEvent<HTMLElement>) => {
          trigger.props.onClick?.(e);
          if (!e.defaultPrevented) setOpen(true);
        },
      } as Partial<Clickable['props']>)
    : null;

  return (
    <>
      {triggerEl}
      <dialog
        ref={ref}
        id={id}
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        onClose={onClose}
        // A click whose press and release both land on the backdrop (the <dialog> box itself,
        // since the inner wrapper covers its content area) dismisses, like the old overlay.
        onPointerDown={(e) => {
          pressedBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (pressedBackdrop.current && e.target === e.currentTarget) close();
          pressedBackdrop.current = false;
        }}
        className={cn(
          'm-0 h-auto max-h-[90dvh] w-full max-w-none overflow-y-auto border-0 bg-white p-0 text-inherit shadow-xl focus:outline-none',
          'backdrop:bg-[rgb(6_20_49/0.48)] backdrop:motion-safe:animate-fade-in',
          'inset-x-0 top-auto bottom-0 rounded-t-3xl motion-safe:animate-sheet-up',
          'sm:inset-0 sm:m-auto sm:h-fit sm:w-[calc(100%-2rem)] sm:max-w-lg sm:rounded-2xl sm:motion-safe:animate-fade-in',
          className,
        )}
      >
        {open ? (
          <CloseContext value={close}>
            <div className="p-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:pb-6">
              <div
                aria-hidden
                className="mx-auto -mt-2 mb-4 h-1 w-9 rounded-full bg-gray-300 sm:hidden"
              />
              <div className="flex items-start justify-between gap-4">
                <h2 id={`${id}-title`} className="font-display text-h3 text-navy-950">
                  {title}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-gray-600 hover:bg-gray-100"
                  aria-label="Close"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>
              {description ? (
                <p id={`${id}-desc`} className="mt-2 text-base text-gray-700">
                  {description}
                </p>
              ) : null}
              <div className="mt-5">{children}</div>
            </div>
          </CloseContext>
        ) : null}
      </dialog>
    </>
  );
}

/** Makes its single child (usually a Button) close the surrounding Dialog when clicked. */
export function DialogClose({ children }: { children: Clickable }) {
  const close = use(CloseContext);
  return cloneElement(children, {
    onClick: (e: MouseEvent<HTMLElement>) => {
      children.props.onClick?.(e);
      if (!e.defaultPrevented) close();
    },
  });
}
