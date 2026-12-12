/* global window, document, getComputedStyle */ // callbacks passed to page.evaluate run in the browser
// Visual design comparison: above-the-fold screenshots plus measured design facts (fonts, type sizes,
// colours by painted area, primary call-to-action contrast, small tap targets) for each URL, on a
// desktop (1440x900) and a phone (Pixel 7) viewport, in system Chrome.
// Usage: node scripts/design-compare.mjs <out.json> <screenshot-dir> <label>=<url> ...
// Screenshots of other companies' sites are for internal review only: keep them out of git.
import { chromium, devices } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [outFile, shotDir, ...targets] = process.argv.slice(2);
mkdirSync(shotDir, { recursive: true });

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { ...devices['Pixel 7'] },
};

/** Runs in the page: measures the first screen. */
function measure() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = '1'] = m[1].split(/[ ,/]+/).filter(Boolean);
    return { r: +r, g: +g, b: +b, a: +a };
  };
  const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return +((x + 0.05) / (y + 0.05)).toFixed(2);
  };
  const visible = (el) => {
    const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    if (!r) return false;
    const s = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < vh &&
      r.right > 0 &&
      r.left < vw &&
      s.visibility !== 'hidden' &&
      s.display !== 'none' &&
      +s.opacity > 0.05
    );
  };
  const clipArea = (r) =>
    Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) *
    Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));

  // Effective background: walk up to the first opaque background.
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.9) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };

  const all = [...document.querySelectorAll('body *')].filter(visible);

  // Colours by painted area (opaque backgrounds only; nested areas counted once each, so
  // a colour that is painted on top of another wins the overlap).
  const paint = new Map();
  for (const el of all) {
    const c = parse(getComputedStyle(el).backgroundColor);
    if (!c || c.a < 0.9) continue;
    const a = clipArea(el.getBoundingClientRect());
    if (a < 64) continue;
    paint.set(hex(c), (paint.get(hex(c)) || 0) + a);
  }
  const total = [...paint.values()].reduce((s, v) => s + v, 0) || 1;
  const palette = [...paint.entries()]
    .sort((p, q) => q[1] - p[1])
    .slice(0, 8)
    .map(([color, a]) => ({ color, share: +((100 * a) / total).toFixed(1) }));

  // Text: fonts, sizes, colours weighted by characters.
  const textEls = all.filter((el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1),
  );
  const fonts = new Map();
  const textColors = new Map();
  let minSize = Infinity;
  let lowContrast = 0;
  for (const el of textEls) {
    const s = getComputedStyle(el);
    const chars = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .reduce((k, n) => k + n.textContent.trim().length, 0);
    const fam = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    fonts.set(fam, (fonts.get(fam) || 0) + chars);
    const fc = parse(s.color);
    if (fc) {
      textColors.set(hex(fc), (textColors.get(hex(fc)) || 0) + chars);
      const size = parseFloat(s.fontSize);
      const bold = +s.fontWeight >= 700;
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      if (fc.a > 0.9 && contrast(fc, bgOf(el)) < need) lowContrast++;
    }
    minSize = Math.min(minSize, parseFloat(s.fontSize));
  }
  const top = (m, n) =>
    [...m.entries()]
      .sort((p, q) => q[1] - p[1])
      .slice(0, n)
      .map(([k]) => k);

  const h1 = [...document.querySelectorAll('h1')].find(visible);
  const h1s = h1 && getComputedStyle(h1);
  const body = getComputedStyle(document.body);

  // Primary call to action: the largest visible button/link with an opaque, non-white,
  // non-near-white background in the first screen.
  const ctas = all
    .filter((el) => el.matches('button, a, [role="button"], input[type="submit"]'))
    .map((el) => ({ el, bg: parse(getComputedStyle(el).backgroundColor) }))
    .filter(({ bg }) => bg && bg.a > 0.9 && lum(bg) < 0.85)
    .map((x) => ({ ...x, area: clipArea(x.el.getBoundingClientRect()) }))
    .sort((p, q) => q.area - p.area);
  let cta = null;
  if (ctas[0]) {
    const s = getComputedStyle(ctas[0].el);
    const fg = parse(s.color);
    const r = ctas[0].el.getBoundingClientRect();
    cta = {
      text: ctas[0].el.innerText.trim().slice(0, 40),
      background: hex(ctas[0].bg),
      color: fg && hex(fg),
      contrast: fg && contrast(fg, ctas[0].bg),
      height: Math.round(r.height),
      radius: s.borderRadius,
      fontWeight: s.fontWeight,
    };
  }

  // Interactive targets smaller than 24x24 CSS px (WCAG 2.2 SC 2.5.8 minimum, ignoring the
  // spacing exception, so this is an upper bound).
  const interactive = all.filter((el) =>
    el.matches('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"]'),
  );
  const small = interactive.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width < 24 || r.height < 24;
  }).length;

  return {
    title: document.title.slice(0, 80),
    bodyFont: body.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
    fontsByText: top(fonts, 4),
    h1: h1s
      ? {
          text: h1.innerText.trim().slice(0, 60),
          font: h1s.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
          size: h1s.fontSize,
          weight: h1s.fontWeight,
          lineHeight: h1s.lineHeight,
          letterSpacing: h1s.letterSpacing,
        }
      : null,
    bodySize: body.fontSize,
    smallestText: minSize === Infinity ? null : `${minSize}px`,
    textColors: top(textColors, 4),
    palette,
    cta,
    interactiveInFirstScreen: interactive.length,
    targetsUnder24px: small,
    textBelowContrastMinimum: lowContrast,
    textElements: textEls.length,
  };
}

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
for (const t of targets) {
  const i = t.indexOf('=');
  const label = t.slice(0, i);
  const url = t.slice(i + 1);
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ ...vp, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
    const page = await ctx.newPage();
    let entry = { label, url, viewport: vpName };
    try {
      const go = () => page.goto(url, { waitUntil: 'load', timeout: 90_000 });
      const resp = await go().catch(() => go()); // one retry for transient network errors
      await page.waitForTimeout(4000); // let client-side rendering and late banners settle
      entry.status = resp?.status() ?? null;
      entry.finalUrl = page.url();
      const shot = join(shotDir, `${label}-${vpName}.png`);
      await page.screenshot({ path: shot });
      entry.screenshot = shot;
      entry = { ...entry, ...(await page.evaluate(measure)) };
    } catch (e) {
      entry.error = String(e.message || e).split('\n')[0];
    }
    results.push(entry);
    console.log(label, vpName, entry.error ?? 'ok');
    await ctx.close();
  }
}
await browser.close();
writeFileSync(
  outFile,
  JSON.stringify(
    {
      measuredAt: new Date().toISOString(),
      browser: 'system Google Chrome (Playwright channel "chrome")',
      method:
        'first screen only; colours by opaque painted area; CTA = largest dark-background button/link',
      results: results.map(({ screenshot, ...r }) => ({
        ...r,
        screenshot: screenshot?.split('/').pop(),
      })),
    },
    null,
    2,
  ) + '\n',
);
