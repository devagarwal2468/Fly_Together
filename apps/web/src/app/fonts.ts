import { Inter, Plus_Jakarta_Sans } from 'next/font/google';

/**
 * UI text. Only the latin file is preloaded; ₹ never renders in Inter (see <Money>).
 * `optional`, not `swap`: measured on /search (Pixel 7, Slow 4G, 4x CPU), the late swap re-wrapped
 * the summary line from 2 lines to 1 and shifted the form and results (CLS 0.305). With
 * `optional` a slow first visit keeps the metric-matched fallback for that page; the file is still
 * preloaded and cached, so later pages use Inter.
 */
export const fontText = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'optional',
});

/** Display + money. latin-ext is preloaded because it carries the ₹ glyph (21 KiB). */
export const fontDisplay = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jakarta',
  display: 'swap',
});
