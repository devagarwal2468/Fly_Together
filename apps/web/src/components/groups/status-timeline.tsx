import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { buildTimeline, type StageState } from '@/lib/status';

const SR: Record<StageState, string> = {
  complete: 'Completed',
  current: 'Current step',
  upcoming: 'Not started',
  blocked: 'Stopped here',
};

function Node({ state, index }: { state: StageState; index: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold',
        state === 'complete' && 'bg-navy-900 text-white',
        state === 'current' && 'bg-white ring-2 ring-blue-600',
        state === 'upcoming' && 'bg-white text-gray-600 ring-1 ring-gray-300',
        state === 'blocked' && 'bg-white text-danger-600 ring-2 ring-danger-600',
      )}
    >
      {state === 'complete' ? (
        <Check className="size-4 motion-safe:animate-fade-in" strokeWidth={3} />
      ) : state === 'current' ? (
        <span className="size-2.5 rounded-full bg-blue-600" />
      ) : state === 'blocked' ? (
        <X className="size-4" strokeWidth={3} />
      ) : (
        index + 1
      )}
    </span>
  );
}

/**
 * The six-stage group timeline (design spec §3.9): vertical on mobile, horizontal from md.
 * Every node has a text label and visually hidden state text; never colour alone.
 */
export function StatusTimeline({
  status,
  cancelledAfter,
  currentDetail,
  compact = false,
}: {
  status: string;
  cancelledAfter?: string | null;
  /** Expanded "what happens now / what you need to do" under the current stage. */
  currentDetail?: ReactNode;
  compact?: boolean;
}) {
  const stages = buildTimeline(status, { cancelledAfter });
  if (compact) {
    const current =
      stages.find((s) => s.state === 'current' || s.state === 'blocked') ?? stages.at(-1)!;
    return (
      <div className="flex items-center gap-3">
        <ol aria-label="Group progress" className="flex items-center gap-1">
          {stages.map((s) => (
            <li
              key={s.status}
              aria-current={s.state === 'current' ? 'step' : undefined}
              className={cn(
                'h-1.5 w-5 rounded-full',
                s.state === 'complete' && 'bg-navy-900',
                s.state === 'current' && 'bg-blue-500',
                s.state === 'upcoming' && 'bg-gray-200',
                s.state === 'blocked' && 'bg-danger-500',
              )}
            >
              <span className="sr-only">
                {s.label}: {SR[s.state]}
              </span>
            </li>
          ))}
        </ol>
        <span className="text-sm font-medium text-navy-800">{current.label}</span>
      </div>
    );
  }
  return (
    <ol aria-label="Group progress" className="relative grid gap-0 md:grid-cols-6 md:gap-2">
      {stages.map((s, i) => {
        const last = i === stages.length - 1;
        const nextDone = stages[i + 1]?.state === 'complete' || stages[i + 1]?.state === 'current';
        return (
          <li
            key={s.status}
            aria-current={s.state === 'current' ? 'step' : undefined}
            className="relative flex gap-3 pb-6 last:pb-0 md:flex-col md:gap-3 md:pb-0"
          >
            {!last ? (
              <span
                aria-hidden
                className={cn(
                  'absolute top-7 bottom-0 left-[13px] w-0.5 md:top-[13px] md:right-[-0.5rem] md:bottom-auto md:left-7 md:h-0.5 md:w-auto',
                  s.state === 'complete' && nextDone ? 'bg-navy-900' : 'bg-gray-200',
                )}
              />
            ) : null}
            <Node state={s.state} index={i} />
            <div className="min-w-0 md:pr-2">
              <p
                className={cn(
                  'text-sm leading-snug',
                  s.state === 'current' ? 'font-bold text-navy-950' : 'font-semibold',
                  s.state === 'upcoming' && 'text-gray-600',
                  s.state === 'complete' && 'text-navy-900',
                  s.state === 'blocked' && 'text-danger-700',
                )}
              >
                <span className="sr-only">{SR[s.state]}: </span>
                {s.label}
                {s.state === 'current' ? (
                  <span className="ml-2 inline-block rounded-xs bg-blue-50 px-1.5 py-px align-middle text-xs font-semibold text-blue-700">
                    Now
                  </span>
                ) : null}
              </p>
              <p
                className={cn(
                  // Desktop: names only (the "What happens now" box explains the current step).
                  'mt-0.5 text-xs leading-relaxed text-gray-600 md:hidden',
                  s.state !== 'current' && 'max-md:hidden',
                )}
              >
                {s.state === 'blocked' ? 'The group was closed at this stage.' : s.description}
              </p>
              {s.state === 'current' && currentDetail ? (
                <div className="mt-3 rounded-lg bg-navy-50 p-3 text-sm text-navy-800 md:hidden">
                  {currentDetail}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
