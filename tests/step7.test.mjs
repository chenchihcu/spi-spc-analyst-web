import __load from "./_load.js";
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { CSP, SECURITY_HEADERS } from '../lib/security-headers.mjs';
import { installBrowserCloud } from './_cloud-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const htmlSource = fs.readFileSync(__load.HTML, 'utf8');
const headersSource = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');

// 3D 頁需要的元素（與 src/next/sim3d.tsx 相同的 id）
const SIM3D_BODY = '<div id="view3d"><div id="hud"></div></div><div id="leg3d"></div><small id="boardDefSub"></small><table id="boardDefTbl"></table>';

function createDom({ width = 1280, height = 800, coarse = false, cloud = null, fetchImpl = null } = {}) {
  const virtualConsole = new VirtualConsole();
  const cleanHtml = htmlSource.replace('<div id="root"></div>', () => SIM3D_BODY);
  let curWidth = width;
  let curHeight = height;
  let curCoarse = coarse;

  const evalMq = (query) => {
    const q = String(query);
    return q.split(',').some((part) => {
      const p = part.trim();
      const clauses = p.split(/\band\b/i).map((c) => c.trim());
      return clauses.every((cl) => {
        const maxW = cl.match(/\(max-width:\s*([0-9.]+)px\)/i);
        if (maxW) return curWidth <= parseFloat(maxW[1]);
        const maxH = cl.match(/\(max-height:\s*([0-9.]+)px\)/i);
        if (maxH) return curHeight <= parseFloat(maxH[1]);
        const minW = cl.match(/\(min-width:\s*([0-9.]+)px\)/i);
        if (minW) return curWidth >= parseFloat(minW[1]);
        if (/pointer:\s*coarse/i.test(cl)) return curCoarse;
        if (/hover:\s*none/i.test(cl)) return curCoarse;
        return false;
      });
    });
  };

  const dom = new JSDOM(cleanHtml, {
    url: 'https://spi.example.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.SPI_MODULES = { bootSample: true };
      window.TextEncoder = TextEncoder;
      window.TextDecoder = TextDecoder;
      window.innerWidth = curWidth;
      window.innerHeight = curHeight;
      window.matchMedia = (q) => ({
        matches: evalMq(q),
        media: q,
        addEventListener() {},
        removeEventListener() {},
      });
      window.setViewport = (w, h, c) => {
        curWidth = w;
        curHeight = h;
        curCoarse = c;
        window.innerWidth = w;
        window.innerHeight = h;
      };
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      window.scrollTo = () => {};
      window.Element.prototype.scrollIntoView = () => {};
      window.Element.prototype.scrollBy = function ({ left = 0 } = {}) {
        this.scrollLeft = (this.scrollLeft || 0) + left;
      };
      window.HTMLCanvasElement.prototype.getContext = () => ({
        fillRect() {}, clearRect() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        putImageData() {}, createImageData: () => [], setTransform() {}, drawImage() {},
        save() {}, fillText() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
        closePath() {}, stroke() {}, translate() {}, scale() {}, rotate() {}, arc() {},
        fill() {}, measureText: () => ({ width: 10 }), transform() {}, rect() {}, clip() {},
      });
      window.Chart = class {
        constructor(ctx, cfg) { this.ctx = ctx; this.config = cfg; }
        destroy() {}
        update() {}
        static register() {}
        static defaults = { font: {} };
      };
      window.fetch = async (url) => {
        const u = String(url);
        if (u.includes('/__me')) {
          return new Response(JSON.stringify({ user: null }), { status: 401 });
        }
        return new Response('{}', { status: 200 });
      };
      if (fetchImpl) window.fetch = fetchImpl;
      if (cloud) installBrowserCloud(window, cloud);
    },
  });

  return dom;
}

test('步驟 7 (D-06): _headers 與 lib/security-headers.mjs CSP 完全一致且包含 blob:/data: 規則', () => {
  assert.equal(SECURITY_HEADERS['Content-Security-Policy'], CSP);
  assert.match(CSP, /img-src 'self' data: blob:;/);
  assert.match(CSP, /worker-src 'self' blob:;/);
  assert.match(CSP, /frame-src blob:;/);

  const cspLineMatch = headersSource.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
  assert.ok(cspLineMatch, '_headers 必須定義 Content-Security-Policy');
  assert.equal(cspLineMatch[1].trim(), CSP, '_headers 的 CSP 必須與 lib/security-headers.mjs 完全一致');
});

// D-22／D-27（沒有 WebGL 時照常顯示、繪圖內容遺失與釋放）改由新的 3D 檢視驗證：
// tests/next-charts.test.mjs「第 5c 批」與 tests/sim3d-model.test.mjs「3D 檢視的失敗處理」

test('FR-6: 載入驗證後的知識庫規則不應因覆寫常數失敗', async () => {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor', 'spi-process-kb-rules.json'), 'utf8'));
  let fetchCount = 0;
  const dom = createDom({
    fetchImpl: async url => {
      assert.equal(url, 'vendor/spi-process-kb-rules.json');
      fetchCount++;
      return { ok: true, json: async () => payload };
    },
  });
  const { SPI_MODULES } = dom.window;
  await SPI_MODULES.loadSpiKbRules();

  assert.ok(fetchCount > 0, '應向既有規則檔來源發出載入請求');
  assert.equal(SPI_MODULES.getSpiKbRulesLoadError(), null);
  assert.deepEqual(Array.from(SPI_MODULES.getSpiKbRules(), rule => rule.id), payload.rules.map(rule => rule.id));
  dom.window.close();
});
