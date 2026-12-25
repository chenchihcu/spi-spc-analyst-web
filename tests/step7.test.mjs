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

function createDom({ width = 1280, height = 800, coarse = false, threeRendererThrows = false, cloud = null, fetchImpl = null } = {}) {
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
      const makeDisposable = () => ({ dispose() {} });
      window.THREE = {
        WebGLRenderer: class {
          constructor() {
            if (threeRendererThrows) {
              throw new Error('Error creating WebGL context.');
            }
            this.domElement = window.document.createElement('canvas');
          }
          setPixelRatio() {}
          setSize() {}
          render() {}
          dispose() {}
        },
        Scene: class { constructor() { this.children = []; } add(o) { this.children.push(o); } },
        PerspectiveCamera: class {
          constructor() { this.position = { set() {} }; }
          lookAt() {}
          updateProjectionMatrix() {}
        },
        HemisphereLight: class {},
        DirectionalLight: class { constructor() { this.position = { set() {} }; } },
        Group: class { constructor() { this.children = []; } add(o) { this.children.push(o); } },
        Mesh: class {
          constructor(g, m) {
            this.geometry = g || makeDisposable();
            this.material = m || makeDisposable();
            this.position = { set() {}, copy() {}, y: 0 };
          }
        },
        BoxGeometry: class { dispose() {} },
        CylinderGeometry: class { dispose() {} },
        EdgesGeometry: class { dispose() {} },
        LineSegments: class {
          constructor(g, m) {
            this.geometry = g || makeDisposable();
            this.material = m || makeDisposable();
            this.position = { set() {}, copy() {} };
          }
        },
        MeshStandardMaterial: class { clone() { return new this.constructor(); } dispose() {} },
        MeshBasicMaterial: class { dispose() {} },
        LineBasicMaterial: class { dispose() {} },
        Color: class {},
        Vector2: class {},
        Raycaster: class { setFromCamera() {} intersectObjects() { return []; } },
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

test('步驟 7 (D-22 & D-27): WebGL 建立失敗時優雅降級且 2D 圖表照常渲染、context lost/restored 與 3D 資源釋放', async () => {
  // 1. WebGLRenderer 拋錯情境
  const domFail = createDom({ width: 1280, height: 800, coarse: false, threeRendererThrows: true });
  const docFail = domFail.window.document;
  const hookFail = domFail.window.SPI_MODULES;

  await hookFail.render3D();
  assert.equal(hookFail.T.ok, false, 'WebGLRenderer 拋錯時 T.ok 應為 false');

  const fb = docFail.querySelector('#view3d .webgl-fallback');
  assert.ok(fb, '#view3d 內應顯示行內降級說明');
  assert.match(fb.textContent, /無法啟用 WebGL 3D 檢視/, '降級說明文字應明確提示無法啟用 WebGL');

  // 2D 配套圖表與不良焊墊表仍正常繪出，不留空白
  assert.ok(
    /\d/.test(docFail.getElementById('boardDefSub').textContent),
    'WebGL 失敗時 #boardDefSub 仍應更新本板不良處數'
  );
  assert.ok(
    docFail.getElementById('boardDefTbl').innerHTML.includes('tbody'),
    'WebGL 失敗時 #boardDefTbl 仍應繪出表格內容'
  );

  domFail.window.close();

  // 2. WebGL 正常建立、contextlost / contextrestored、切離分頁停止 rAF 與手機 #btn3dTouch 切換
  const domOk = createDom({ width: 390, height: 844, coarse: true, threeRendererThrows: false });
  const docOk = domOk.window.document;
  const hookOk = domOk.window.SPI_MODULES;

  await hookOk.render3D();
  assert.equal(hookOk.T.ok, true, 'WebGL 正常時 T.ok 應為 true');

  const cvs = hookOk.T.renderer.domElement;
  assert.ok(cvs, '應建立 WebGL canvas');

  // 觸發 webglcontextlost
  const lostEv = new domOk.window.Event('webglcontextlost', { cancelable: true });
  cvs.dispatchEvent(lostEv);
  assert.equal(lostEv.defaultPrevented, true, 'webglcontextlost 必須呼叫 preventDefault()');
  assert.equal(hookOk.T.ok, false, 'context lost 後 T.ok 應設為 false');
  assert.ok(docOk.querySelector('#view3d .webgl-fallback'), 'context lost 後應顯示行內說明');

  // 觸發 webglcontextrestored
  cvs.dispatchEvent(new domOk.window.Event('webglcontextrestored'));
  assert.equal(hookOk.T.ok, true, 'context restored 後 T.ok 應恢復為 true');
  assert.equal(docOk.querySelector('#view3d .webgl-fallback'), null, 'context restored 後應移除降級說明');

  // dispose3D 釋放資源
  hookOk.dispose3D();
  assert.equal(hookOk.T.ok, false);
  assert.equal(hookOk.T.renderer, null);

  domOk.window.close();
});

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
