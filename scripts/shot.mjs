#!/usr/bin/env node
// 开发辅助：用本机 Edge（Chromium）无头模式 + CDP 对本地预览做截图与交互验证。
// 仅在开发机安装 Edge 时可用，不参与构建产物；截图输出到 .shots/（已 gitignore）。
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = resolve(root, '.shots');
const profileDir = resolve(shotsDir, 'edge-profile');
const EDGE = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9333;
const BASE = process.env.PREVIEW_URL ?? 'http://127.0.0.1:5173/';
const VIEW = {
  width: Number(process.env.VIEW_W || 390),
  height: Number(process.env.VIEW_H || 844),
  dpr: 2,
};

const scenarios = {
  home: [
    { type: 'eval', code: 'window.__digitalStorm.profile = window.__digitalStorm.profile; true' },
    { type: 'shot', name: 'home' },
  ],
  daily: [
    { type: 'click', x: 115, y: 420 },
    { type: 'shot', name: 'daily' },
  ],
  rush: [
    { type: 'click', x: 280, y: 420 },
    { type: 'shot', name: 'rush' },
  ],
  leaderboard: [
    { type: 'click', x: 115, y: 490 },
    { type: 'shot', name: 'leaderboard' },
  ],
  stats: [
    { type: 'click', x: 280, y: 490 },
    { type: 'shot', name: 'stats' },
  ],
  settings: [
    { type: 'click', x: 195, y: 528 },
    { type: 'shot', name: 'settings' },
  ],
  classic: [
    { type: 'shot', name: 'home' },
    { type: 'click', x: 195, y: 322 },
    { type: 'wait', ms: 400 },
    { type: 'move', count: 2, delay: 130 },
    { type: 'wait', ms: 200 },
    { type: 'shot', name: 'game-ready' },
    // 暂停
    { type: 'click', x: 58, y: 27 },
    { type: 'wait', ms: 120 },
    { type: 'shot', name: 'game-pause' },
    { type: 'click', x: 195, y: 398 },
    { type: 'wait', ms: 100 },
    // 差一步通关（4×4：空白在倒数第二格、15 在最后一格 → 把 15 滑入空白即完成）→ 结算
    { type: 'eval', code: `(() => { const s = window.__digitalStorm.session; s.board = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,0,15]; s.moves = 27; return s.tryMove(15).accepted; })()` },
    { type: 'wait', ms: 900 },
    { type: 'shot', name: 'result' },
    { type: 'click', x: 195, y: 745 },
    { type: 'wait', ms: 250 },
    { type: 'shot', name: 'share' },
  ],
  rushGame: [
    { type: 'click', x: 280, y: 420 },
    { type: 'wait', ms: 200 },
    { type: 'click', x: 195, y: 192 },
    { type: 'wait', ms: 500 },
    { type: 'move', count: 3, delay: 120 },
    { type: 'wait', ms: 400 },
    { type: 'shot', name: 'game-rush' },
  ],
  // 中断恢复：开局走一步后刷新页面，应从快照恢复为暂停态
  resume: [
    { type: 'click', x: 195, y: 322 },
    { type: 'wait', ms: 400 },
    { type: 'move', count: 1, delay: 120 },
    { type: 'wait', ms: 500 },
    { type: 'reload' },
    { type: 'wait', ms: 900 },
    { type: 'eval', code: `(() => { const app = window.__digitalStorm; const s = app.session; return { hasSession: !!s, status: s && s.status, moves: s && s.moves, screen: app.current.name, saved: !!app.platform.storage.getItem('digital-storm:session') }; })()` },
    { type: 'shot', name: 'resume' },
  ],
  // 真实指针输入验证：点击相邻方块 + 从方块滑向空白格
  input: [
    { type: 'click', x: 195, y: 322 },
    { type: 'wait', ms: 350 },
    {
      type: 'clickEval',
      code: `(() => {
        const app = window.__digitalStorm; const s = app.session; const g = app.screens.game;
        const b = s.board; const size = s.size; const blank = b.indexOf(0);
        const row = Math.floor(blank / size), col = blank % size;
        const cands = [];
        if (row > 0) cands.push(blank - size);
        if (col > 0) cands.push(blank - 1);
        if (row < size - 1) cands.push(blank + size);
        if (col < size - 1) cands.push(blank + 1);
        const tile = cands[0];
        const r = g.boardRect; const gap = g.cellGap; const cell = g.cellSize;
        const cx = r.x + gap + (tile % size) * (cell + gap) + cell / 2;
        const cy = r.y + gap + Math.floor(tile / size) * (cell + gap) + cell / 2;
        window.__expectMove = tile;
        return { x: cx, y: cy };
      })()`,
    },
    { type: 'wait', ms: 160 },
    {
      type: 'eval',
      code: `(() => { const s = window.__digitalStorm.session; return { expectedTile: window.__expectMove, moves: s.moves, status: s.status, ctx: typeof s.lastMove }; })()`,
    },
    {
      type: 'swipeEval',
      code: `(() => {
        const app = window.__digitalStorm; const s = app.session; const g = app.screens.game;
        const size = s.size; const blank = s.board.indexOf(0);
        const r = g.boardRect; const gap = g.cellGap; const cell = g.cellSize;
        const center = (idx) => ({
          x: r.x + gap + (idx % size) * (cell + gap) + cell / 2,
          y: r.y + gap + Math.floor(idx / size) * (cell + gap) + cell / 2,
        });
        const row = Math.floor(blank / size), col = blank % size;
        // 找到与空白相邻的一个方块，从它的中心滑向空白格中心
        const tile = col > 0 ? blank - 1 : row > 0 ? blank - size : blank + 1;
        return { from: center(tile), to: center(blank) };
      })()`,
    },
    { type: 'wait', ms: 160 },
    {
      type: 'eval',
      code: `(() => { const s = window.__digitalStorm.session; return { moves: s.moves, status: s.status, lastTile: s.lastMove && s.lastMove.tile }; })()`,
    },
    { type: 'shot', name: 'game-after-input' },
  ],
};

