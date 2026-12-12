import { Inter, Plus_Jakarta_Sans } from 'next/font/google';

/** UI text. Only the latin file is preloaded; ₹ never renders in Inter (see <Money>). */
export const fontText = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

/** Display + money. latin-ext is preloaded because it carries the ₹ glyph (21 KiB). */
export const fontDisplay = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-jakarta',
  display: 'swap',
});
