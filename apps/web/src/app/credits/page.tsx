import type { Metadata } from 'next';
import Image from 'next/image';
import { allPhotos } from '@/lib/images';

export const metadata: Metadata = {
  title: 'Photo credits',
  description: 'Who took the photos on FlyTogether India, and the licence each one is used under.',
};

/** Every photo on the site with its author, licence and source (required by CC BY / CC BY-SA). */
export default function CreditsPage() {
  const photos = allPhotos();
  return (
    <div className="container-page py-10 md:py-16">
      <p className="text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">Credits</p>
      <h1 className="mt-2 text-h1">Photo credits</h1>
      <p className="mt-3 max-w-2xl text-lg text-gray-600">
        The photos on this site come from Wikimedia Commons and are used under the licence shown
        next to each one. We resized them and converted them to JPEG, and pages may crop them to
        fit. None of these photographers is connected with FlyTogether India.
      </p>
      {photos.length === 0 ? (
        <p className="mt-8 text-gray-600">This site does not use any photos yet.</p>
      ) : (
        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((p) => (
            <li
              key={p.src}
              className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-gray-200"
            >
              <div className="relative aspect-[3/2] bg-gray-100">
                <Image
                  src={p.src}
                  alt={p.subject}
                  fill
                  sizes="(min-width: 1024px) 384px, (min-width: 640px) 50vw, 100vw"
                  placeholder="blur"
                  blurDataURL={p.blurDataURL}
                  className="object-cover"
                  style={{ objectPosition: p.focus }}
                />
              </div>
              <dl className="space-y-1 p-4 text-sm">
                <dt className="sr-only">Subject</dt>
                <dd className="font-semibold text-navy-900">{p.subject}</dd>
                <dt className="sr-only">Author</dt>
                <dd className="text-gray-700">{p.author}</dd>
                <dt className="sr-only">Licence</dt>
                <dd>
                  {p.licenseUrl ? (
                    <a
                      href={p.licenseUrl}
                      rel="license noopener noreferrer"
                      target="_blank"
                      className="font-medium text-navy-600 underline underline-offset-2"
                    >
                      {p.license}
                    </a>
                  ) : (
                    <span className="font-medium text-gray-700">{p.license}</span>
                  )}
                  <span className="text-gray-600"> · {p.changes}</span>
                </dd>
                <dt className="sr-only">Source</dt>
                <dd>
                  <a
                    href={p.sourceUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                    className="font-medium text-navy-600 underline underline-offset-2"
                  >
                    Source on Wikimedia Commons
                  </a>
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
