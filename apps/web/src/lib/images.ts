import { PHOTOS } from '@/content/images.generated';

/** A self-hosted photo with its licence details (see src/content/image-credits.json). */
export interface Photo {
  src: string;
  width: number;
  height: number;
  blurDataURL: string;
  /** CSS object-position of the main subject, so crops keep it in frame. */
  focus: string;
  subject: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string;
  changes: string;
}

const bySrc = new Map(PHOTOS.map((p) => [p.src, p]));

export function photo(src: string): Photo | null {
  return bySrc.get(src) ?? null;
}

/** The landmark photo for an airport city code, or null when we have no licensed photo yet. */
export function cityPhoto(code: string): Photo | null {
  return photo(`/images/cities/${code.toLowerCase()}.jpg`);
}

export function allPhotos(): readonly Photo[] {
  return PHOTOS;
}

/** "Author · CC BY-SA 4.0" for a small caption next to a photo. */
export function shortCredit(p: Photo): string {
  return `${p.author} · ${p.license}`;
}
