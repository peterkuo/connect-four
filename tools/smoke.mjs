import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const ALLOW_RE = /^(index\.html|offline\.html|versions\.js|history\/(?:index\.json|v\d{3,}\.html)|LICENSE|download\.js|style\.css|engine\.js|ai\.js|classics\.js|qr\.js|pvp\.js|app\.js|version\.js|locales\.js|site\.js|sitemap\.xml|sw\.js|manifest\.webmanifest|icons\/app-\d+\.png)$/;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

async function checkRemoteUrl(baseUrl) {
  const expected = readFileSync(new URL('../version.js', import.meta.url), 'utf8').match(/RELEASE\s*=\s*'([^']+)'/)?.[1] || '';
  const target = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [home, ver, offline] = await Promise.all([
    fetch(target),
    fetch(target + 'version.js'),
    fetch(target + 'offline.html')
  ]);
  const issues = [];
  if (!home.ok) issues.push(`index HTTP ${home.status}`);
  if (!ver.ok) issues.push(`version.js HTTP ${ver.status}`);
  if (!offline.ok) issues.push(`offline.html HTTP ${offline.status}`);
  const verText = ver.ok ? await ver.text() : '';
  if (expected && !verText.includes(expected)) issues.push(`version mismatch: expected ${expected}`);
  if (issues.length) {
    console.error('FAIL pages-smoke:', issues.join('; '));
    process.exit(1);
  }
  console.log(`PASS pages-smoke: ${target} (${expected || 'ok'}, index/version/offline 200)`);
}

async function runBrowserSmoke() {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('FAIL smoke: playwright not installed. Run inside GitHub Actions or install playwright.');
    process.exit(1);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (ALLOW_RE.test(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8' });
        res.end(data);
        return;
      } catch { /* fallthrough 404 */ }
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  const browser = await playwright.chromium.launch();
  const failures = [];
  const viewports = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  try {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${vp.name}] console.error: ${msg.text()}`); });
      page.on('pageerror', err => failures.push(`[${vp.name}] pageerror: ${err.message}`));
      page.on('response', res => { if (res.status() >= 400) failures.push(`[${vp.name}] HTTP ${res.status()}: ${res.url()}`); });

      await page.goto(url, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) failures.push(`[${vp.name}] horizontal overflow detected`);

      const controlsOk = await page.evaluate(() => {
        const ids = ['boardSvg', 'quickShareBtn', 'help', 'undoBtn', 'newGameBtn', 'menuBtn'];
        return ids.every(id => {
          const r = document.getElementById(id)?.getBoundingClientRect();
          return Boolean(r && r.width > 0 && r.height > 0);
        });
      });
      if (!controlsOk) failures.push(`[${vp.name}] core controls missing or zero-sized`);

      // Drop a disc via keyboard '4' and confirm move log updates
      await page.keyboard.press('4');
      await page.waitForTimeout(350);
      const chipsAfterMove = await page.locator('#moveLog .move-chip').count();
      if (chipsAfterMove < 2) failures.push(`[${vp.name}] drop move did not record in #moveLog`);

      // Test Help shortcut (?) and Share dialog
      await page.keyboard.press('?');
      if (!(await page.locator('#helpDialog[open]').count())) failures.push(`[${vp.name}] ? shortcut did not open help`);
      await page.keyboard.press('Escape');
      await page.click('#quickShareBtn');
      if (!(await page.locator('#shareDialog[open]').count())) failures.push(`[${vp.name}] #quickShareBtn did not open shareDialog`);
      await page.keyboard.press('Escape');

      // Test corrupt localStorage graceful fallback + reload persistence
      await page.evaluate(() => {
        localStorage.setItem('connect-four.prefs', '{corrupt-json');
        localStorage.setItem('connect-four.aiLevel', '5');
      });
      await page.reload({ waitUntil: 'networkidle' });
      const lv = await page.locator('#levelSelect').inputValue();
      if (lv !== '5') failures.push(`[${vp.name}] legacy/corrupt prefs recovery expected level 5, got ${lv}`);

      await page.selectOption('#levelSelect', '2');
      await page.reload({ waitUntil: 'networkidle' });
      const lv2 = await page.locator('#levelSelect').inputValue();
      if (lv2 !== '2') failures.push(`[${vp.name}] persisted level 2 did not survive reload, got ${lv2}`);

      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(`FAIL smoke (${failures.length} issues):\n` + failures.join('\n'));
    process.exit(1);
  }
  console.log('PASS smoke: desktop(1280x800) + mobile(390x844), 0 console/pageerror, 0 HTTP>=400, 0 overflow, core+share+prefs OK');
}

const urlFlag = process.argv.indexOf('--url');
if (urlFlag !== -1 && process.argv[urlFlag + 1]) {
  await checkRemoteUrl(process.argv[urlFlag + 1]);
} else {
  await runBrowserSmoke();
}
