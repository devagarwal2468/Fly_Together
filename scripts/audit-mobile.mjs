/* global window, document */ // callbacks passed to page.evaluate run in the browser
// Mobile web-quality audit: Chrome, Pixel 7 viewport, Slow-4G + 4x CPU (Lighthouse mobile defaults),
// fresh profile per load, median of 3 loads. axe-core WCAG 2.2 A/AA scan on the last load.
import { chromium, devices } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const [label, outFile, ...urls] = process.argv.slice(2);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
for (const url of urls) {
  const runs = [];
  let axe = null,
    error = null;
  for (let i = 0; i < 3; i++) {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], bypassCSP: true });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let jsBytes = 0,
      totalBytes = 0,
      requests = 0;
    const types = new Map();
    cdp.on('Network.responseReceived', (e) => types.set(e.requestId, e.type));
    cdp.on('Network.loadingFinished', (e) => {
      requests++;
      totalBytes += e.encodedDataLength;
      if (types.get(e.requestId) === 'Script') jsBytes += e.encodedDataLength;
    });
    await page.addInitScript(() => {
      window.__m = { lcp: 0, cls: 0, tbt: 0, fcp: 0 };
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__m.lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50);
      }).observe({ type: 'longtask', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (e.name === 'first-contentful-paint') window.__m.fcp = e.startTime;
      }).observe({ type: 'paint', buffered: true });
    });
    try {
      const resp = await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
      await page.waitForTimeout(5000); // settle: late LCP, long tasks, layout shifts
      const m = await page.evaluate(() => window.__m);
      const status = resp?.status();
      const title = await page.title();
      runs.push({
        status,
        title,
        ...m,
        jsKB: jsBytes / 1024,
        totalKB: totalBytes / 1024,
        requests,
      });
      if (i === 2) {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await page.addScriptTag({ content: AXE });
        axe = await page.evaluate(async () => {
          const r = await window.axe.run(document, {
            runOnly: {
              type: 'tag',
              values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
            },
          });
          return {
            violations: r.violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
            })),
            passes: r.passes.length,
          };
        });
      }
    } catch (e) {
      error = String(e).slice(0, 200);
    }
    await ctx.close();
  }
  const pick = (k) =>
    runs.length ? +median(runs.map((r) => r[k])).toFixed(k === 'cls' ? 3 : 0) : null;
  const row = {
    url,
    status: runs[0]?.status,
    title: runs[0]?.title,
    runs: runs.length,
    fcpMs: pick('fcp'),
    lcpMs: pick('lcp'),
    cls: pick('cls'),
    tbtMs: pick('tbt'),
    jsKB: pick('jsKB'),
    totalKB: pick('totalKB'),
    requests: pick('requests'),
    axe,
    error,
  };
  results.push(row);
  console.log(JSON.stringify(row));
}
await browser.close();
writeFileSync(outFile, JSON.stringify({ label, at: new Date().toISOString(), results }, null, 1));
