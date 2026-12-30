#!/usr/bin/env node
/**
 * Local Playwright visual & integrity check against `npm run preview`.
 * Captures all views (desktop + mobile) and checks console/page errors,
 * HTTP >= 400 responses, broken images, horizontal overflow, SEO/meta tags,
 * Ankama legal footer, and key onboarding/tour regressions.
 *
 * Output saved to `.impeccable/visual-check/` (screenshots + report.md + report.json)
 * for direct inspection with `/impeccable`.
 *
 * Usage:
 *   npm run check:visual
 *   npm run check:visual -- --build
 *   npm run check:visual -- --desktop-only
 *   npm run check:visual -- --mobile-only
 *   npm run check:visual -- --url http://127.0.0.1:4173
 *   npm run check:visual -- --port 4175
 *   npm run check:visual -- --filter guide
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';

const ROOT_DIR = process.cwd();
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');
const OUT_DIR = path.join(ROOT_DIR, '.impeccable', 'visual-check');

const VIEWPORTS = {
  desktop: { width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 },
};

function parseArgs(argv) {
  const opts = {
    build: false,
    url: null,
    port: 4173,
    viewports: ['desktop', 'mobile'],
    filter: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--build') opts.build = true;
    else if (arg === '--desktop-only') opts.viewports = ['desktop'];
    else if (arg === '--mobile-only') opts.viewports = ['mobile'];
    else if (arg === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (arg === '--port' && argv[i + 1]) opts.port = Number(argv[++i]) || 4173;
    else if (arg === '--filter' && argv[i + 1]) opts.filter = argv[++i].toLowerCase();
  }
  return opts;
}

function runSyncNpm(args) {
  const isWin = process.platform === 'win32';
  const res = spawnSync(isWin ? 'npm.cmd' : 'npm', args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.status !== 0) {
    throw new Error(`npm ${args.join(' ')} failed with exit code ${res.status}`);
  }
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer(port) {
  const isWin = process.platform === 'win32';
  const child = spawn(
    isWin ? 'npm.cmd' : 'npm',
    ['run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: isWin,
    }
  );

  let stderrBuf = '';
  child.stderr?.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  const stop = () =>
    new Promise((resolve) => {
      if (!child || child.exitCode !== null) return resolve();
      if (isWin) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        return resolve();
      }
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 2000);
    });

  return { child, stop, getStderr: () => stderrBuf };
}

async function waitForUiSettled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;

    // Eagerly trigger lazy-loaded images so full-page screenshots render every asset
    // and genuine broken images are distinguished from below-the-fold lazy images.
    const imgs = Array.from(document.querySelectorAll('img'));
    const pending = [];
    for (const img of imgs) {
      if (img.loading === 'lazy') {
        img.loading = 'eager';
      }
      if (!img.complete) {
        pending.push(
          new Promise((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            setTimeout(done, 4000);
          })
        );
      }
    }
    if (pending.length > 0) {
      await Promise.all(pending);
    }

    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.waitForTimeout(150);
}

async function inspectCurrentView(page, { expectFooter = true } = {}) {
  return page.evaluate(({ checkFooter }) => {
    const docEl = document.documentElement;
    const overflowPx = Math.max(0, Math.round(docEl.scrollWidth - window.innerWidth));

    const brokenImages = [];
    for (const img of Array.from(document.querySelectorAll('img'))) {
      const style = window.getComputedStyle(img);
      const rect = img.getBoundingClientRect();
      const visible =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity || '1') > 0 &&
        (rect.width > 0 || rect.height > 0);
      if (visible && (!img.complete || img.naturalWidth === 0)) {
        brokenImages.push(img.getAttribute('src') || '(no-src)');
      }
    }

    const footerEl = document.querySelector('footer');
    const footerOk = !checkFooter || Boolean(footerEl && /Ankama Studio/i.test(footerEl.textContent || ''));

    return {
      overflowPx,
      brokenImages,
      footerOk,
      scrollHeight: docEl.scrollHeight,
    };
  }, { checkFooter: expectFooter });
}

async function inspectHeadMetadata(page) {
  return page.evaluate(() => {
    const title = document.title.trim();
    const desc = document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() || '';
    const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() || '';
    const ogDesc = document.querySelector('meta[property="og:description"]')?.getAttribute('content')?.trim() || '';
    const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content')?.trim() || '';
    const twitterCard = document.querySelector('meta[name="twitter:card"]')?.getAttribute('content')?.trim() || '';

    const missing = [];
    if (!title) missing.push('<title>');
    if (!desc) missing.push('meta[name="description"]');
    if (!ogTitle) missing.push('meta[property="og:title"]');
    if (!ogDesc) missing.push('meta[property="og:description"]');
    if (!ogImage) missing.push('meta[property="og:image"]');
    if (!twitterCard) missing.push('meta[name="twitter:card"]');

    return { title, missing };
  });
}

async function runSuiteForViewport(browser, baseUrl, viewportName, filter) {
  const vp = VIEWPORTS[viewportName];
  const vpOutDir = path.join(OUT_DIR, viewportName);
  fs.mkdirSync(vpOutDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    deviceScaleFactor: vp.deviceScaleFactor,
    reducedMotion: 'reduce',
    locale: 'fr-FR',
  });

  const page = await context.newPage();

  // Track errors scoped per shot
  let stepConsoleErrors = [];
  let stepPageErrors = [];
  let stepFailedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      stepConsoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    stepPageErrors.push(err.message || String(err));
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      stepFailedRequests.push(`${status} ${res.url()}`);
    }
  });

  const resetTrackers = () => {
    stepConsoleErrors = [];
    stepPageErrors = [];
    stepFailedRequests = [];
  };

  const results = [];
  let metaCheck = null;

  const capture = async (id, label, { fullPage = true, expectFooter = true, customChecks } = {}) => {
    if (filter && !id.toLowerCase().includes(filter) && !label.toLowerCase().includes(filter)) {
      resetTrackers();
      return;
    }

    await waitForUiSettled(page);
    const domCheck = await inspectCurrentView(page, { expectFooter });
    const customErrors = [];
    if (customChecks) {
      await customChecks(customErrors);
    }

    const fileName = `${id}.png`;
    const filePath = path.join(vpOutDir, fileName);
    await page.screenshot({ path: filePath, fullPage });

    const issues = [];
    if (stepConsoleErrors.length > 0) issues.push(`console.error (${stepConsoleErrors.length}): ${stepConsoleErrors[0]}`);
    if (stepPageErrors.length > 0) issues.push(`pageerror (${stepPageErrors.length}): ${stepPageErrors[0]}`);
    if (stepFailedRequests.length > 0) issues.push(`HTTP>=400 (${stepFailedRequests.length}): ${stepFailedRequests[0]}`);
    if (domCheck.brokenImages.length > 0) issues.push(`broken img: ${domCheck.brokenImages.join(', ')}`);
    if (domCheck.overflowPx > 1) issues.push(`horizontal overflow: +${domCheck.overflowPx}px`);
    if (!domCheck.footerOk) issues.push('missing Ankama legal footer');
    for (const err of customErrors) issues.push(err);

    const record = {
      id,
      label,
      viewport: viewportName,
      screenshot: `${viewportName}/${fileName}`,
      ok: issues.length === 0,
      overflowPx: domCheck.overflowPx,
      scrollHeight: domCheck.scrollHeight,
      brokenImages: domCheck.brokenImages,
      consoleErrors: [...stepConsoleErrors],
      pageErrors: [...stepPageErrors],
      failedRequests: [...stepFailedRequests],
      issues,
    };

    results.push(record);
    const icon = record.ok ? 'PASS' : 'FAIL';
    console.log(
      `  [${icon}] [${viewportName}] ${id} — ${label}${issues.length ? ` -> ${issues.join(' | ')}` : ''}`
    );
    resetTrackers();
  };

  try {
    // =========================================================================
    // 1. VIRGIN SESSION: Welcome modal -> Guide Ch.01..03 -> Beginner Checklist
    // =========================================================================
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    metaCheck = await inspectHeadMetadata(page);

    await page.locator('#onboarding-welcome-title').waitFor({ state: 'visible' });
    await capture('01-welcome-modal', 'Modale de bienvenue (session vierge)', {
      fullPage: false,
    });

    // Guide Ch. 01 -> 02 -> 03
    await page.getByRole('button', { name: /Débuter l'élevage/i }).click();
    await page.locator('#guide-panel-debuter').waitFor({ state: 'visible' });
    await capture('02-guide-ch01-debuter', 'Guide Ch. 01 — Débuter & Capture');

    await page.locator('#guide-tab-enclos').click();
    await page.locator('#guide-panel-enclos').waitFor({ state: 'visible' });
    await capture('03-guide-ch02-enclos', 'Guide Ch. 02 — Enclos & Sérénité');

    // Wander away to 1 Étable while guideProgress is active -> verify breadcrumb pill + empty-state resume CTA
    await page.locator('[data-tutorial="nav-stable"]').click();
    await waitForUiSettled(page);
    await capture('03b-guide-breadcrumb-stable', 'Fil d’Ariane Guide actif sur 1 Étable', {
      customChecks: async (errors) => {
        const pillText = await page.locator('[data-tutorial="nav-guide"]').textContent();
        if (!pillText || !pillText.includes('2/3')) {
          errors.push(`Pastille Guide attendue "2/3", reçu: "${pillText ?? ''}"`);
        }
        const resumeVisible = await page.getByRole('button', { name: /Reprendre le Guide — Ch\. 02/i }).isVisible();
        if (!resumeVisible) {
          errors.push('Bouton "Reprendre le Guide — Ch. 02" absent dans 1 Étable');
        }
      },
    });
    await page.locator('[data-tutorial="nav-guide"]').click();
    await page.locator('#guide-panel-enclos').waitFor({ state: 'visible' });

    await page.locator('#guide-tab-reproduction').click();
    await page.locator('#guide-panel-reproduction').waitFor({ state: 'visible' });
    await capture('04-guide-ch03-reproduction', 'Guide Ch. 03 — Reproduction & Clonage');

    // Launch beginner checklist from Guide Ch. 03 -> lands on 1 Étable (Captures G1)
    await page.getByRole('button', { name: /Lancer directement ma 1re boucle/i }).click();
    await page.locator('section[aria-label="Checklist débutant pas-à-pas"]').waitFor({ state: 'visible' });
    await capture('05-beginner-checklist-captures', '1 Étable (Captures G1) + Checklist débutant', {
      customChecks: async (errors) => {
        const quickStartVisible = await page.locator('section[aria-label="Démarrage rapide"]').isVisible();
        if (quickStartVisible) {
          errors.push('Doublon: bandeau "Démarrage rapide" visible avec la Checklist débutant');
        }
        const dupImportCta = await page.locator('[data-tutorial="stable-go-mating"]').isVisible();
        if (dupImportCta) {
          errors.push('Doublon: CTA "Importer mon étable" visible sur Captures G1 vide');
        }
      },
    });

    // Check Fécondes sub-tab while Beginner Checklist is active (no inline empty-stable banner duplicate)
    await page.getByRole('button', { name: /Fécondes \(Prêtes\)/i }).click();
    await capture('06-beginner-checklist-fecond-empty', '1 Étable (Fécondes vide) + Checklist sans doublon', {
      customChecks: async (errors) => {
        const inlineGuide = await page.getByText(/Étable vide : saisis tes G1/i).isVisible();
        if (inlineGuide) {
          errors.push('Doublon: bandeau inline "Étable vide" visible avec la Checklist débutant');
        }
      },
    });

    // =========================================================================
    // 2. DIRECT ACCESS EMPTY STATES: Stable Captures, Import Drawer, Empty Enclosure
    // =========================================================================
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Accéder directement à l'outil/i }).click();
    await page.locator('section[aria-label="Démarrage rapide"]').waitFor({ state: 'visible' });
    await capture('07-empty-stable-direct', '1 Étable vide (accès direct + Démarrage rapide)', {
      customChecks: async (errors) => {
        const dupImportCta = await page.locator('[data-tutorial="stable-go-mating"]').isVisible();
        if (dupImportCta) {
          errors.push('Doublon: bouton "Importer mon étable" affiché à côté de "Importer"');
        }
      },
    });

    await page.locator('[data-tutorial="stable-import-btn"]').click();
    await page.getByRole('heading', { name: /Import de l’étable/i }).waitFor({ state: 'visible' });
    await capture('08-empty-stable-import-drawer', '1 Étable — Tiroir Import');
    await page.getByRole('button', { name: /Fermer le panneau d’import/i }).click();

    await page.locator('[data-tutorial="nav-enclosure"]').click();
    await page.getByText(/Aucune monture non féconde utile/i).waitFor({ state: 'visible' });
    await capture('09-empty-enclosure', '2 Enclos — État vide');

    // Verify "1 Étable (Stock)" opens Fécondes (not Captures G1)
    await page.getByRole('button', { name: /1 Étable \(Stock\)/i }).click();
    await waitForUiSettled(page);
    const fecondPressed = await page
      .getByRole('button', { name: /Fécondes \(Prêtes\)/i })
      .getAttribute('aria-pressed');
    if (fecondPressed !== 'true') {
      results.push({
        id: '09b-enclosure-stock-link',
        label: 'Lien "1 Étable (Stock)" depuis 2 Enclos vide',
        viewport: viewportName,
        screenshot: null,
        ok: false,
        overflowPx: 0,
        scrollHeight: 0,
        brokenImages: [],
        consoleErrors: [],
        pageErrors: [],
        failedRequests: [],
        issues: ['"1 Étable (Stock)" n\'a pas basculé sur le sous-onglet Fécondes'],
      });
    }

    // =========================================================================
    // 3. POPULATED DEMO VIEWS: All 7 Élevage tabs + Enclos & Timers + Settings
    // =========================================================================
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Ou explorer librement/i }).click();
    await page.locator('div[aria-label="Mode démo"]').waitFor({ state: 'visible' });

    await page.locator('[data-tutorial="stable-captures-tab"]').click();
    await capture('10-demo-stable-captures', '1 Étable — Captures G1 (données démo)');

    await page.getByRole('button', { name: /Fécondes \(Prêtes\)/i }).click();
    await capture('11-demo-stable-fecond', '1 Étable — Fécondes (données démo)');

    await page.locator('[data-tutorial="nav-enclosure"]').click();
    await capture('12-demo-enclosure', '2 Enclos (données démo)');

    await page.locator('[data-tutorial="nav-mating"]').click();
    await capture('13-demo-mating', '3 Accoupler (données démo)');

    await page.locator('[data-tutorial="nav-cloning"]').click();
    await capture('14-demo-cloning', '4 Cloner (données démo)');

    await page.locator('[data-tutorial="nav-achievements"]').click();
    await capture('15-demo-achievements', 'Succès G1–G10 (données démo)');

    await page.locator('[data-tutorial="nav-tree"]').click();
    await capture('16-demo-tree', 'Arbre généalogique (données démo)');

    // Workspace 2: Enclos & Timers
    await page.locator('[data-tutorial="workspace-mode-enclos"]').click();
    await capture('17-enclos-timers', 'Workspace Enclos & Timers');

    // Settings modal (from Élevage mode)
    await page.getByRole('button', { name: /^Élevage$/i }).click();
    await page.locator('header button[aria-label^="Ouvrir les réglages"]').click();
    await page.locator('[role="dialog"]').waitFor({ state: 'visible' });
    await capture('18-settings-modal', 'Modale Réglages', { fullPage: false });
    await page.keyboard.press('Escape');

    // =========================================================================
    // 4. GUIDED TOUR (8 steps): Non-overlapping bubble + Visite terminée -> Checklist
    // =========================================================================
    await page.locator('div[aria-label="Mode démo"] button:has-text("Lancer le tour")').click();
    await page.locator('[data-tutorial-overlay="true"]').waitFor({ state: 'visible' });
    await capture('19-tour-step-01-species', 'Tour guidé — Étape 1/8 (Espèces & Objectif)', {
      fullPage: false,
    });

    // Step 2/8: 1 Étable (actions header)
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('19b-tour-step-02-stable', 'Tour guidé — Étape 2/8 (1 Étable)', {
      fullPage: false,
    });

    // Step 3/8: Captures G1 (first capture card)
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('20-tour-step-03-captures', 'Tour guidé — Étape 3/8 (Captures G1)', {
      fullPage: false,
    });

    // Step 4/8: 2 Enclos
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('20b-tour-step-04-enclosure', 'Tour guidé — Étape 4/8 (2 Enclos)', {
      fullPage: false,
    });

    // Step 5/8: 3 Accoupler
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('21-tour-step-05-mating', 'Tour guidé — Étape 5/8 (3 Accoupler)', {
      fullPage: false,
    });

    // Step 6/8: 4 Cloner
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('21b-tour-step-06-cloning', 'Tour guidé — Étape 6/8 (4 Cloner)', {
      fullPage: false,
    });

    // Step 7/8: Succès & Arbre
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('21c-tour-step-07-achievements-tree', 'Tour guidé — Étape 7/8 (Succès & Arbre)', {
      fullPage: false,
    });

    // Step 8/8: Enclos & Timers
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Suivant")').click();
    await page.waitForTimeout(180);
    await capture('22-tour-step-08-enclos-timers', 'Tour guidé — Étape 8/8 (Enclos & Timers)', {
      fullPage: false,
    });

    // Finish tour -> verify Visite terminée modal and primary Checklist CTA
    await page.locator('[data-tutorial-overlay="true"] button:has-text("Terminer")').click();
    await page.locator('#tutorial-choice-title').waitFor({ state: 'visible' });
    await capture('23-tour-choice-modal', 'Modale Visite terminée (couture Checklist)', {
      fullPage: false,
    });

    await page.getByRole('button', { name: /Lancer ma 1re boucle/i }).click();
    await page.locator('section[aria-label="Checklist débutant pas-à-pas"]').waitFor({ state: 'visible' });
    await waitForUiSettled(page);
    const quickStartAfterTour = await page.locator('section[aria-label="Démarrage rapide"]').isVisible();
    if (quickStartAfterTour) {
      results.push({
        id: '23b-tour-checklist-no-quickstart',
        label: 'Après Visite terminée → Checklist (pas de Démarrage rapide)',
        viewport: viewportName,
        screenshot: null,
        ok: false,
        overflowPx: 0,
        scrollHeight: 0,
        brokenImages: [],
        consoleErrors: [],
        pageErrors: [],
        failedRequests: [],
        issues: ['"Démarrage rapide" visible après lancement de la Checklist depuis Visite terminée'],
      });
    }
  } finally {
    await context.close();
  }

  return { results, metaCheck };
}

function writeReports(allResults, metaCheck, baseUrl, durationMs) {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const passed = allResults.filter((r) => r.ok).length;
  const failed = allResults.length - passed;

  const summary = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    durationMs,
    metaCheck,
    totals: { total: allResults.length, passed, failed },
    results: allResults,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'report.json'),
    JSON.stringify(summary, null, 2),
    'utf8'
  );

  const lines = [
    '# Visual Check Report — Élevage.opti',
    '',
    `- **Date :** ${summary.generatedAt}`,
    `- **URL :** ${baseUrl}`,
    `- **Durée :** ${(durationMs / 1000).toFixed(1)}s`,
    `- **Résultat :** ${passed}/${allResults.length} vues OK${failed > 0 ? ` (**${failed} échec(s)**)` : ''}`,
    `- **Meta/SEO :** ${metaCheck?.missing?.length ? `Manquant : ${metaCheck.missing.join(', ')}` : `OK (\`${metaCheck?.title ?? ''}\`)`}`,
    '',
    '| Statut | Viewport | Vue | Hauteur | Overflow | Capture | Diagnostics |',
    '| --- | --- | --- | ---: | ---: | --- | --- |',
  ];

  for (const r of allResults) {
    const status = r.ok ? 'PASS' : '**FAIL**';
    const shotLink = r.screenshot ? `[${r.screenshot}](./${r.screenshot})` : '—';
    const diag = r.issues.length ? r.issues.join('<br>') : 'OK';
    lines.push(
      `| ${status} | ${r.viewport} | ${r.id} (${r.label}) | ${r.scrollHeight}px | ${r.overflowPx}px | ${shotLink} | ${diag} |`
    );
  }

  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), lines.join('\n') + '\n', 'utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();

  if (opts.build || !fs.existsSync(DIST_INDEX)) {
    console.log('[visual-check] Running npm run build...');
    runSyncNpm(['run', 'build']);
  }

  let server = null;
  const baseUrl = opts.url || `http://127.0.0.1:${opts.port}`;

  if (!opts.url) {
    console.log(`[visual-check] Starting npm run preview on ${baseUrl}...`);
    server = startPreviewServer(opts.port);
    try {
      await waitForServer(baseUrl);
    } catch (err) {
      await server.stop();
      throw new Error(`${err.message}\n${server.getStderr()}`);
    }
  } else {
    console.log(`[visual-check] Using existing server at ${baseUrl}`);
    await waitForServer(baseUrl);
  }

  let browser;
  const allResults = [];
  let metaCheck = null;

  try {
    browser = await chromium.launch({ headless: true });

    for (const vpName of opts.viewports) {
      console.log(`\n[visual-check] Viewport: ${vpName} (${VIEWPORTS[vpName].width}x${VIEWPORTS[vpName].height})`);
      const { results, metaCheck: vpMeta } = await runSuiteForViewport(
        browser,
        baseUrl,
        vpName,
        opts.filter
      );
      allResults.push(...results);
      if (!metaCheck && vpMeta) metaCheck = vpMeta;
    }
  } finally {
    if (browser) await browser.close();
    if (server) await server.stop();
  }

  const durationMs = Date.now() - startedAt;
  writeReports(allResults, metaCheck, baseUrl, durationMs);

  const failed = allResults.filter((r) => !r.ok);
  const metaFailed = Boolean(metaCheck?.missing?.length);

  console.log(`\n[visual-check] Report written to ${path.relative(ROOT_DIR, path.join(OUT_DIR, 'report.md'))}`);
  console.log(
    `[visual-check] Summary: ${allResults.length - failed.length}/${allResults.length} passed in ${(durationMs / 1000).toFixed(1)}s`
  );

  if (metaFailed) {
    console.error(`[visual-check] Missing head meta tags: ${metaCheck.missing.join(', ')}`);
  }

  if (failed.length > 0 || metaFailed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[visual-check] Fatal error:', err);
  process.exitCode = 1;
});
