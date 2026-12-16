import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cityShortName } from '@/lib/cities';
import { formatTravelDate } from '@/lib/format';
import { getFeaturedGroups } from '@/lib/server/api/groups';

/** One quiet line: how many groups are forming, and a few of their routes. Nothing invented. */
export async function FormingNow() {
  const res = await getFeaturedGroups(6);
  if (!res.ok || res.data.groups.length === 0) return null;
  const groups = res.data.groups;
  const demo = groups.some((g) => g.isDemo);
  return (
    <div className="container-page">
      <div className="flex items-center gap-x-5 rounded-2xl border border-gray-200 px-5 py-4 text-sm">
        <p className="flex min-w-0 items-center gap-2 font-medium text-gray-900">
          <span aria-hidden className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-400 opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-blue-500" />
          </span>
          {groups.length} {groups.length === 1 ? 'group' : 'groups'} forming now
          {demo ? (
            <span className="font-normal text-gray-500">
              (sample<span className="hidden sm:inline"> data</span>)
            </span>
          ) : null}
        </p>
        <ul className="hidden gap-x-5 text-gray-600 md:flex">
          {groups.slice(0, 2).map((g) => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="hover:text-gray-900 hover:underline">
                {cityShortName(g.originCode)} → {cityShortName(g.destinationCode)},{' '}
                {formatTravelDate(g.travelDate)}
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href="/search"
          className="ml-auto inline-flex shrink-0 items-center gap-1 font-medium text-blue-700 hover:text-blue-800"
        >
          See all <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </div>
  );
}
