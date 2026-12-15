import { CheckCircle2, Search, Users } from 'lucide-react';

const STEPS = [
  {
    icon: Search,
    title: 'Find your route',
    body: 'Every scheduled flight and today’s price, direct or with a change.',
  },
  {
    icon: Users,
    title: 'Join or start a group',
    body: 'People flying the same day add their seats. It’s free.',
  },
  {
    icon: CheckCircle2,
    title: 'Decide on the real quote',
    body: 'We ask the airline for a group fare. Pay only if you accept it.',
  },
];

export function Steps() {
  return (
    <section aria-labelledby="steps-title" className="bg-gray-50">
      <div className="container-page py-16 sm:py-20">
        <h2 id="steps-title" className="text-h3 text-gray-900">
          How it works
        </h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-3xl border border-gray-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <span
                  aria-hidden
                  className="grid size-11 place-items-center rounded-2xl bg-blue-50 text-blue-600"
                >
                  <s.icon className="size-5" />
                </span>
                <span className="text-sm font-semibold text-gray-300 tabular">0{i + 1}</span>
              </div>
              <p className="mt-5 font-semibold text-gray-900">{s.title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