const scenarioName = process.argv[2] ?? 'home';
if (!scenarios[scenarioName]) {
  console.error(`Unknown scenario: ${scenarioName}. Available: ${Object.keys(scenarios).join(', ')}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await mkdir(shotsDir, { recursive: true });
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});

  const child = spawn(
    EDGE,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let wsUrl = null;
  for (let i = 0; i < 50 && !wsUrl; i++) {
    await sleep(200);
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) wsUrl = page.webSocketDebuggerUrl;
    } catch {
      // 等待浏览器启动
    }
  }
  if (!wsUrl) {
    child.kill();
    throw new Error('Unable to connect to Edge DevTools');
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolveOpen, rejectOpen) => {
    ws.addEventListener('open', resolveOpen);
    ws.addEventListener('error', rejectOpen);
  });

  let seq = 0;
  const pending = new Map();
  const consoleErrors = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve: res, reject: rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(`[exception] ${msg.params.exceptionDetails.text} ${msg.params.exceptionDetails.exception?.description ?? ''}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      consoleErrors.push(`[console.${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    }
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { resolve: res, reject: rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (out.exceptionDetails) {
      throw new Error(`eval failed: ${out.exceptionDetails.text} ${out.exceptionDetails.exception?.description ?? ''}`);
    }
    return out.result?.value;
  };
  const k = VIEW.width / 390; // 设计坐标 → CSS 像素
  const click = async (designX, designY) => {
    const x = designX * k;
    const y = designY * k;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(30);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(60);
  };
  const screenshot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const file = resolve(shotsDir, `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(`[shot] ${file}`);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: VIEW.width,
    height: VIEW.height,
    deviceScaleFactor: VIEW.dpr,
    mobile: true,
  });
  await send('Page.navigate', { url: BASE });
  await sleep(1200);

  const before = await evaluate('location.origin');
  if (!before) throw new Error('page did not load');

  for (const step of scenarios[scenarioName]) {
    if (step.type === 'shot') await screenshot(step.name);
    else if (step.type === 'wait') await sleep(step.ms);
    else if (step.type === 'click') await click(step.x, step.y);
    else if (step.type === 'reload') {
      await send('Page.reload', { ignoreCache: true });
      await sleep(600);
    } else if (step.type === 'clickEval') {
      const point = await evaluate(step.code);
      console.log(`[clickEval] ${JSON.stringify(point)}`);
      await click(point.x, point.y);
    } else if (step.type === 'swipeEval') {
      const pts = await evaluate(step.code);
      console.log(`[swipeEval] ${JSON.stringify(pts)}`);
      const from = { x: pts.from.x * k, y: pts.from.y * k };
      const to = { x: pts.to.x * k, y: pts.to.y * k };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none' });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 });
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const x = from.x + ((to.x - from.x) * i) / steps;
        const y = from.y + ((to.y - from.y) * i) / steps;
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
        await sleep(18);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', clickCount: 1 });
      await sleep(60);
    } else if (step.type === 'eval') {
      const value = await evaluate(step.code);
      console.log(`[eval] ${step.code.slice(0, 70)} => ${JSON.stringify(value)}`);
    } else if (step.type === 'move') {
      for (let i = 0; i < step.count; i++) {
        const value = await evaluate(`(() => {
          const s = window.__digitalStorm.session;
          if (!s) return 'no-session';
          const size = s.size;
          const blank = s.board.indexOf(0);
          const row = Math.floor(blank / size), col = blank % size;
          const cands = [];
          if (row > 0) cands.push(blank - size);
          if (row < size - 1) cands.push(blank + size);
          if (col > 0) cands.push(blank - 1);
          if (col < size - 1) cands.push(blank + 1);
          const pick = cands[${i} % cands.length];
          const r = s.tryMove(pick);
          return { accepted: r.accepted, moves: s.moves, status: s.status };
        })()`);
        console.log(`[move] ${JSON.stringify(value)}`);
        await sleep(step.delay);
      }
    }
  }

  if (consoleErrors.length > 0) {
    console.log('--- browser errors ---');
    for (const line of consoleErrors) console.log(line);
  } else {
    console.log('[ok] no runtime errors captured');
  }

  ws.close();
  child.kill();
  await sleep(300);
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});
}

main().catch((error) => {
  console.error('[shot] failed:', error);
  process.exit(1);
});
