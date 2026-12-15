import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildApp } from '../src/app.js';
import { Client } from '../src/client.js';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const browserAvailable = (() => { try { return existsSync(chromium.executablePath()); } catch { return false; } })();

test('diagrams in Chromium: Compact Dagre flowchart, roles, zero clipping, pan/zoom, dark mode, lazy ELK, sketch, mixed types and errors', {
  skip: (!browserAvailable || !existsSync(path.join(root, 'libs/dist/diagram.js'))) && 'Chromium or libs/dist not available',
}, async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artifact-diagrams-'));
  const app = await buildApp({ dataDir, publicUrl: 'http://127.0.0.1', libsDir: path.join(root, 'libs/dist'), previews: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });

  const dir = path.join(dataDir, '_page');
  await mkdir(dir, { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(dir, 'kit'), { recursive: true });

  await writeFile(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Flowchart</title><link rel="stylesheet" href="kit/kit.css"><link rel="stylesheet" href="kit/themes/clean/clean.css"><script src="kit/kit.js" defer></script></head><body><main class="wrap section">
  <div id="flow" data-diagram data-width="wide"><script type="text/plain">flowchart LR
  subgraph edge["Edge Layer: Public Ingress & Token Verification"]
    Web(["Web Client\\nSPA"]):::frontend --> Auth["Token Signer\\nEd25519"]:::security
  end
  subgraph core["Core Services: Gateway API & WAL Storage"]
    Auth -- "verified token" --> API["Gateway API\\nHTTP/2"]:::backend
    API --> DB[("Primary DB\\nWAL mode")]:::database
  end</script></div>
  <div style="height:1400px"></div>
</main></body></html>`);

  await writeFile(path.join(dir, 'mixed.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mixed</title><link rel="stylesheet" href="kit/kit.css"><link rel="stylesheet" href="kit/themes/clean/clean.css"><script src="kit/kit.js" defer></script></head><body><main class="wrap section">
  <div id="elk" data-diagram data-layout="elk"><script type="text/plain">flowchart LR
  subgraph ingest["Ingest Pipeline"]
    Src["Source Feed\\nJSON"]:::external --> Val["Schema Check\\nStrict"]:::security
  end
  subgraph storage["Archive Storage"]
    Store[("Archive DB\\nIndexed")]:::database
  end
  Val -- "valid" --> Store</script></div>
  <div id="sketch" data-diagram data-look="sketch"><script type="text/plain">flowchart LR
  A[Draft] --> B([Publish])</script></div>
  <div id="seq" data-diagram><script type="text/plain">sequenceDiagram
  participant A as Client
  participant S as Server
  Note over A: prepares update
  alt ok
    A->>S: publish
    S-->>A: 200 OK
  end</script></div>
  <div id="state" data-diagram><script type="text/plain">stateDiagram-v2
  [*] --> Draft
  Draft --> Review: submit
  Review --> Draft: request changes</script></div>
  <div id="er" data-diagram><script type="text/plain">erDiagram
  ARTIFACT ||--o{ VERSION : has</script></div>
  <div id="bad" data-diagram><script type="text/plain">flowchart LR
  A --> B[broken</script></div>
</main></body></html>`);

  await new Client(origin).publish(dir, { slug: 'diag-test', title: 'Diag Test', description: 'Test', entry: 'index.html', notice: false, excludes: [] });

  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const reqs: string[] = [];
    page.on('request', req => { const p = new URL(req.url()).pathname; if (p.startsWith('/_artifact/libs/')) reqs.push(p); });

    await page.goto(`${origin}/artifacts/diag-test/`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const el = document.querySelector('#flow');
      return el?.getAttribute('data-state') === 'ready' && !el.hasAttribute('data-drawing');
    }, { timeout: 15000 });

    // 1. No ELK chunk loaded when no data-layout="elk" diagram is on the page.
    assert.equal(reqs.filter(p => p.includes('elk')).length, 0, `Dagre-only page loaded ELK chunk: ${reqs.join(', ')}`);

    // Inspect SVG rendering in light mode: cylinder path, Warm Amber security stroke, Ocean Cyan backend stroke, newline conversion, zero clipping, hidden empty edge labels.
    const inspectFlow = () => page.evaluate(() => {
      const svg = document.querySelector('#flow .vnm-world svg')!;
      const nodes = Array.from(svg.querySelectorAll('g.node'));
      const dbNode = nodes.find(n => (n.textContent || '').includes('Primary DB'));
      const authNode = nodes.find(n => (n.textContent || '').includes('Token Signer'));
      const apiNode = nodes.find(n => (n.textContent || '').includes('Gateway API'));
      const dbPaths = dbNode ? dbNode.querySelectorAll('path').length : 0;
      const dbDirectRects = dbNode ? dbNode.querySelectorAll(':scope > rect').length : -1;
      const authShape = authNode?.querySelector('rect, path, polygon') as SVGElement | null;
      const authStroke = authShape ? getComputedStyle(authShape).stroke : '';
      const apiShape = apiNode?.querySelector('rect, path, polygon') as SVGElement | null;
      const apiStroke = apiShape ? getComputedStyle(apiShape).stroke : '';

      const clipped: Array<{ text: string; scrollWidth: number; width: number; scrollHeight: number; height: number }> = [];
      let nonEmptyFoCount = 0;
      for (const fo of Array.from(svg.querySelectorAll('foreignObject'))) {
        const child = fo.firstElementChild as HTMLElement | null;
        if (!child || !(child.textContent || '').trim()) continue;
        nonEmptyFoCount++;
        const width = parseFloat(fo.getAttribute('width') || '0');
        const height = parseFloat(fo.getAttribute('height') || '0');
        if (child.scrollWidth > width + 1.5 || child.scrollHeight > height + 2) {
          clipped.push({
            text: child.textContent.trim(),
            scrollWidth: child.scrollWidth,
            width,
            scrollHeight: child.scrollHeight,
            height,
          });
        }
      }

      const edgeLabels = Array.from(svg.querySelectorAll('g.edgeLabel')) as SVGGElement[];
      const emptyEdgeLabels = edgeLabels.filter(el => !(el.textContent || '').trim());
      const visibleEmptyEdgeLabels = emptyEdgeLabels.filter(el => getComputedStyle(el).display !== 'none').length;

      const legendEl = document.querySelector('#flow .vnm-toolbar .vnm-role-legend') as HTMLElement | null;
      const legendRect = legendEl?.getBoundingClientRect();
      const legendVisible = Boolean(
        legendEl &&
        getComputedStyle(legendEl).display !== 'none' &&
        legendRect &&
        legendRect.width > 0 &&
        legendRect.height > 0,
      );
      const legendItems = legendEl
        ? Array.from(legendEl.querySelectorAll('.vnm-role-item')).map(item => {
            const swatch = item.querySelector('.vnm-role-swatch') as HTMLElement | null;
            const cs = swatch ? getComputedStyle(swatch) : null;
            return {
              role: (item as HTMLElement).dataset.role || '',
              label: (item.textContent || '').trim(),
              bg: cs?.backgroundColor || '',
              border: cs?.borderTopColor || '',
            };
          })
        : [];

      const edgePaths = svg.querySelector('g.edgePaths');
      const pillsLayer = svg.querySelector('g.kit-cluster-pills');
      const pillsAfterEdges = Boolean(
        edgePaths && pillsLayer && (edgePaths.compareDocumentPosition(pillsLayer) & Node.DOCUMENT_POSITION_FOLLOWING),
      );
      const pillBgs = Array.from(svg.querySelectorAll('g.kit-cluster-pills rect.kit-cluster-pill-bg')).map(r => ({
        width: parseFloat(r.getAttribute('width') || '0'),
        height: parseFloat(r.getAttribute('height') || '0'),
      }));
      const clusterRects = Array.from(svg.querySelectorAll('g.cluster > rect')).map(r => r.getBoundingClientRect());
      const clusterOverlaps: Array<{ i: number; j: number }> = [];
      for (let i = 0; i < clusterRects.length; i++) {
        for (let j = i + 1; j < clusterRects.length; j++) {
          const a = clusterRects[i], b = clusterRects[j];
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 0.5 && overlapY > 0.5) clusterOverlaps.push({ i, j });
        }
      }

      return {
        hasLiteralBackslashN: (svg.textContent || '').includes('\\n'),
        brCount: svg.querySelectorAll('br').length,
        dbPaths,
        dbDirectRects,
        authStroke,
        apiStroke,
        nonEmptyFoCount,
        clipped,
        emptyEdgeLabelCount: emptyEdgeLabels.length,
        visibleEmptyEdgeLabels,
        legendVisible,
        legendText: legendEl?.textContent || '',
        legendItems,
        pillsAfterEdges,
        pillBgs,
        clusterRectCount: clusterRects.length,
        clusterOverlaps,
      };
    });

    const light = await inspectFlow();
    assert.ok(light.dbPaths > 0 && light.dbDirectRects === 0, `Cylinder node did not render a real <path>: paths=${light.dbPaths}, directRects=${light.dbDirectRects}`);
    assert.equal(light.authStroke, 'rgb(217, 119, 6)', `Expected Warm Amber stroke in light mode, got ${light.authStroke}`);
    assert.equal(light.apiStroke, 'rgb(8, 145, 178)', `Expected Ocean Cyan stroke for :::backend in light mode, got ${light.apiStroke}`);
    assert.equal(light.hasLiteralBackslashN, false, 'Literal \\n leaked into rendered SVG text');
    assert.ok(light.brCount >= 4, `Expected <br> line breaks from \\n normalization, got ${light.brCount}`);
    assert.ok(light.nonEmptyFoCount > 0, 'Expected non-empty foreignObject labels in SVG');
    assert.deepEqual(light.clipped, [], `Found clipped foreignObject text in light mode: ${JSON.stringify(light.clipped)}`);
    assert.equal(light.pillsAfterEdges, true, 'Expected <g class="kit-cluster-pills"> to be positioned after <g class="edgePaths"> in Compact Dagre');
    assert.equal(light.pillBgs.length, 2, `Expected 2 elevated subgraph pills, got ${JSON.stringify(light.pillBgs)}`);
    assert.ok(light.pillBgs.every(p => p.width > 20 && p.height > 14), `Expected non-zero pill geometry, got ${JSON.stringify(light.pillBgs)}`);
    assert.equal(light.clusterRectCount, 2, `Expected 2 cluster rects, got ${light.clusterRectCount}`);
    assert.deepEqual(light.clusterOverlaps, [], `Found sibling cluster overlaps in Compact Dagre light mode: ${JSON.stringify(light.clusterOverlaps)}`);
    assert.ok(light.emptyEdgeLabelCount > 0, 'Expected at least one unlabeled edgeLabel element');
    assert.equal(light.visibleEmptyEdgeLabels, 0, 'Unlabeled g.edgeLabel elements must be hidden (display: none)');
    assert.equal(light.legendVisible, true, 'Expected .vnm-role-legend to be visible on multi-role flowchart');
    assert.deepEqual(
      light.legendItems.map(i => i.label),
      ['Frontend', 'Backend', 'Database', 'Security'],
      `Expected canonical semantic role legend labels, got ${JSON.stringify(light.legendItems)}`,
    );
    assert.equal(light.legendText.includes('External'), false, `Unused External role should not appear in legend: ${light.legendText}`);
    assert.equal(light.legendText.includes('Error / Risk'), false, `Unused Error / Risk role should not appear in legend: ${light.legendText}`);
    const lightSecSwatch = light.legendItems.find(i => i.role === 'security')!;
    const lightApiSwatch = light.legendItems.find(i => i.role === 'backend')!;
    assert.equal(lightSecSwatch.border, 'rgb(217, 119, 6)', `Expected light Warm Amber legend swatch border, got ${JSON.stringify(lightSecSwatch)}`);
    assert.equal(lightSecSwatch.bg, 'rgb(255, 251, 235)', `Expected light Warm Amber legend swatch fill, got ${JSON.stringify(lightSecSwatch)}`);
    assert.equal(lightApiSwatch.border, 'rgb(8, 145, 178)', `Expected light Ocean Cyan legend swatch border, got ${JSON.stringify(lightApiSwatch)}`);
    assert.equal(lightApiSwatch.bg, 'rgb(236, 254, 255)', `Expected light Ocean Cyan legend swatch fill, got ${JSON.stringify(lightApiSwatch)}`);

    // Interactive pan/zoom & wheel scroll safety.
    const readZoom = () => page.evaluate(() => {
      const world = document.querySelector('#flow .vnm-world') as HTMLElement;
      const pctText = document.querySelector('#flow .vnm-zoom-pct')?.textContent?.trim() || '';
      const m = /scale\(([\d.]+)\)/.exec(world.style.transform || '');
      return { scale: m ? parseFloat(m[1]) : 0, pctText };
    });

    const z0 = await readZoom();
    assert.ok(z0.scale > 0, `Expected positive initial scale, got ${JSON.stringify(z0)}`);
    await page.locator('#flow .vnm-toolbar button[title="Zoom in"]').click();
    const z1 = await readZoom();
    assert.ok(z1.scale > z0.scale + 0.05, `Zoom in did not increase scale: ${JSON.stringify({ z0, z1 })}`);
    assert.notEqual(z1.pctText, z0.pctText, `Zoom % readout did not change: ${JSON.stringify({ z0, z1 })}`);

    await page.locator('#flow .vnm-toolbar button[title="Fit to width"]').click();
    const z2 = await readZoom();
    assert.ok(Math.abs(z2.scale - z0.scale) < 0.02, `Fit did not restore initial scale: ${JSON.stringify({ z0, z2 })}`);
    assert.equal(z2.pctText, z0.pctText, `Fit did not restore zoom % readout: ${JSON.stringify({ z0, z2 })}`);

    // Plain mouse wheel inline scrolls the page instead of trapping the reader.
    const s0 = await page.evaluate(() => window.scrollY);
    const box = (await page.locator('#flow .kit-dg-stage').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(120);
    const s1 = await page.evaluate(() => window.scrollY);
    assert.ok(s1 > s0 + 50, `Inline plain wheel did not scroll the page (s0=${s0}, s1=${s1})`);

    // Two-finger touch pinch-to-zoom works both inline and in full screen (without needing mobile Interact mode).
    const runPinch = (spread: number) => page.evaluate((delta) => {
      const vp = document.querySelector('#flow .vnm-viewport') as HTMLElement;
      const r = vp.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const events: Array<[string, number, number, number]> = [
        ['pointerdown', 1, cx - 40, cy],
        ['pointerdown', 2, cx + 40, cy],
        ['pointermove', 1, cx - 40 - delta, cy],
        ['pointermove', 2, cx + 40 + delta, cy],
        ['pointerup', 1, cx - 40 - delta, cy],
        ['pointerup', 2, cx + 40 + delta, cy],
      ];
      for (const [type, pointerId, clientX, clientY] of events) {
        vp.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'touch', clientX, clientY, bubbles: true, cancelable: true }));
      }
    }, spread);

    await page.locator('#flow .vnm-toolbar button[title="Fit to width"]').click();
    const zPinch0 = await readZoom();
    await runPinch(40);
    const zPinch1 = await readZoom();
    assert.ok(zPinch1.scale > zPinch0.scale * 1.4, `Inline two-finger pinch-out did not zoom in: ${JSON.stringify({ zPinch0, zPinch1 })}`);

    // Trackpad pinch (wheel with ctrlKey and small deltaY) zooms smoothly inline too.
    await page.evaluate(() => {
      const vp = document.querySelector('#flow .vnm-viewport') as HTMLElement;
      const r = vp.getBoundingClientRect();
      vp.dispatchEvent(new WheelEvent('wheel', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaY: -15, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    const zTrackpad = await readZoom();
    assert.ok(zTrackpad.scale > zPinch1.scale + 0.05, `Trackpad ctrl+wheel pinch did not zoom in: ${JSON.stringify({ zPinch1, zTrackpad })}`);

    // Full-screen width override for data-width="wide" + two-finger pinch-to-zoom.
    await page.locator('#flow [data-dg="full"]').click();
    await page.waitForTimeout(100);
    const fsRect = await page.evaluate(() => {
      const r = document.getElementById('flow')!.getBoundingClientRect();
      return { left: r.left, width: r.width, innerWidth: window.innerWidth };
    });
    assert.ok(
      Math.abs(fsRect.width - fsRect.innerWidth) <= 2 && fsRect.left <= 1,
      `Fullscreen data-width="wide" diagram did not fill 100% viewport width: ${JSON.stringify(fsRect)}`,
    );
    const zFs0 = await readZoom();
    await runPinch(40);
    const zFs1 = await readZoom();
    assert.ok(zFs1.scale > zFs0.scale * 1.4, `Full-screen two-finger pinch-out did not zoom in: ${JSON.stringify({ zFs0, zFs1 })}`);
    await page.locator('#flow [data-dg="full"]').click();
    await page.waitForTimeout(80);

    // Automatic dark-mode re-render via Kit.theme.set('dark').
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const el = document.getElementById('flow')!;
      const timer = setTimeout(() => reject(new Error('Timed out waiting for dark-mode diagram re-render')), 10000);
      el.addEventListener('kit:diagram', () => { clearTimeout(timer); resolve(); }, { once: true });
      (window as unknown as { Kit: { theme: { set: (m: string) => void } } }).Kit.theme.set('dark');
    }));
    const dark = await inspectFlow();
    assert.equal(dark.authStroke, 'rgb(245, 158, 11)', `Expected dark Warm Amber stroke in dark mode, got ${dark.authStroke}`);
    assert.equal(dark.apiStroke, 'rgb(34, 211, 238)', `Expected Ocean Cyan stroke for :::backend in dark mode, got ${dark.apiStroke}`);
    assert.deepEqual(dark.clipped, [], `Found clipped foreignObject text in dark mode: ${JSON.stringify(dark.clipped)}`);
    assert.equal(dark.pillsAfterEdges, true, 'Expected <g class="kit-cluster-pills"> after <g class="edgePaths"> in dark mode');
    assert.equal(dark.pillBgs.length, 2, `Expected 2 elevated subgraph pills in dark mode, got ${JSON.stringify(dark.pillBgs)}`);
    assert.deepEqual(dark.clusterOverlaps, [], `Found sibling cluster overlaps in dark mode: ${JSON.stringify(dark.clusterOverlaps)}`);
    assert.equal(dark.legendVisible, true, 'Expected .vnm-role-legend to remain visible in dark mode');
    assert.deepEqual(dark.legendItems.map(i => i.label), ['Frontend', 'Backend', 'Database', 'Security']);
    const darkSecSwatch = dark.legendItems.find(i => i.role === 'security')!;
    const darkApiSwatch = dark.legendItems.find(i => i.role === 'backend')!;
    assert.equal(darkSecSwatch.border, 'rgb(245, 158, 11)', `Expected dark Warm Amber legend swatch border, got ${JSON.stringify(darkSecSwatch)}`);
    assert.equal(darkSecSwatch.bg, 'rgb(46, 33, 11)', `Expected dark Warm Amber legend swatch fill, got ${JSON.stringify(darkSecSwatch)}`);
    assert.notEqual(darkSecSwatch.bg, lightSecSwatch.bg, 'Expected legend swatch fill to update in dark mode');
    assert.equal(darkApiSwatch.border, 'rgb(34, 211, 238)', `Expected dark Ocean Cyan legend swatch border, got ${JSON.stringify(darkApiSwatch)}`);
    assert.equal(darkApiSwatch.bg, 'rgb(12, 43, 53)', `Expected dark Ocean Cyan legend swatch fill, got ${JSON.stringify(darkApiSwatch)}`);

    // Reset theme to light before mixed.html.
    await page.evaluate(() => (window as unknown as { Kit: { theme: { set: (m: string) => void } } }).Kit.theme.set('light'));

    // 2. Mixed page: lazy ELK, sketch look, sequence (Note + alt), stateDiagram-v2, erDiagram, invalid syntax.
    reqs.length = 0;
    await page.goto(`${origin}/artifacts/diag-test/mixed.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const all = document.querySelectorAll('.kit-diagram');
      return all.length === 6 && document.querySelectorAll('.kit-diagram:not([data-state]), .kit-diagram[data-drawing]').length === 0;
    }, { timeout: 20000 });

    assert.ok(reqs.some(p => p.includes('elk')), `Expected ELK chunk to load lazily on mixed.html, got: ${reqs.join(', ')}`);

    const mixed = await page.evaluate(() => Object.fromEntries(
      ['elk', 'sketch', 'seq', 'state', 'er', 'bad'].map(id => {
        const el = document.getElementById(id)!;
        const svg = el.querySelector('.vnm-world svg') as SVGSVGElement | null;
        const errEl = el.querySelector('.kit-block-error') as HTMLElement | null;
        const errRect = errEl?.getBoundingClientRect();
        const clipped: Array<{ text: string; scrollWidth: number; width: number; scrollHeight: number; height: number }> = [];
        let pillsAfterEdges = false;
        let pillBgs: Array<{ width: number; height: number }> = [];
        const clusterOverlaps: Array<{ i: number; j: number }> = [];
        if (svg) {
          for (const fo of Array.from(svg.querySelectorAll('foreignObject'))) {
            const child = fo.firstElementChild as HTMLElement | null;
            if (!child || !(child.textContent || '').trim()) continue;
            const width = parseFloat(fo.getAttribute('width') || '0');
            const height = parseFloat(fo.getAttribute('height') || '0');
            if (child.scrollWidth > width + 1.5 || child.scrollHeight > height + 2) {
              clipped.push({ text: child.textContent.trim(), scrollWidth: child.scrollWidth, width, scrollHeight: child.scrollHeight, height });
            }
          }
          const edgePaths = svg.querySelector('g.edgePaths');
          const pillsLayer = svg.querySelector('g.kit-cluster-pills');
          pillsAfterEdges = Boolean(
            edgePaths && pillsLayer && (edgePaths.compareDocumentPosition(pillsLayer) & Node.DOCUMENT_POSITION_FOLLOWING),
          );
          pillBgs = Array.from(svg.querySelectorAll('g.kit-cluster-pills rect.kit-cluster-pill-bg')).map(r => ({
            width: parseFloat(r.getAttribute('width') || '0'),
            height: parseFloat(r.getAttribute('height') || '0'),
          }));
          const clusterRects = Array.from(svg.querySelectorAll('g.cluster > rect')).map(r => r.getBoundingClientRect());
          for (let i = 0; i < clusterRects.length; i++) {
            for (let j = i + 1; j < clusterRects.length; j++) {
              const a = clusterRects[i], b = clusterRects[j];
              const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (overlapX > 0.5 && overlapY > 0.5) clusterOverlaps.push({ i, j });
            }
          }
        }
        const vpRect = el.querySelector('.vnm-viewport')?.getBoundingClientRect();
        const svgRect = svg?.getBoundingClientRect();
        const vb = svg ? (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number) : [];
        return [id, {
          state: el.dataset.state,
          hasSvg: Boolean(svg),
          hasLegend: Boolean(el.querySelector('.vnm-role-legend')),
          legendLabels: Array.from(el.querySelectorAll('.vnm-role-legend .vnm-role-item')).map(n => (n.textContent || '').trim()),
          text: svg?.textContent || '',
          clipped,
          pillsAfterEdges,
          pillBgs,
          clusterOverlaps,
          vbH: vb.length === 4 ? vb[3] : 0,
          lifelineY2: svg ? Array.from(svg.querySelectorAll('line.actor-line')).map(l => parseFloat(l.getAttribute('y2') || 'NaN')) : [],
          bottomOverflow: vpRect && svgRect ? Math.round(svgRect.bottom - vpRect.bottom) : 0,
          roughPaths: svg ? svg.querySelectorAll('.rough-node path').length : 0,
          errVisible: Boolean(errEl && errRect && errRect.width > 0 && errRect.height > 0),
          errText: errEl?.textContent || '',
        }];
      }),
    ));

    assert.equal(mixed.elk.state, 'ready');
    assert.equal(mixed.elk.hasSvg, true);
    assert.equal(mixed.elk.hasLegend, true, 'Expected .vnm-role-legend on multi-role ELK flowchart');
    assert.deepEqual(mixed.elk.legendLabels, ['Database', 'Security', 'External']);
    assert.deepEqual(mixed.elk.clipped, [], `ELK flowchart had clipped text: ${JSON.stringify(mixed.elk.clipped)}`);
    assert.equal(mixed.elk.pillsAfterEdges, true, 'Expected <g class="kit-cluster-pills"> after <g class="edgePaths"> in ELK flowchart');
    assert.equal(mixed.elk.pillBgs.length, 2, `Expected 2 elevated subgraph pills in ELK flowchart, got ${JSON.stringify(mixed.elk.pillBgs)}`);
    assert.ok(mixed.elk.pillBgs.every(p => p.width > 20 && p.height > 14), `Expected non-zero pill geometry in ELK flowchart, got ${JSON.stringify(mixed.elk.pillBgs)}`);
    assert.deepEqual(mixed.elk.clusterOverlaps, [], `Found sibling cluster overlaps in ELK flowchart: ${JSON.stringify(mixed.elk.clusterOverlaps)}`);

    assert.equal(mixed.sketch.state, 'ready');
    assert.equal(mixed.sketch.hasSvg, true);
    assert.equal(mixed.sketch.hasLegend, false, 'Expected no .vnm-role-legend on flowchart without semantic roles');
    assert.ok(mixed.sketch.roughPaths > 0, `Expected rough.js .rough-node <path> elements in sketch flowchart, got ${JSON.stringify(mixed.sketch)}`);

    assert.equal(mixed.seq.state, 'ready');
    assert.equal(mixed.seq.hasLegend, false, 'Expected no .vnm-role-legend on sequenceDiagram');
    assert.match(mixed.seq.text, /prepares update/);
    assert.match(mixed.seq.text, /publish/);
    assert.ok(mixed.seq.vbH > 150 && mixed.seq.vbH < 450, `Expected tight viewBox height on alt sequenceDiagram, got ${mixed.seq.vbH}`);
    assert.ok(mixed.seq.lifelineY2.length === 2 && mixed.seq.lifelineY2.every(y2 => y2 < 450), `Expected trimmed actor lifelines on alt sequenceDiagram, got ${JSON.stringify(mixed.seq.lifelineY2)}`);
    assert.ok(mixed.seq.bottomOverflow <= 1, `Expected zero bottom clipping on alt sequenceDiagram, got ${mixed.seq.bottomOverflow}`);

    assert.equal(mixed.state.state, 'ready');
    assert.equal(mixed.state.hasSvg, true);
    assert.equal(mixed.state.hasLegend, false, 'Expected no .vnm-role-legend on stateDiagram-v2');
    assert.ok(mixed.state.vbH > 0 && mixed.state.bottomOverflow <= 1, `Expected tight unclipped stateDiagram-v2, got ${JSON.stringify(mixed.state)}`);

    assert.equal(mixed.er.state, 'ready');
    assert.equal(mixed.er.hasSvg, true);
    assert.equal(mixed.er.hasLegend, false, 'Expected no .vnm-role-legend on erDiagram');
    assert.ok(mixed.er.vbH > 0 && mixed.er.bottomOverflow <= 1, `Expected tight unclipped erDiagram, got ${JSON.stringify(mixed.er)}`);

    assert.ok(mixed.elk.vbH > 0 && mixed.elk.bottomOverflow <= 1, `Expected tight unclipped ELK flowchart, got ${JSON.stringify(mixed.elk)}`);

    assert.equal(mixed.bad.state, 'error');
    assert.equal(mixed.bad.errVisible, true, `Expected .kit-block-error to be visible on invalid syntax diagram: ${JSON.stringify(mixed.bad)}`);

    await ctx.close();
  } finally {
    await browser.close();
  }
});

test('auto-ELK rescues wide vertical multi-subgraph Dagre staircases without bottom clipping, while data-layout="dagre" opts out', {
  skip: (!browserAvailable || !existsSync(path.join(root, 'libs/dist/diagram.js'))) && 'Chromium or libs/dist not available',
}, async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artifact-diagrams-autoelk-'));
  const app = await buildApp({ dataDir, publicUrl: 'http://127.0.0.1', libsDir: path.join(root, 'libs/dist'), previews: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });

  const dir = path.join(dataDir, '_page');
  await mkdir(dir, { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(dir, 'kit'), { recursive: true });

  const staircase = `flowchart TB
  subgraph S1["1. Multi-Channel Read-Only Signals"]
    A1["Google Ads, Meta Ads + Merchant Center"]:::external
    A2["GSC API, AI Bot Logs + Playwright Diffs"]:::external
    A3["Orders, ECB FX + Competitor Landed Cost"]:::external
    A4["Email AI + Live Chat + Site Search"]:::frontend
  end
  subgraph S2["2. Collectors & Indices"]
    B1["22 Built Timers + Deep GSC / Vision / FX Jobs"]:::backend
    B2["14 Built Dashboard Views + 8 Studio Modules"]:::frontend
  end
  subgraph S3["3. 4+1 Specialist Agents"]
    C1["Ads Agent (POAS & Search Terms)"]:::backend
    C2["Merchandising Agent (Visual CRO & Tiers)"]:::backend
    C3["Content & AEO Agent (SEO, FAQs & Parity)"]:::backend
    C4["Price Agent (14-Store Margin & FX)"]:::backend
    C5["Planner / Coordinator (Conflict Guard)"]:::security
  end
  subgraph S4["4. Apply Queue & Verification"]
    D1["Apply Queue (Dry-Run + Ed25519 Write)"]:::security
    D2["ChangeApi / Revisions + Live Writers"]:::backend
    D3["30-Day Cross-Store Lift Scorecard"]:::database
  end
  A1 --> B1
  A2 --> B1
  A3 --> B1
  A4 --> B1
  B1 --> B2
  B1 --> C1
  B1 --> C2
  B1 --> C3
  B1 --> C4
  C1 --> C5
  C2 --> C5
  C3 --> C5
  C4 --> C5
  C5 --> D1
  D1 --> D2
  D2 --> D3`;

  await writeFile(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Auto ELK</title><link rel="stylesheet" href="kit/kit.css"><link rel="stylesheet" href="kit/themes/porcelain/porcelain.css"><script src="kit/kit.js" defer></script></head><body><main class="wrap section">
  <div id="auto" data-diagram><script type="text/plain">${staircase}</script></div>
  <div id="forced" data-diagram data-layout="dagre"><script type="text/plain">${staircase}</script></div>
</main></body></html>`);

  await new Client(origin).publish(dir, { slug: 'autoelk-test', title: 'Auto ELK', description: 'Test', entry: 'index.html', notice: false, excludes: [] });

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${origin}/artifacts/autoelk-test/`, { waitUntil: 'load' });
    await page.waitForFunction(() => ['#auto', '#forced'].every(sel => {
      const el = document.querySelector(sel);
      return el?.getAttribute('data-state') === 'ready' && !el.hasAttribute('data-drawing');
    }), { timeout: 25000 });
    await page.waitForTimeout(200);

    const res = await page.evaluate(() => {
      const out: Record<string, { layout: string | undefined; auto: boolean; vbW: number; vbH: number; bottomOverflow: number }> = {};
      for (const [key, sel] of [['auto', '#auto'], ['forced', '#forced']] as const) {
        const el = document.querySelector(sel)!;
        const stage = el.querySelector('.kit-dg-stage') as HTMLElement;
        const vp = el.querySelector('.vnm-viewport')!.getBoundingClientRect();
        const svg = el.querySelector('.vnm-world svg')!;
        const sv = svg.getBoundingClientRect();
        const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
        out[key] = {
          layout: stage.dataset.layoutResolved,
          auto: stage.dataset.layoutAuto === 'true',
          vbW: Math.round(vb[2]),
          vbH: Math.round(vb[3]),
          bottomOverflow: Math.round(sv.bottom - vp.bottom),
        };
      }
      return out;
    });

    assert.equal(res.auto.layout, 'elk', `Expected auto-ELK fallback on staircase, got ${JSON.stringify(res.auto)}`);
    assert.equal(res.auto.auto, true, 'Expected data-layout-auto="true" when auto-ELK triggers');
    assert.ok(res.auto.vbW < res.forced.vbW * 0.75, `Expected auto-ELK to be much narrower than forced Dagre: ${JSON.stringify(res)}`);
    assert.ok(res.auto.bottomOverflow <= 1, `Expected zero bottom clipping on tall ELK diagram, got overflow=${res.auto.bottomOverflow}px`);
    assert.equal(res.forced.layout, 'dagre', `Expected explicit data-layout="dagre" to stay on Dagre, got ${JSON.stringify(res.forced)}`);
    assert.equal(res.forced.auto, false);
  } finally {
    await browser.close();
  }
});

test('sequenceDiagram trims placeholder y2=2000 actor lifelines so viewBox stays tight without bottom clipping', {
  skip: (!browserAvailable || !existsSync(path.join(root, 'libs/dist/diagram.js'))) && 'Chromium or libs/dist not available',
}, async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artifact-diagrams-seq-'));
  const app = await buildApp({ dataDir, publicUrl: 'http://127.0.0.1', libsDir: path.join(root, 'libs/dist'), previews: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });

  const dir = path.join(dataDir, '_page');
  await mkdir(dir, { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(dir, 'kit'), { recursive: true });

  const seq = `sequenceDiagram
  autonumber
  participant C as Client
  participant G as Gateway
  participant A as Auth
  participant W as Worker
  participant S as Storage
  C->>G: POST /jobs
  G->>A: Verify bearer token
  A-->>G: Token valid
  G->>G: Validate schema
  G->>S: Persist queued job
  S-->>G: job_id
  G->>W: Dispatch job_id
  W->>W: Execute transform
  Note over W,S: Atomic checkpoint before commit
  W->>S: Write output artifact
  S-->>C: 201 Created`;

  await writeFile(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sequence</title><link rel="stylesheet" href="kit/kit.css"><link rel="stylesheet" href="kit/themes/clean/clean.css"><script src="kit/kit.js" defer></script></head><body><main class="wrap section">
  <div id="seq5" data-diagram><script type="text/plain">${seq}</script></div>
</main></body></html>`);

  await new Client(origin).publish(dir, { slug: 'seq-test', title: 'Sequence', description: 'Test', entry: 'index.html', notice: false, excludes: [] });

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${origin}/artifacts/seq-test/`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const el = document.querySelector('#seq5');
      return el?.getAttribute('data-state') === 'ready' && !el.hasAttribute('data-drawing');
    }, { timeout: 15000 });
    await page.waitForTimeout(150);

    const res = await page.evaluate(() => {
      const el = document.querySelector('#seq5')!;
      const vp = el.querySelector('.vnm-viewport')!.getBoundingClientRect();
      const svg = el.querySelector('.vnm-world svg') as SVGSVGElement;
      const sv = svg.getBoundingClientRect();
      const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      const lifelineY2 = Array.from(svg.querySelectorAll('line.actor-line')).map(l => parseFloat(l.getAttribute('y2') || 'NaN'));

      const svgCtm = svg.getScreenCTM();
      const inv = svgCtm ? svgCtm.inverse() : null;
      let maxContentY = -Infinity;
      for (const node of Array.from(svg.querySelectorAll('text.messageText, text.sequenceNumber, text.noteText, line.messageLine0, line.messageLine1, path.messageLine0, path.messageLine1, rect.note'))) {
        const b = (node as SVGGraphicsElement).getBBox();
        let bottom = b.y + b.height;
        const ctm = inv ? (node as SVGGraphicsElement).getScreenCTM() : null;
        if (inv && ctm) {
          const m = inv.multiply(ctm);
          bottom = Math.max(
            m.b * b.x + m.d * b.y + m.f,
            m.b * (b.x + b.width) + m.d * b.y + m.f,
            m.b * b.x + m.d * (b.y + b.height) + m.f,
            m.b * (b.x + b.width) + m.d * (b.y + b.height) + m.f,
          );
        }
        if (bottom > maxContentY) maxContentY = bottom;
      }

      return {
        vbY: vb[1],
        vbH: vb[3],
        vbBottom: vb[1] + vb[3],
        lifelineY2,
        maxContentY,
        bottomOverflow: Math.round(sv.bottom - vp.bottom),
      };
    });

    assert.equal(res.lifelineY2.length, 5, `Expected 5 actor lifelines, got ${JSON.stringify(res.lifelineY2)}`);
    assert.ok(res.vbH > 400 && res.vbH < 950, `Expected tight sequenceDiagram viewBox height (< 950, not 2000+), got ${JSON.stringify(res)}`);
    assert.ok(res.lifelineY2.every(y2 => Number.isFinite(y2) && y2 < 950), `Expected every actor-line y2 < 950, got ${JSON.stringify(res.lifelineY2)}`);
    assert.ok(res.bottomOverflow <= 1, `Expected zero bottom clipping on sequenceDiagram, got overflow=${res.bottomOverflow}px`);
    assert.ok(
      res.lifelineY2.every(y2 => res.maxContentY < y2 && y2 < res.vbBottom && y2 - res.maxContentY <= 40),
      `Expected lowest message/note (${res.maxContentY}) strictly above trimmed lifelines (${JSON.stringify(res.lifelineY2)}) and inside viewBox bottom (${res.vbBottom})`,
    );
  } finally {
    await browser.close();
  }
});

test('subgraphs linked as a whole keep their floating titles on top of their own box', {
  skip: (!browserAvailable || !existsSync(path.join(root, 'libs/dist/diagram.js'))) && 'Chromium or libs/dist not available',
}, async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artifact-diagrams-pills-'));
  const app = await buildApp({ dataDir, publicUrl: 'http://127.0.0.1', libsDir: path.join(root, 'libs/dist'), previews: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const origin = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  t.after(async () => { await app.close(); await rm(dataDir, { recursive: true, force: true }); });
  const dir = path.join(dataDir, '_page');
  await mkdir(dir, { recursive: true });
  await cp(path.join(root, 'examples/reference/kit'), path.join(dir, 'kit'), { recursive: true });
  // Mermaid draws a subgraph linked as a whole (T1 --> T2) as a nested graph inside the outer graph's nodes.
  await writeFile(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Groups</title><link rel="stylesheet" href="kit/kit.css"><script src="kit/kit.js" defer></script></head><body><main class="wrap section">
  <div id="groups" data-diagram data-theme="arch"><script type="text/plain">flowchart TB
  subgraph T1["T1 · Ads review"]
    direction LR
    A1["Draft"] --> A2["Review"]
  end
  subgraph T2["T2 · Content loop"]
    direction LR
    B1["Write"] --> B2["Publish"]
  end
  T1 --> T2</script></div>
</main></body></html>`);
  await new Client(origin).publish(dir, { slug: 'pill-test', title: 'Groups', description: 'Test', entry: 'index.html', notice: false, excludes: [] });

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${origin}/artifacts/pill-test/`, { waitUntil: 'load' });
  await page.waitForFunction(() => { const el = document.querySelector('#groups'); return el?.getAttribute('data-state') === 'ready' && !el.hasAttribute('data-drawing'); }, null, { timeout: 15000 });
  const tops = await page.evaluate(() => [...document.querySelectorAll('#groups .kit-cluster-pill foreignObject > div')].map(div => {
    const r = div.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { title: div.textContent!.trim(), onTop: Boolean(top && div.closest('.kit-cluster-pill')!.contains(top)) };
  }));
  assert.deepEqual(tops.sort((a, b) => a.title.localeCompare(b.title)), [{ title: 'T1 · Ads review', onTop: true }, { title: 'T2 · Content loop', onTop: true }]);
});
