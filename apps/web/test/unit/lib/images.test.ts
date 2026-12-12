import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PHOTOS } from '@/content/images.generated';
import { allPhotos, cityPhoto, photo, shortCredit } from '@/lib/images';

const web = path.resolve(__dirname, '../../..');
const credits = JSON.parse(
  readFileSync(path.join(web, 'src/content/image-credits.json'), 'utf8'),
) as Array<{ file: string; license: string; author: string; sourceUrl: string }>;

/** Licences we may use on a public site without asking anyone: no NC, no ND. */
const ALLOWED = /^(CC0( 1\.0)?|Public domain|CC BY( \d\.\d)?|CC BY-SA( \d\.\d)?)$/i;

describe('photo licences (every photo on the site)', () => {
  it('uses only CC0, public domain, CC BY or CC BY-SA', () => {
    const bad = credits.filter((c) => !ALLOWED.test(c.license.trim()));
    expect(bad.map((c) => `${c.file}: ${c.license}`)).toEqual([]);
  });

  it('names an author and a source page for every photo', () => {
    for (const c of credits) {
      expect(c.author.trim(), c.file).not.toBe('');
      expect(c.sourceUrl, c.file).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it('has a file on disk for every credit, and a credit for every file in the manifest', () => {
    for (const c of credits)
      expect(existsSync(path.join(web, 'public', c.file)), c.file).toBe(true);
    expect(PHOTOS.map((p) => p.src).sort()).toEqual(credits.map((c) => c.file).sort());
  });
});

describe('photo lookup', () => {
  it('finds a city photo by airport code in any case, and returns null when there is none', () => {
    const anyCity = PHOTOS.find((p) => p.src.startsWith('/images/cities/'));
    if (anyCity) {
      const code = path.basename(anyCity.src, '.jpg');
      expect(cityPhoto(code.toUpperCase())).toBe(anyCity);
      expect(cityPhoto(code)).toBe(anyCity);
    }
    expect(cityPhoto('ZZZ')).toBeNull();
    expect(photo('/images/nope.jpg')).toBeNull();
    expect(allPhotos()).toBe(PHOTOS);
  });

  it('formats a short credit as "author · licence"', () => {
    expect(
      shortCredit({
        src: '/images/x.jpg',
        width: 1,
        height: 1,
        blurDataURL: '',
        focus: '50% 50%',
        subject: 'x',
        author: 'A. Photographer',
        license: 'CC BY-SA 4.0',
        licenseUrl: null,
        sourceUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
        changes: 'Resized',
      }),
    ).toBe('A. Photographer · CC BY-SA 4.0');
  });
});
