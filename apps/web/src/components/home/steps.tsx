const STEPS = [
  { title: 'Find your route', body: 'See every scheduled flight, direct or with a change.' },
  { title: 'Join or start a group', body: 'People flying the same day add their seats. Free.' },
  {
    title: 'Decide on the real quote',
    body: 'We ask the airline for a group fare. Pay only if you accept it.',
  },
];

export function Steps() {
  return (
    <section aria-labelledby="steps-title" className="container-page">
      <h2 id="steps-title" className="text-h3 text-gray-900">
        How it works
      </h2>
      <ol className="mt-6 grid gap-6 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="border-t border-gray-200 pt-5">
            <p className="text-sm font-medium text-blue-600 tabular">0{i + 1}</p>
            <p className="mt-2 font-medium text-gray-900">{s.title}</p>
            <p className="mt-1 text-sm text-gray-600">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
