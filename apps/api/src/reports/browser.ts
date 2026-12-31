import { type Browser, chromium } from 'playwright-core';

const TIMEOUT_MS = 45_000;
// The browser inherits only what it needs to start, never the application's settings.
const allowed = /^(path|home|userprofile|localappdata|appdata|programdata|programfiles.*|systemroot|windir|temp|tmp|tmpdir|lang)$/i;
const environment = () => Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => allowed.test(entry[0]) && entry[1] !== undefined));

function target(browser: string | undefined) {
  if (!browser) return process.platform === 'win32' ? { channel: 'msedge' } : {};
  return browser === 'chrome' || browser === 'msedge' ? { channel: browser } : { executablePath: browser };
}

let queue: Promise<unknown> = Promise.resolve();

/** Prints HTML to a PDF. Runs one at a time because each browser needs a few hundred megabytes. */
export function printPdf(html: string, browser?: string): Promise<Buffer> {
  const result = queue.then(() => print(html, browser));
  queue = result.catch(() => undefined);
  return result;
}

async function print(html: string, name?: string): Promise<Buffer> {
  const browser: Browser = await chromium.launch({ ...target(name), env: environment(), timeout: TIMEOUT_MS });
  const timer = setTimeout(() => void browser.close().catch(() => undefined), TIMEOUT_MS);
  try {
    // Reports contain text written by people and models, so scripts and network access are off.
    const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
    await context.route('**/*', (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: TIMEOUT_MS });
    await page.evaluate('document.fonts.ready.then(() => null)');
    return await page.pdf({
      format: 'A4', printBackground: true, tagged: true, outline: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:8px;color:#53625a;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '16mm', bottom: '18mm', left: '17mm', right: '17mm' },
    });
  } finally {
    clearTimeout(timer);
    await browser.close().catch(() => undefined);
  }
}
