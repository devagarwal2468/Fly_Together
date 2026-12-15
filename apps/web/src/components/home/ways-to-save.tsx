import { ArrowRight, BadgeIndianRupee, TrendingDown, Users } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Money } from '@/components/ui/money';
import { cn } from '@/lib/cn';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

function Card({
  icon,
  tone,
  title,
  children,
  href,
  cta,
}: {
  icon: ReactNode;
  tone: 'sun' | 'green' | 'blue';
  title: string;
  children: ReactNode;
  href: string;
  cta: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'group flex h-full flex-col rounded-3xl border p-6 transition-[border-color,box-shadow] hover:shadow-[0_8px_30px_rgb(14_21_36/0.08)]',
        tone === 'sun' && 'border-sun-100 bg-sun-50 hover:border-sun-200',
        tone === 'green' && 'border-success-100 bg-success-50 hover:border-success-200',
        tone === 'blue' && 'border-blue-100 bg-blue-50 hover:border-blue-200',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-11 place-items-center rounded-2xl bg-white shadow-xs [&_svg]:size-5',
          tone === 'sun' && 'text-sun-600',
          tone === 'green' && 'text-success-600',
          tone === 'blue' && 'text-blue-600',
        )}
      >
        {icon}
      </span>
      <h3 className="mt-5 text-lg font-semibold text-gray-900">{title}</h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-gray-600">{children}</p>
      <span
        className={cn(
          'mt-5 inline-flex items-center gap-1.5 text-sm font-semibold',
          tone === 'sun' && 'text-sun-700',
          tone === 'green' && 'text-success-700',
          tone === 'blue' && 'text-blue-700',
        )}
      >
        {cta}
        <ArrowRight
          aria-hidden
          className="size-4 transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}

/** Three true ways to pay less. No invented discounts: each card states how it works. */
export function WaysToSave({ lowRoute }: { lowRoute: string | null }) {
  return (
    <section aria-labelledby="save-title" className="container-page">
      <div className="flex items-end justify-between gap-4">
        <h2 id="save-title" className="text-h3 text-gray-900">
          Ways to pay less
        </h2>
        <Link href="/offers" className="text-sm font-semibold text-blue-700 hover:text-blue-800">
          All offers
        </Link>
      </div>
      <ul className="mt-6 grid gap-4 md:grid-cols-3">
        <li>
          <Card
            icon={<Users />}
            tone="sun"
            title="Fly 10 or more together"
            href="/groups/new"
            cta="Start a group"
          >
            Air India and Air India Express treat 10 or more people on one flight as a group and
            quote a group fare. We gather the group and ask for you.
          </Card>
        </li>
        <li>
          <Card
            icon={<TrendingDown />}
            tone="green"
            title="Low prices right now"
            href="/offers"
            cta="See low prices"
          >
            {lowRoute
              ? `Today's pick: ${lowRoute}. Routes where Google Flights says the price is low.`
              : 'Routes where Google Flights says today’s price is low, from searches made in the last few hours.'}
          </Card>
        </li>
        <li>
          <Card
            icon={<BadgeIndianRupee />}
            tone="blue"
            title="Free until you say yes"
            href="/how-it-works"
            cta="How it works"
          >
            Starting or joining a group costs nothing. You pay only if you accept the airline&apos;s
            quote, plus our <Money amount={PLATFORM_FEE_PER_SEAT_PAISE} size="inline" /> per seat.
          </Card>
        </li>
      </ul>
    </section>
  );
}
