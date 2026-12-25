"use strict";
(() => {
  // src/data/storage.ts
  var MemoryStorage = class {
    constructor() {
      this.data = /* @__PURE__ */ new Map();
    }
    getItem(key) {
      return this.data.has(key) ? this.data.get(key) : null;
    }
    setItem(key, value) {
      this.data.set(key, String(value));
    }
    removeItem(key) {
      this.data.delete(key);
    }
  };
  var SafeStorage = class {
    constructor(inner) {
      this.inner = inner;
      this.memory = new MemoryStorage();
    }
    getItem(key) {
      var _a;
      try {
        const value = (_a = this.inner) == null ? void 0 : _a.getItem(key);
        if (typeof value === "string") return value;
      } catch {
      }
      return this.memory.getItem(key);
    }
    setItem(key, value) {
      var _a;
      const text = String(value);
      this.memory.setItem(key, text);
      try {
        (_a = this.inner) == null ? void 0 : _a.setItem(key, text);
      } catch {
      }
    }
    removeItem(key) {
      var _a;
      this.memory.removeItem(key);
      try {
        (_a = this.inner) == null ? void 0 : _a.removeItem(key);
      } catch {
      }
    }
  };

  // src/platform/web.ts
  function createWebStorage() {
    try {
      const ls = window.localStorage;
      const probe = "__digital_storm_probe__";
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      return {
        getItem: (key) => ls.getItem(key),
        setItem: (key, value) => ls.setItem(key, value),
        removeItem: (key) => ls.removeItem(key)
      };
    } catch {
      return new MemoryStorage();
    }
  }
  var WebPlatform = class {
    constructor() {
      this.name = "web";
      this.cssWidth = 390;
      this.cssHeight = 844;
      this.dpr = 1;
      this.frameSeq = 0;
      this.shareHandler = null;
      this.showCallbacks = [];
      this.hideCallbacks = [];
      let el = document.getElementById("game");
      if (!el) {
        el = document.createElement("canvas");
        el.id = "game";
        document.body.appendChild(el);
      }
      this.el = el;
      const ctx = el.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Canvas 2D context is unavailable");
      this.ctx = ctx;
      this.canvas = el;
      this.storage = new SafeStorage(createWebStorage());
      this.resize();
      window.addEventListener("resize", () => this.resize());
      window.addEventListener("orientationchange", () => this.resize());
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.hideCallbacks.forEach((cb) => cb());
        else this.showCallbacks.forEach((cb) => cb());
      });
    }
    resize() {
      const rect = this.el.getBoundingClientRect();
      const cssWidth = Math.max(1, Math.round(rect.width || window.innerWidth || 390));
      const cssHeight = Math.max(1, Math.round(rect.height || window.innerHeight || 844));
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      this.cssWidth = cssWidth;
      this.cssHeight = cssHeight;
      this.dpr = dpr;
      const pw = Math.round(cssWidth * dpr);
      const ph = Math.round(cssHeight * dpr);
      if (this.el.width !== pw || this.el.height !== ph) {
        this.el.width = pw;
        this.el.height = ph;
      }
    }
    now() {
      return performance.now();
    }
    createOffscreenCanvas(width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      return canvas;
    }
    metrics() {
      return { width: this.cssWidth, height: this.cssHeight, pixelRatio: this.dpr, safeTop: 0, safeBottom: 0 };
    }
    requestFrame(callback) {
      var _a;
      const id = ++this.frameSeq;
      const raf = (_a = window.requestAnimationFrame) != null ? _a : (cb) => window.setTimeout(() => cb(performance.now()), 16);
      raf(() => callback());
      return id;
    }
    cancelFrame(id) {
    }
    onPointer(handlers) {
      const toLocal = (event) => {
        const rect = this.el.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
      };
      this.el.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        try {
          this.el.setPointerCapture(event.pointerId);
        } catch {
        }
        const p = toLocal(event);
        handlers.down(p.x, p.y);
      });
      this.el.addEventListener("pointermove", (event) => {
        if (event.buttons === 0 && event.pointerType === "mouse") return;
        const p = toLocal(event);
        handlers.move(p.x, p.y);
      });
      const finish = (event) => {
        const p = toLocal(event);
        handlers.up(p.x, p.y);
      };
      this.el.addEventListener("pointerup", finish);
      this.el.addEventListener("pointercancel", () => {
        var _a;
        return (_a = handlers.cancel) == null ? void 0 : _a.call(handlers);
      });
      this.el.addEventListener("contextmenu", (event) => event.preventDefault());
    }
    onShow(callback) {
      this.showCallbacks.push(callback);
    }
    onHide(callback) {
      this.hideCallbacks.push(callback);
    }
    vibrateShort() {
      try {
        if (typeof navigator.vibrate === "function") navigator.vibrate(12);
      } catch {
      }
    }
    setShareHandler(handler) {
      this.shareHandler = handler;
    }
    /** 供宿主页面或调试面板读取当前注册的分享内容 */
    getSharePayload() {
      return this.shareHandler ? this.shareHandler() : null;
    }
    async share(payload) {
      var _a;
      const nav = navigator;
      if (typeof nav.share === "function") {
        try {
          await nav.share({ title: payload.title, text: (_a = payload.desc) != null ? _a : payload.title });
          return "shared";
        } catch (error) {
          if (error && error.name === "AbortError") return "cancelled";
        }
      }
      const copied = await this.copyText(payload.desc ? `${payload.title}
${payload.desc}` : payload.title);
      return copied ? "copied" : "unsupported";
    }
    async copyText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch {
      }
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        return ok;
      } catch {
        return false;
      }
    }
    async saveImage(dataUrl, filename) {
      try {
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return true;
      } catch {
        return false;
      }
    }
  };

  // src/platform/douyin.ts
  var DouyinPlatform = class {
    constructor(tt) {
      this.tt = tt;
      this.name = "douyin";
      this.width = 390;
      this.height = 844;
      this.pixelRatio = 1;
      this.safeTop = 0;
      this.safeBottom = 0;
      this.frameSeq = 0;
      this.shareHandler = null;
      var _a, _b;
      if (typeof tt.createCanvas !== "function") {
        throw new Error("tt.createCanvas is not available");
      }
      const canvas = tt.createCanvas();
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Douyin canvas 2D context is unavailable");
      this.canvas = canvas;
      this.ctx = ctx;
      let info = {};
      try {
        info = tt.getSystemInfoSync ? tt.getSystemInfoSync() : {};
      } catch {
        info = {};
      }
      this.width = Number(info.windowWidth) > 0 ? Number(info.windowWidth) : 390;
      this.height = Number(info.windowHeight) > 0 ? Number(info.windowHeight) : 844;
      this.pixelRatio = Number(info.pixelRatio) > 0 ? Math.min(3, Number(info.pixelRatio)) : 1;
      this.safeTop = Number((_a = info.safeArea) == null ? void 0 : _a.top) > 0 ? Number((_b = info.safeArea) == null ? void 0 : _b.top) : 0;
      this.safeBottom = info.safeArea && Number(info.safeArea.bottom) > 0 ? Math.max(0, this.height - Number(info.safeArea.bottom)) : 0;
      canvas.width = Math.round(this.width * this.pixelRatio);
      canvas.height = Math.round(this.height * this.pixelRatio);
      this.storage = new SafeStorage(this.createStorage());
    }
    createStorage() {
      const tt = this.tt;
      if (typeof tt.getStorageSync !== "function" || typeof tt.setStorageSync !== "function") {
        return new MemoryStorage();
      }
      return {
        getItem: (key) => {
          var _a;
          try {
            const value = (_a = tt.getStorageSync) == null ? void 0 : _a.call(tt, key);
            return typeof value === "string" && value !== "" ? value : null;
          } catch {
            return null;
          }
        },
        setItem: (key, value) => {
          var _a;
          (_a = tt.setStorageSync) == null ? void 0 : _a.call(tt, key, value);
        },
        removeItem: (key) => {
          var _a;
          if (typeof tt.removeStorageSync === "function") tt.removeStorageSync(key);
          else (_a = tt.setStorageSync) == null ? void 0 : _a.call(tt, key, "");
        }
      };
    }
    createOffscreenCanvas(width, height) {
      const canvas = this.tt.createCanvas ? this.tt.createCanvas() : this.canvas;
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      return canvas;
    }
    now() {
      const perf = globalThis.performance;
      if (perf && typeof perf.now === "function") return perf.now();
      return Date.now();
    }
    metrics() {
      return {
        width: this.width,
        height: this.height,
        pixelRatio: this.pixelRatio,
        safeTop: this.safeTop,
        safeBottom: this.safeBottom
      };
    }
    requestFrame(callback) {
      const id = ++this.frameSeq;
      const raf = globalThis.requestAnimationFrame;
      if (typeof raf === "function") {
        raf(() => callback());
      } else {
        setTimeout(() => callback(), 16);
      }
      return id;
    }
    cancelFrame(_id) {
    }
    onPointer(handlers) {
      var _a, _b, _c, _d;
      const tt = this.tt;
      const pointOf = (event) => {
        var _a2, _b2, _c2;
        const touch = (_c2 = (_a2 = event.touches) == null ? void 0 : _a2[0]) != null ? _c2 : (_b2 = event.changedTouches) == null ? void 0 : _b2[0];
        if (!touch) return null;
        return { x: Number(touch.clientX) || 0, y: Number(touch.clientY) || 0 };
      };
      (_a = tt.onTouchStart) == null ? void 0 : _a.call(tt, (event) => {
        const p = pointOf(event);
        if (p) handlers.down(p.x, p.y);
      });
      (_b = tt.onTouchMove) == null ? void 0 : _b.call(tt, (event) => {
        const p = pointOf(event);
        if (p) handlers.move(p.x, p.y);
      });
      const end = (event) => {
        const p = pointOf(event);
        if (p) handlers.up(p.x, p.y);
      };
      (_c = tt.onTouchEnd) == null ? void 0 : _c.call(tt, end);
      (_d = tt.onTouchCancel) == null ? void 0 : _d.call(tt, () => {
        var _a2;
        return (_a2 = handlers.cancel) == null ? void 0 : _a2.call(handlers);
      });
    }
    onShow(callback) {
      var _a, _b;
      (_b = (_a = this.tt).onShow) == null ? void 0 : _b.call(_a, callback);
    }
    onHide(callback) {
      var _a, _b;
      (_b = (_a = this.tt).onHide) == null ? void 0 : _b.call(_a, callback);
    }
    vibrateShort() {
      try {
        if (typeof this.tt.vibrateShort === "function") this.tt.vibrateShort({});
      } catch {
      }
    }
    setShareHandler(handler) {
      this.shareHandler = handler;
      const tt = this.tt;
      if (typeof tt.onShareAppMessage === "function") {
        tt.onShareAppMessage(() => {
          var _a, _b;
          const payload = handler();
          return {
            title: payload.title,
            desc: (_a = payload.desc) != null ? _a : "",
            query: (_b = payload.query) != null ? _b : ""
          };
        });
      }
    }
    getSharePayload() {
      return this.shareHandler ? this.shareHandler() : null;
    }
    async share(payload) {
      const tt = this.tt;
      if (typeof tt.shareAppMessage !== "function") {
        return await this.copyText(payload.desc ? `${payload.title}
${payload.desc}` : payload.title) ? "copied" : "unsupported";
      }
      return new Promise((resolve) => {
        var _a, _b, _c;
        try {
          (_c = tt.shareAppMessage) == null ? void 0 : _c.call(tt, {
            title: payload.title,
            desc: (_a = payload.desc) != null ? _a : "",
            query: (_b = payload.query) != null ? _b : "",
            success: () => resolve("shared"),
            fail: () => resolve("failed")
          });
        } catch {
          resolve("failed");
        }
      });
    }
    async copyText(text) {
      const tt = this.tt;
      if (typeof tt.setClipboardData !== "function") return false;
      return new Promise((resolve) => {
        var _a;
        try {
          (_a = tt.setClipboardData) == null ? void 0 : _a.call(tt, {
            data: text,
            success: () => resolve(true),
            fail: () => resolve(false)
          });
        } catch {
          resolve(false);
        }
      });
    }
    async saveImage(_dataUrl, _filename) {
      return false;
    }
  };
  function detectDouyinTT() {
    const g = globalThis;
    if (g.tt && typeof g.tt.createCanvas === "function") return g.tt;
    return null;
  }

  // src/platform/index.ts
  function createPlatform() {
    const tt = detectDouyinTT();
    if (tt) return new DouyinPlatform(tt);
    return new WebPlatform();
  }

  // src/config/constants.ts
  var APP_VERSION = "1.0.0";
  var DESIGN_WIDTH = 390;
  var SLIDE_ANIM_MS = 70;
  var WIN_DELAY_MS = 420;
  var RECENT_LIMIT = 20;
  var PROFILE_VERSION = 1;
  var DAILY_SIZE = 4;
  var DAILY_DEPTH = 80;
  var RUSH_SIZE = 4;
  var RUSH_DEPTH = 60;
  var SWIPE_THRESHOLD = 18;

  // src/config/difficulty.ts
  var DIFFICULTIES = {
    3: { size: 3, label: "3\xD73", name: "\u5165\u95E8", depth: 40, description: "\u8F7B\u677E\u70ED\u8EAB" },
    4: { size: 4, label: "4\xD74", name: "\u6807\u51C6", depth: 100, description: "\u7ECF\u5178\u4F53\u9A8C" },
    5: { size: 5, label: "5\xD75", name: "\u5927\u5E08", depth: 180, description: "\u6781\u9650\u6311\u6218" }
  };
  var DIFFICULTY_LIST = [DIFFICULTIES[3], DIFFICULTIES[4], DIFFICULTIES[5]];
  function difficultyOf(size) {
    return DIFFICULTIES[size];
  }

  // src/config/theme.ts
  var COLORS = {
    black: "#101010",
    surface: "#171717",
    surfaceAlt: "#1F1F1F",
    surfaceRaised: "#272727",
    line: "#2E2E2E",
    lineStrong: "#3D3D3D",
    white: "#FFFFFF",
    lightGray: "#E8E8E8",
    midGray: "#A0A0A0",
    dimGray: "#6E6E6E",
    green: "#B7FF45",
    greenInk: "#101010",
    greenDim: "#5C7A2C",
    red: "#FF4D4F",
    tile: "#F7F7F7",
    tileEdge: "#D9D9D9",
    tileInk: "#101010",
    tilePlaced: "#B7FF45",
    blank: "#141414",
    overlay: "rgba(8, 8, 8, 0.78)"
  };
  var FONTS = {
    /** 中文与通用界面文字：清晰的无衬线字体 */
    sans: '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif',
    /** 计时、步数等数字：等宽数字字体，避免跳动 */
    mono: '"JetBrains Mono", "DIN Alternate", "SF Mono", "Roboto Mono", Consolas, "Liberation Mono", monospace'
  };
  var RADIUS = {
    sm: 8,
    md: 12,
    lg: 18,
    pill: 999
  };

  // src/core/board.ts
  function createSolvedBoard(size) {
    const total = size * size;
    const board = [];
    for (let i = 1; i < total; i++) board.push(i);
    board.push(0);
    return board;
  }
  function validateBoardShape(board, size) {
    if (!Array.isArray(board)) return false;
    const total = size * size;
    if (board.length !== total) return false;
    const seen = new Uint8Array(total);
    for (const value of board) {
      if (!Number.isInteger(value) || value < 0 || value >= total) return false;
      if (seen[value]) return false;
      seen[value] = 1;
    }
    return true;
  }
  function blankIndex(board) {
    return board.indexOf(0);
  }
  function rowOf(index, size) {
    return Math.floor(index / size);
  }
  function colOf(index, size) {
    return index % size;
  }
  function indexOfCell(row, col, size) {
    return row * size + col;
  }
  function areAdjacent(a, b, size) {
    if (a < 0 || b < 0 || a >= size * size || b >= size * size) return false;
    const dr = Math.abs(rowOf(a, size) - rowOf(b, size));
    const dc = Math.abs(colOf(a, size) - colOf(b, size));
    return dr + dc === 1;
  }
  function neighborsOf(index, size) {
    const row = rowOf(index, size);
    const col = colOf(index, size);
    const result = [];
    if (row > 0) result.push(index - size);
    if (row < size - 1) result.push(index + size);
    if (col > 0) result.push(index - 1);
    if (col < size - 1) result.push(index + 1);
    return result;
  }
  function canMove(board, size, tileIndex) {
    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= board.length) return false;
    if (board[tileIndex] === 0) return false;
    return areAdjacent(tileIndex, blankIndex(board), size);
  }
  function applyMove(board, size, tileIndex) {
    if (!canMove(board, size, tileIndex)) return null;
    const to = blankIndex(board);
    const next = board.slice();
    const tile = next[tileIndex];
    next[to] = tile;
    next[tileIndex] = 0;
    return { board: next, tile, from: tileIndex, to };
  }
  function isSolved(board, size) {
    const total = size * size;
    if (board.length !== total) return false;
    for (let i = 0; i < total - 1; i++) {
      if (board[i] !== i + 1) return false;
    }
    return board[total - 1] === 0;
  }
  function countPlacedTiles(board, size) {
    const total = size * size;
    let count = 0;
    for (let i = 0; i < total - 1; i++) {
      if (board[i] === i + 1) count++;
    }
    return count;
  }
  function countInversions(board) {
    const tiles = board.filter((v) => v !== 0);
    let inversions = 0;
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        if (tiles[i] > tiles[j]) inversions++;
      }
    }
    return inversions;
  }
  function isSolvable(board, size) {
    if (!validateBoardShape(board, size)) return false;
    const inversions = countInversions(board);
    if (size % 2 === 1) return inversions % 2 === 0;
    const blankRowFromBottom = size - rowOf(blankIndex(board), size);
    return (inversions + blankRowFromBottom) % 2 === 1;
  }
  function tileIndexForSwipe(board, size, direction) {
    const blank = blankIndex(board);
    const row = rowOf(blank, size);
    const col = colOf(blank, size);
    let tileRow = row;
    let tileCol = col;
    if (direction === "up") tileRow = row + 1;
    if (direction === "down") tileRow = row - 1;
    if (direction === "left") tileCol = col + 1;
    if (direction === "right") tileCol = col - 1;
    if (tileRow < 0 || tileRow >= size || tileCol < 0 || tileCol >= size) return -1;
    return indexOfCell(tileRow, tileCol, size);
  }

  // src/core/random.ts
  function hashSeed(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
  function createRng(seed) {
    let state = seed >>> 0 || 2654435769;
    return () => {
      state = state + 1831565813 >>> 0;
      let t = state;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function deriveSeed(seed, step) {
    let x = (seed ^ Math.imul(step + 1, 2654435761)) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 2246822507) >>> 0;
    x ^= x >>> 13;
    x = Math.imul(x, 3266489909) >>> 0;
    x ^= x >>> 16;
    return x >>> 0;
  }
  function freshSeed() {
    const a = (Date.now() & 4294967295) >>> 0;
    const b = Math.floor(Math.random() * 4294967295) >>> 0;
    return (a ^ Math.imul(b, 2654435761)) >>> 0;
  }

  // src/core/shuffle.ts
  function generateBoard(size, options) {
    const depth = Math.max(1, Math.floor(options.depth));
    const seed = options.seed >>> 0;
    const rng = createRng(hashSeed(`digital-storm:shuffle:${size}:${seed}`));
    const board = createSolvedBoard(size);
    let blank = blankIndex(board);
    let previousBlank = -1;
    let moves = 0;
    const step = () => {
      const candidates = neighborsOf(blank, size).filter((index) => index !== previousBlank);
      const pool = candidates.length > 0 ? candidates : neighborsOf(blank, size);
      const pick = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      const tile = board[pick];
      board[blank] = tile;
      board[pick] = 0;
      previousBlank = blank;
      blank = pick;
      moves++;
    };
    const maxSteps = depth * 12 + 200;
    while (moves < depth && moves < maxSteps) step();
    let guard = 0;
    while (isSolved(board, size) && guard < 200) {
      step();
      guard++;
    }
    if (!isSolvable(board, size) || isSolved(board, size)) {
      throw new Error(`generateBoard produced an invalid board (size=${size}, seed=${seed})`);
    }
    return { board, size, seed, depth, actualMoves: moves };
  }

  // src/data/daily.ts
  function dateKeyOf(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  function dailyIdOf(dateKey) {
    return `DS-${dateKey.replace(/-/g, "")}`;
  }
  function dailyConfigFor(dateKey) {
    return {
      mode: "daily",
      size: DAILY_SIZE,
      depth: DAILY_DEPTH,
      seed: hashSeed(`digital-storm:daily:${dateKey}`),
      dailyId: dailyIdOf(dateKey),
      dateKey
    };
  }
  function msUntilNextDaily(nowMs) {
    const now = new Date(nowMs);
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
    return Math.max(0, next.getTime() - now.getTime());
  }

  // src/data/profile.ts
  var PROFILE_KEY = "digital-storm:profile";
  var CORRUPT_BACKUP_KEY = "digital-storm:profile:corrupt";
  function modeKey(mode, size) {
    return `${mode}:${size}`;
  }
  function createDefaultSettings() {
    return { sound: true, vibration: true, animations: true };
  }
  function createDefaultModeStats() {
    return { attempts: 0, completions: 0, plays: 0, bestTimeMs: null, bestMoves: null, bestBoards: null };
  }
  function createDefaultProfile() {
    return { version: PROFILE_VERSION, stats: {}, recent: [], daily: {}, settings: createDefaultSettings() };
  }
  function isRecord(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function finiteNonNeg(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
  }
  function optionalNonNeg(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  }
  var VALID_MODES = ["classic", "rush", "daily"];
  var VALID_SIZES = [3, 4, 5];
  function normalizeStats(raw) {
    const s = isRecord(raw) ? raw : {};
    return {
      attempts: Math.floor(finiteNonNeg(s.attempts, 0)),
      completions: Math.floor(finiteNonNeg(s.completions, 0)),
      plays: Math.floor(finiteNonNeg(s.plays, 0)),
      bestTimeMs: optionalNonNeg(s.bestTimeMs),
      bestMoves: optionalNonNeg(s.bestMoves),
      bestBoards: optionalNonNeg(s.bestBoards)
    };
  }
  function normalizeRecent(raw) {
    if (!Array.isArray(raw)) return [];
    const list = [];
    for (const item of raw) {
      if (!isRecord(item)) continue;
      const mode = item.mode;
      const size = Number(item.size);
      if (!VALID_MODES.includes(mode) || !VALID_SIZES.includes(size)) continue;
      const entry = {
        mode,
        size,
        timeMs: finiteNonNeg(item.timeMs, 0),
        moves: Math.floor(finiteNonNeg(item.moves, 0)),
        won: Boolean(item.won),
        completedBoards: Math.floor(finiteNonNeg(item.completedBoards, 0)),
        endReason: typeof item.endReason === "string" ? item.endReason : "unknown",
        playedAt: finiteNonNeg(item.playedAt, 0)
      };
      if (typeof item.dailyId === "string" && item.dailyId) entry.dailyId = item.dailyId;
      list.push(entry);
      if (list.length >= RECENT_LIMIT) break;
    }
    return list;
  }
  function normalizeDaily(raw) {
    const result = {};
    if (!isRecord(raw)) return result;
    for (const [dailyId, value] of Object.entries(raw)) {
      if (!isRecord(value)) continue;
      if (typeof value.dateKey !== "string") continue;
      result[dailyId] = {
        dateKey: value.dateKey,
        dailyId: typeof value.dailyId === "string" ? value.dailyId : dailyId,
        size: VALID_SIZES.includes(Number(value.size)) ? Number(value.size) : 4,
        bestTimeMs: finiteNonNeg(value.bestTimeMs, Number.POSITIVE_INFINITY),
        bestMoves: Math.floor(finiteNonNeg(value.bestMoves, Number.POSITIVE_INFINITY)),
        completions: Math.floor(finiteNonNeg(value.completions, 0))
      };
      if (!Number.isFinite(result[dailyId].bestTimeMs)) delete result[dailyId];
    }
    return result;
  }
  function normalizeSettings(raw) {
    const defaults = createDefaultSettings();
    if (!isRecord(raw)) return defaults;
    return {
      sound: typeof raw.sound === "boolean" ? raw.sound : defaults.sound,
      vibration: typeof raw.vibration === "boolean" ? raw.vibration : defaults.vibration,
      animations: typeof raw.animations === "boolean" ? raw.animations : defaults.animations
    };
  }
  function migrateProfile(raw) {
    var _a;
    if (!isRecord(raw)) return null;
    const version = typeof raw.version === "number" ? raw.version : 0;
    if (version > PROFILE_VERSION) return null;
    const base = createDefaultProfile();
    const stats = {};
    if (isRecord(raw.stats)) {
      for (const [key, value] of Object.entries(raw.stats)) {
        if (!/^(classic|rush|daily):(3|4|5)$/.test(key)) continue;
        stats[key] = normalizeStats(value);
      }
    } else if (version === 0 && isRecord(raw.classic)) {
      const old = raw.classic;
      stats["classic:4"] = {
        attempts: Math.floor(finiteNonNeg(old.attempts, 0)),
        completions: Math.floor(finiteNonNeg(old.completions, 0)),
        plays: Math.floor(finiteNonNeg(old.completions, 0)),
        bestTimeMs: optionalNonNeg(old.bestTimeMs),
        bestMoves: optionalNonNeg(old.bestMoves),
        bestBoards: null
      };
    }
    return {
      version: PROFILE_VERSION,
      stats,
      recent: normalizeRecent(raw.recent),
      daily: normalizeDaily(raw.daily),
      settings: normalizeSettings((_a = raw.settings) != null ? _a : base.settings)
    };
  }
  function loadProfile(storage) {
    let rawText = null;
    try {
      rawText = storage.getItem(PROFILE_KEY);
    } catch {
      return createDefaultProfile();
    }
    if (!rawText) return createDefaultProfile();
    try {
      const parsed = JSON.parse(rawText);
      const migrated = migrateProfile(parsed);
      if (migrated) return migrated;
      backupCorrupt(storage, rawText);
      return createDefaultProfile();
    } catch {
      backupCorrupt(storage, rawText);
      return createDefaultProfile();
    }
  }
  function backupCorrupt(storage, rawText) {
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, rawText);
    } catch {
    }
  }
  function saveProfile(storage, profile) {
    try {
      storage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
    }
  }
  function startAttempt(profile, mode, size) {
    var _a;
    const key = modeKey(mode, size);
    const prev = (_a = profile.stats[key]) != null ? _a : createDefaultModeStats();
    return {
      ...profile,
      stats: { ...profile.stats, [key]: { ...prev, attempts: prev.attempts + 1 } }
    };
  }
  function applyResult(profile, result) {
    var _a;
    const key = modeKey(result.mode, result.size);
    const prev = (_a = profile.stats[key]) != null ? _a : createDefaultModeStats();
    const next = { ...prev, plays: prev.plays + 1 };
    let newBestTime = false;
    let newBestMoves = false;
    let newDailyBest = false;
    if (result.mode === "rush") {
      next.completions = prev.completions + result.completedBoards;
      if (result.completedBoards > 0) {
        next.bestBoards = prev.bestBoards === null ? result.completedBoards : Math.max(prev.bestBoards, result.completedBoards);
      }
    } else if (result.won) {
      next.completions = prev.completions + 1;
      if (prev.bestTimeMs === null || result.timeMs < prev.bestTimeMs) {
        next.bestTimeMs = result.timeMs;
        newBestTime = true;
      }
      if (prev.bestMoves === null || result.moves < prev.bestMoves) {
        next.bestMoves = result.moves;
        newBestMoves = true;
      }
    }
    const recentEntry = {
      mode: result.mode,
      size: result.size,
      timeMs: result.timeMs,
      moves: result.moves,
      won: result.won,
      completedBoards: result.completedBoards,
      endReason: result.endReason,
      playedAt: result.playedAt
    };
    if (result.dailyId) recentEntry.dailyId = result.dailyId;
    let daily = profile.daily;
    if (result.mode === "daily" && result.won && result.dailyId && result.dateKey) {
      const before = profile.daily[result.dailyId];
      if (before) {
        const bestTime = Math.min(before.bestTimeMs, result.timeMs);
        const bestMoves = Math.min(before.bestMoves, result.moves);
        newDailyBest = result.timeMs < before.bestTimeMs || result.moves < before.bestMoves;
        daily = {
          ...profile.daily,
          [result.dailyId]: {
            ...before,
            bestTimeMs: bestTime,
            bestMoves,
            completions: before.completions + 1
          }
        };
      } else {
        newDailyBest = true;
        daily = {
          ...profile.daily,
          [result.dailyId]: {
            dateKey: result.dateKey,
            dailyId: result.dailyId,
            size: result.size,
            bestTimeMs: result.timeMs,
            bestMoves: result.moves,
            completions: 1
          }
        };
      }
    }
    return {
      profile: {
        ...profile,
        stats: { ...profile.stats, [key]: next },
        recent: [recentEntry, ...profile.recent].slice(0, RECENT_LIMIT),
        daily
      },
      newBestTime,
      newBestMoves,
      newDailyBest
    };
  }
  function getModeStats(profile, mode, size) {
    var _a;
    return (_a = profile.stats[modeKey(mode, size)]) != null ? _a : createDefaultModeStats();
  }
  function getTotals(profile) {
    let attempts = 0;
    let completions = 0;
    let plays = 0;
    for (const stats of Object.values(profile.stats)) {
      attempts += stats.attempts;
      completions += stats.completions;
      plays += stats.plays;
    }
    return { attempts, completions, plays };
  }
  function updateSettings(profile, patch) {
    return { ...profile, settings: { ...profile.settings, ...patch } };
  }

  // src/core/timer.ts
  var Stopwatch = class {
    constructor(clock = () => Date.now()) {
      this.clock = clock;
      this.accumulated = 0;
      this.startedAt = null;
    }
    get running() {
      return this.startedAt !== null;
    }
    /** 当前累计毫秒数（含正在进行的这一段）。不会为负数。 */
    get elapsedMs() {
      if (this.startedAt === null) return Math.max(0, this.accumulated);
      return Math.max(0, this.accumulated + (this.clock() - this.startedAt));
    }
    /** 开始计时；已经在计时则返回 false 且不重置起点。 */
    start() {
      if (this.startedAt !== null) return false;
      this.startedAt = this.clock();
      return true;
    }
    /** 暂停计时并把本段时长并入累计值，返回当前总时长。 */
    pause() {
      if (this.startedAt !== null) {
        this.accumulated = Math.max(0, this.accumulated + (this.clock() - this.startedAt));
        this.startedAt = null;
      }
      return this.elapsedMs;
    }
    /** 结束计时（等同暂停），返回冻结的最终时长。 */
    stop() {
      return this.pause();
    }
    /** 清零并停止。 */
    reset() {
      this.accumulated = 0;
      this.startedAt = null;
    }
    /** 从快照恢复：设置已累计时长并保持暂停，之后由调用方决定何时继续。 */
    restore(elapsedMs) {
      this.accumulated = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
      this.startedAt = null;
    }
  };
  function formatTime(ms) {
    const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
    const totalCentis = Math.floor(safe / 10);
    const centis = totalCentis % 100;
    const totalSeconds = Math.floor(totalCentis / 100);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60);
    return `${pad2(minutes)}:${pad2(seconds)}.${pad2(centis)}`;
  }
  function pad2(value) {
    return value < 10 ? `0${value}` : String(value);
  }

  // src/game/session.ts
  var BOARD_SIZES = [3, 4, 5];
  var MODES = ["classic", "rush", "daily"];
  var STATUSES = ["ready", "playing", "paused", "won", "ended"];
  var END_REASONS = ["solved", "time_up", "manual_stop"];
  function validateSessionConfig(config) {
    if (!config || !MODES.includes(config.mode)) throw new Error("Invalid session mode");
    if (!BOARD_SIZES.includes(config.size)) throw new Error("Invalid session size");
    if (!Number.isInteger(config.seed)) throw new Error("Invalid session seed");
    if (!Number.isInteger(config.depth) || config.depth < 1) throw new Error("Invalid shuffle depth");
    if (config.mode === "rush") {
      if (!config.rushDurationMs || !Number.isFinite(config.rushDurationMs) || config.rushDurationMs <= 0) {
        throw new Error("Rush mode requires a positive rushDurationMs");
      }
    }
    if (config.mode === "daily") {
      if (!config.dailyId || !config.dateKey) throw new Error("Daily mode requires dailyId and dateKey");
    }
  }
  var GameSession = class _GameSession {
    constructor(config, options = {}) {
      this.boardIndex = 0;
      this.status = "ready";
      /** 总移动步数（极速模式跨棋盘累计） */
      this.moves = 0;
      /** 当前棋盘已走步数 */
      this.boardMoves = 0;
      this.completedBoards = 0;
      this.endReason = null;
      this.lastMove = null;
      this.finalTime = null;
      this.listeners = /* @__PURE__ */ new Set();
      var _a;
      validateSessionConfig(config);
      this.config = { ...config };
      this.size = config.size;
      this.clock = (_a = options.clock) != null ? _a : () => Date.now();
      this.timer = new Stopwatch(this.clock);
      if (options.skipGenerate) {
        this.board = [];
      } else {
        this.board = this.generateBoardFor(0);
      }
    }
    /** 从快照恢复；快照非法时返回 null，由上层决定丢弃或回首页。 */
    static restore(snapshot, clock = () => Date.now()) {
      const snap = normalizeSnapshot(snapshot);
      if (!snap) return null;
      const session = new _GameSession(snap.config, { clock, skipGenerate: true });
      session.board = snap.board.slice();
      session.boardIndex = snap.boardIndex;
      session.moves = snap.moves;
      session.boardMoves = snap.boardMoves;
      session.completedBoards = snap.completedBoards;
      session.endReason = snap.endReason;
      session.timer.restore(snap.elapsedMs);
      session.finalTime = snap.finalTimeMs;
      if (snap.status === "won" || snap.status === "ended") {
        session.status = snap.status;
      } else if (snap.status === "ready") {
        session.status = "ready";
      } else {
        session.status = "paused";
      }
      return session;
    }
    get elapsedMs() {
      var _a;
      return this.isFinished ? (_a = this.finalTime) != null ? _a : this.timer.elapsedMs : this.timer.elapsedMs;
    }
    get finalTimeMs() {
      return this.finalTime;
    }
    get isFinished() {
      return this.status === "won" || this.status === "ended";
    }
    get isTiming() {
      return this.timer.running;
    }
    /** 极速模式剩余毫秒；其他模式返回 null */
    get remainingMs() {
      if (this.config.mode !== "rush" || !this.config.rushDurationMs) return null;
      return Math.max(0, this.config.rushDurationMs - this.elapsedMs);
    }
    get placedCount() {
      return countPlacedTiles(this.board, this.size);
    }
    get totalTiles() {
      return this.size * this.size - 1;
    }
    onEvent(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    emit(event) {
      for (const listener of this.listeners) listener(event);
    }
    seedFor(index) {
      return index === 0 ? this.config.seed : deriveSeed(this.config.seed, index);
    }
    generateBoardFor(index) {
      return generateBoard(this.size, { seed: this.seedFor(index), depth: this.config.depth }).board;
    }
    isTimeUp() {
      return this.config.mode === "rush" && this.config.rushDurationMs !== void 0 && this.elapsedMs >= this.config.rushDurationMs;
    }
    /**
     * 尝试移动某一格上的方块。
     * 非法移动不计步数、不触发计时、不改变任何状态。
     */
    tryMove(tileIndex) {
      if (this.isFinished) return { accepted: false, reason: "finished", status: this.status };
      if (this.status === "paused") return { accepted: false, reason: "paused", status: this.status };
      if (this.config.mode === "rush" && this.status === "playing" && this.isTimeUp()) {
        this.finishRush("time_up");
        return { accepted: false, reason: "finished", status: this.status };
      }
      const applied = applyMove(this.board, this.size, tileIndex);
      if (!applied) return { accepted: false, reason: "illegal", status: this.status };
      this.timer.start();
      if (this.status === "ready") this.status = "playing";
      this.board = applied.board;
      this.moves++;
      this.boardMoves++;
      const info = { tile: applied.tile, from: applied.from, to: applied.to, atMs: this.clock() };
      this.lastMove = info;
      const cleared = isSolved(this.board, this.size);
      this.emit({ type: "move", info, solvedBoard: cleared });
      if (cleared) {
        if (this.config.mode === "rush") {
          const clearedIndex = this.boardIndex;
          this.completedBoards++;
          this.emit({
            type: "boardCleared",
            clearedIndex,
            completedBoards: this.completedBoards,
            nextBoardIndex: this.boardIndex + 1
          });
          this.boardIndex++;
          this.boardMoves = 0;
          this.board = this.generateBoardFor(this.boardIndex);
        } else {
          const timeMs = this.timer.stop();
          this.finalTime = timeMs;
          this.status = "won";
          this.endReason = "solved";
          this.emit({ type: "won", timeMs });
          return { accepted: true, info, solvedBoard: true, status: this.status };
        }
      }
      if (this.config.mode === "rush" && this.isTimeUp()) {
        this.finishRush("time_up");
      }
      return { accepted: true, info, solvedBoard: cleared, status: this.status };
    }
    /** 每帧调用：只对极速模式做超时判定，其余模式无副作用。 */
    tick() {
      if (this.config.mode === "rush" && this.status === "playing" && this.isTimeUp()) {
        this.finishRush("time_up");
      }
      return this.status;
    }
    /** 暂停：只有进行中的对局可以暂停。 */
    pause() {
      if (this.status !== "playing") return false;
      this.timer.pause();
      this.status = "paused";
      this.emit({ type: "paused" });
      return true;
    }
    /** 从暂停恢复。 */
    resume() {
      if (this.status !== "paused") return false;
      if (this.config.mode === "rush" && this.isTimeUp()) {
        this.finishRush("time_up");
        return false;
      }
      this.timer.start();
      this.status = "playing";
      this.emit({ type: "resumed" });
      return true;
    }
    /** 手动结束本局（极速模式的「结束挑战」）。 */
    stop() {
      var _a;
      if (this.isFinished) return;
      const timeMs = this.timer.stop();
      this.finalTime = timeMs;
      this.status = "ended";
      this.endReason = (_a = this.endReason) != null ? _a : "manual_stop";
      this.emit({ type: "ended", reason: this.endReason, timeMs });
    }
    /** 切后台：进行中的对局自动暂停并冻结计时。 */
    handleHide() {
      if (this.status === "playing") return this.pause();
      return false;
    }
    finishRush(reason) {
      const timeMs = this.timer.stop();
      this.finalTime = timeMs;
      this.status = "ended";
      this.endReason = reason;
      this.emit({ type: "ended", reason, timeMs });
    }
    /** 生成可持久化的快照（用于中断恢复）。 */
    serialize() {
      return {
        version: 1,
        config: { ...this.config },
        board: this.board.slice(),
        boardIndex: this.boardIndex,
        status: this.status,
        moves: this.moves,
        boardMoves: this.boardMoves,
        completedBoards: this.completedBoards,
        elapsedMs: this.elapsedMs,
        finalTimeMs: this.finalTime,
        endReason: this.endReason,
        savedAt: this.clock()
      };
    }
    /** 汇总本局结果，供结算页与个人成绩使用。 */
    buildResult(playedAt = this.clock()) {
      var _a, _b;
      return {
        mode: this.config.mode,
        size: this.size,
        timeMs: (_a = this.finalTime) != null ? _a : this.timer.elapsedMs,
        moves: this.moves,
        completedBoards: this.completedBoards,
        won: this.status === "won",
        endReason: (_b = this.endReason) != null ? _b : "manual_stop",
        dailyId: this.config.dailyId,
        dateKey: this.config.dateKey,
        playedAt
      };
    }
  };
  function normalizeSnapshot(raw) {
    if (!raw || typeof raw !== "object") return null;
    const s = raw;
    if (s.version !== 1) return null;
    try {
      const config = s.config;
      if (!config || typeof config !== "object") return null;
      validateSessionConfig(config);
      const size = config.size;
      const board = s.board;
      if (!Array.isArray(board)) return null;
      const boardCopy = board.map((value) => value);
      if (!validateBoardShape(boardCopy, size) || !isSolvable(boardCopy, size)) return null;
      const status = s.status;
      if (!STATUSES.includes(status)) return null;
      const endReason = s.endReason === null || s.endReason === void 0 ? null : s.endReason;
      if (endReason !== null && !END_REASONS.includes(endReason)) return null;
      const nonNegInt = (value) => {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
        return Math.floor(value);
      };
      const boardIndex = nonNegInt(s.boardIndex);
      const moves = nonNegInt(s.moves);
      const boardMoves = nonNegInt(s.boardMoves);
      const completedBoards = nonNegInt(s.completedBoards);
      if (boardIndex === null || moves === null || boardMoves === null || completedBoards === null) return null;
      if (typeof s.elapsedMs !== "number" || !Number.isFinite(s.elapsedMs) || s.elapsedMs < 0) return null;
      const finalTimeMs = s.finalTimeMs === null || s.finalTimeMs === void 0 ? null : s.finalTimeMs;
      if (finalTimeMs !== null && (typeof finalTimeMs !== "number" || !Number.isFinite(finalTimeMs) || finalTimeMs < 0)) return null;
      return {
        version: 1,
        config,
        board: boardCopy,
        boardIndex,
        status,
        moves,
        boardMoves,
        completedBoards,
        elapsedMs: s.elapsedMs,
        finalTimeMs,
        endReason,
        savedAt: typeof s.savedAt === "number" && Number.isFinite(s.savedAt) ? s.savedAt : 0
      };
    } catch {
      return null;
    }
  }

  // src/platform/sfx.ts
  var NullSfx = class {
    setEnabled(_enabled) {
    }
    move() {
    }
    clearBoard() {
    }
    win() {
    }
    error() {
    }
    tap() {
    }
  };
  var WebAudioSfx = class {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }
    setEnabled(enabled) {
      this.enabled = enabled;
    }
    ensureContext() {
      var _a;
      if (!this.enabled) return null;
      try {
        if (!this.ctx) {
          const Ctor = (_a = window.AudioContext) != null ? _a : window.webkitAudioContext;
          if (!Ctor) return null;
          this.ctx = new Ctor();
        }
        if (this.ctx.state === "suspended") void this.ctx.resume();
        return this.ctx;
      } catch {
        return null;
      }
    }
    beep(frequency, durationMs, type, gainValue, delayMs = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      try {
        const start = ctx.currentTime + delayMs / 1e3;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(1e-4, start);
        gain.gain.exponentialRampToValueAtTime(gainValue, start + 8e-3);
        gain.gain.exponentialRampToValueAtTime(1e-4, start + durationMs / 1e3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + durationMs / 1e3 + 0.02);
      } catch {
      }
    }
    move() {
      this.beep(520, 34, "triangle", 0.045);
    }
    clearBoard() {
      this.beep(660, 70, "triangle", 0.06);
      this.beep(880, 90, "triangle", 0.06, 70);
    }
    win() {
      this.beep(660, 110, "triangle", 0.07);
      this.beep(880, 110, "triangle", 0.07, 110);
      this.beep(1320, 180, "triangle", 0.075, 220);
    }
    error() {
      this.beep(150, 70, "square", 0.03);
    }
    tap() {
      this.beep(420, 26, "triangle", 0.03);
    }
  };
  function createSfx(platformName) {
    if (platformName === "web" && typeof window !== "undefined") return new WebAudioSfx();
    return new NullSfx();
  }

  // src/ui/draw.ts
  function fontString(style) {
    var _a;
    const weight = (_a = style.weight) != null ? _a : 500;
    const family = style.font === "mono" ? FONTS.mono : FONTS.sans;
    return `${weight} ${style.size}px ${family}`;
  }
  function drawText(ctx, text, x, y, style) {
    var _a, _b;
    ctx.font = fontString(style);
    ctx.fillStyle = style.color;
    ctx.textAlign = (_a = style.align) != null ? _a : "left";
    ctx.textBaseline = (_b = style.baseline) != null ? _b : "alphabetic";
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  }
  function drawSpacedText(ctx, text, centerX, y, spacing, style) {
    var _a;
    ctx.font = fontString(style);
    ctx.fillStyle = style.color;
    ctx.textAlign = "left";
    ctx.textBaseline = (_a = style.baseline) != null ? _a : "alphabetic";
    const chars = Array.from(text);
    let total = 0;
    const widths = chars.map((ch) => {
      const w = ctx.measureText(ch).width;
      total += w;
      return w;
    });
    total += spacing * Math.max(0, chars.length - 1);
    let cursor = centerX - total / 2;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cursor, y);
      cursor += widths[i] + spacing;
    }
    return total;
  }
  function ellipsize(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let result = text;
    while (result.length > 1 && ctx.measureText(`${result}\u2026`).width > maxWidth) {
      result = result.slice(0, -1);
    }
    return `${result}\u2026`;
  }
  function roundRectPath(ctx, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  function fillRoundRect(ctx, x, y, w, h, radius, color) {
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function strokeRoundRect(ctx, x, y, w, h, radius, color, lineWidth = 1) {
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  function withAlpha(hex, alpha) {
    const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
    if (!match) return hex;
    const num = parseInt(match[1], 16);
    const r = num >> 16 & 255;
    const g = num >> 8 & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
  }
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function easeOutCubic(t) {
    const p = clamp(t, 0, 1);
    return 1 - Math.pow(1 - p, 3);
  }

  // src/ui/components.ts
  function drawPageHeader(ctx, app, width, title) {
    const top = app.insets().top + 10;
    const back = { x: 20, y: top, w: 68, h: 34 };
    fillRoundRect(ctx, back.x, back.y, back.w, back.h, 17, COLORS.surface);
    strokeRoundRect(ctx, back.x, back.y, back.w, back.h, 17, COLORS.line, 1);
    drawText(ctx, "\u2039 \u8FD4\u56DE", back.x + back.w / 2, back.y + 22, {
      size: 13,
      color: COLORS.lightGray,
      weight: 600,
      align: "center"
    });
    drawText(ctx, title, width / 2, top + 23, {
      size: 16,
      color: COLORS.white,
      weight: 700,
      align: "center"
    });
    return { top, back, contentTop: top + 34 + 22 };
  }
  function drawPrimaryButton(ctx, r, label, fontSize = 18) {
    fillRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.lg, r.h / 2), COLORS.green);
    drawText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, {
      size: fontSize,
      color: COLORS.greenInk,
      weight: 800,
      align: "center",
      baseline: "middle"
    });
  }
  function drawOutlineButton(ctx, r, label, options = {}) {
    var _a, _b, _c, _d;
    fillRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.md, r.h / 2), (_a = options.fill) != null ? _a : COLORS.surfaceAlt);
    strokeRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.md, r.h / 2), (_b = options.border) != null ? _b : COLORS.line, 1);
    drawText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, {
      size: (_c = options.fontSize) != null ? _c : 14,
      color: (_d = options.color) != null ? _d : COLORS.lightGray,
      weight: 600,
      align: "center",
      baseline: "middle"
    });
  }
  function drawBadge(ctx, centerX, y, label, color = COLORS.green) {
    ctx.font = `700 12px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
    const textWidth = ctx.measureText(label).width;
    const w = textWidth + 24;
    const h = 28;
    fillRoundRect(ctx, centerX - w / 2, y, w, h, 14, color);
    drawText(ctx, label, centerX, y + h / 2 + 1, {
      size: 12,
      color: COLORS.greenInk,
      weight: 700,
      align: "center",
      baseline: "middle"
    });
    return w;
  }
  function drawDivider(ctx, x, y, width, color = COLORS.line) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, 1);
  }
  function drawSwitch(ctx, rightX, centerY, on) {
    const w = 46;
    const h = 26;
    const x = rightX - w;
    const y = centerY - h / 2;
    fillRoundRect(ctx, x, y, w, h, 13, on ? COLORS.green : COLORS.surfaceRaised);
    strokeRoundRect(ctx, x, y, w, h, 13, on ? COLORS.green : COLORS.lineStrong, 1);
    const knobR = 9;
    const knobX = on ? x + w - 13 : x + 13;
    ctx.beginPath();
    ctx.arc(knobX, centerY, knobR, 0, Math.PI * 2);
    ctx.fillStyle = on ? COLORS.greenInk : COLORS.midGray;
    ctx.fill();
  }

  // src/ui/widgets.ts
  function contains(rect, x, y) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }
  var HitList = class {
    constructor() {
      this.items = [];
    }
    reset() {
      this.items.length = 0;
    }
    add(id, rect) {
      this.items.push({ id, rect });
      return rect;
    }
    /** 返回命中的 id；后登记的元素优先（相当于绘制在上层的更先命中）。 */
    hit(x, y) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (contains(this.items[i].rect, x, y)) return this.items[i].id;
      }
      return null;
    }
  };

  // src/ui/screens/daily.ts
  function formatCountdown(ms) {
    const total = Math.max(0, Math.floor(ms / 1e3));
    const h = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    const s = total % 60;
    const p = (n) => n < 10 ? `0${n}` : String(n);
    return `${p(h)}:${p(m)}:${p(s)}`;
  }
  var DailyScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "daily";
      this.hits = new HitList();
      this.pressed = null;
    }
    enter() {
      this.pressed = null;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u6BCF\u65E5\u6311\u6218");
      hits.add("back", header.back);
      const pad = 24;
      const cw = w - pad * 2;
      const insets = app.insets();
      const dateKey = dateKeyOf(/* @__PURE__ */ new Date());
      const config = dailyConfigFor(dateKey);
      const record = app.profile.daily[config.dailyId];
      const cardY = header.contentTop + 8;
      const cardH = 232;
      fillRoundRect(ctx, pad, cardY, cw, cardH, 20, COLORS.surface);
      strokeRoundRect(ctx, pad, cardY, cw, cardH, 20, COLORS.line, 1);
      drawText(ctx, "\u4ECA\u65E5\u6311\u6218\u7F16\u53F7", w / 2, cardY + 34, { size: 11, color: COLORS.midGray, align: "center" });
      drawText(ctx, config.dailyId, w / 2, cardY + 72, {
        size: 27,
        weight: 800,
        font: "mono",
        color: COLORS.green,
        align: "center"
      });
      drawText(ctx, `${dateKey} \xB7 4\xD74 \u7EDF\u4E00\u68CB\u76D8 \xB7 \u56FA\u5B9A\u96BE\u5EA6`, w / 2, cardY + 98, {
        size: 12,
        color: COLORS.midGray,
        align: "center"
      });
      ctx.fillStyle = COLORS.line;
      ctx.fillRect(pad + 24, cardY + 116, cw - 48, 1);
      drawText(ctx, "\u4ECA\u65E5\u6700\u4F73", w / 2, cardY + 142, { size: 11, color: COLORS.midGray, align: "center" });
      if (record) {
        drawText(ctx, `${formatTime(record.bestTimeMs)} \xB7 ${record.bestMoves} \u6B65`, w / 2, cardY + 170, {
          size: 19,
          weight: 700,
          font: "mono",
          color: COLORS.white,
          align: "center"
        });
        drawText(ctx, `\u4ECA\u65E5\u5DF2\u5B8C\u6210 ${record.completions} \u6B21`, w / 2, cardY + 196, {
          size: 11.5,
          color: COLORS.midGray,
          align: "center"
        });
      } else {
        drawText(ctx, "\u5C1A\u672A\u901A\u5173", w / 2, cardY + 170, {
          size: 17,
          weight: 600,
          color: COLORS.dimGray,
          align: "center"
        });
        drawText(ctx, "\u5B8C\u6210\u5373\u53EF\u7559\u4E0B\u4ECA\u65E5\u9996\u4E2A\u6210\u7EE9", w / 2, cardY + 196, {
          size: 11.5,
          color: COLORS.dimGray,
          align: "center"
        });
      }
      const nextY = cardY + cardH + 34;
      drawText(ctx, "\u8DDD\u4E0B\u4E00\u671F", pad + 4, nextY, { size: 12.5, color: COLORS.midGray });
      drawText(ctx, formatCountdown(msUntilNextDaily(Date.now())), pad + cw - 4, nextY, {
        size: 17,
        weight: 700,
        font: "mono",
        color: COLORS.white,
        align: "right"
      });
      const noteY = nextY + 34;
      drawText(ctx, "\u540C\u4E00\u5929\u6240\u6709\u73A9\u5BB6\u9762\u5BF9\u5B8C\u5168\u76F8\u540C\u7684\u68CB\u76D8\uFF0C\u6210\u7EE9\u6309\u6311\u6218\u7F16\u53F7\u72EC\u7ACB\u8BB0\u5F55\u3002", pad + 4, noteY, {
        size: 11.5,
        color: COLORS.dimGray
      });
      drawText(ctx, "\u9898\u76EE\u7531\u672C\u5730\u786E\u5B9A\u6027\u7B97\u6CD5\u751F\u6210\uFF0C\u540E\u7EED\u63A5\u5165\u670D\u52A1\u7AEF\u4E0B\u53D1\u5E76\u6821\u9A8C\u3002", pad + 4, noteY + 20, {
        size: 11.5,
        color: COLORS.dimGray
      });
      const btnH = 54;
      const btnY = h - insets.bottom - 24 - btnH;
      const startRect = hits.add("start", { x: pad, y: btnY, w: cw, h: btnH });
      drawPrimaryButton(ctx, startRect, record ? "\u518D\u6B21\u6311\u6218\u4ECA\u65E5\u68CB\u76D8" : "\u5F00\u59CB\u4ECA\u65E5\u6311\u6218", 18);
      const backY = btnY - 34;
      const homeRect = hits.add("back", { x: pad, y: backY - 10, w: cw, h: 36 });
      drawText(ctx, "\u8FD4\u56DE\u9996\u9875", w / 2, homeRect.y + 22, { size: 13, color: COLORS.midGray, align: "center" });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      this.app.sfx.tap();
      if (id === "back") this.app.setScreen("home");
      else if (id === "start") this.app.startDaily(dateKeyOf(/* @__PURE__ */ new Date()));
    }
  };

  // src/ui/screens/game.ts
  var GameScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "game";
      this.hits = new HitList();
      this.anims = /* @__PURE__ */ new Map();
      this.unsub = null;
      this.pendingFinish = null;
      this.overlay = null;
      this.boardRect = { x: 24, y: 200, w: 342, h: 342 };
      this.cellGap = 8;
      this.cellSize = 0;
      this.invalid = null;
      this.clearedFlashUntil = 0;
      this.clearedFlashText = "";
      this.pointerStart = null;
    }
    // ------------------------------------------------------------------ 生命周期
    enter() {
      var _a;
      this.anims.clear();
      this.invalid = null;
      this.pointerStart = null;
      this.pendingFinish = null;
      this.clearedFlashUntil = 0;
      const session = this.app.session;
      this.overlay = session && session.status === "paused" ? "pause" : null;
      (_a = this.unsub) == null ? void 0 : _a.call(this);
      this.unsub = null;
      if (session) {
        this.unsub = session.onEvent((event) => this.handleSessionEvent(event));
      }
    }
    exit() {
      var _a;
      (_a = this.unsub) == null ? void 0 : _a.call(this);
      this.unsub = null;
      this.overlay = null;
    }
    onHide() {
      const session = this.app.session;
      if (!session) return;
      if (session.handleHide()) this.overlay = "pause";
      this.app.saveActiveSession();
    }
    onShow() {
      const session = this.app.session;
      if (session && session.status === "paused") this.overlay = "pause";
    }
    // ------------------------------------------------------------------ 会话事件
    handleSessionEvent(event) {
      const app = this.app;
      const session = app.session;
      if (!session) return;
      const now = app.now();
      switch (event.type) {
        case "move": {
          const rushCleared = session.config.mode === "rush" && event.solvedBoard;
          if (!rushCleared) this.startTileAnim(event.info, now);
          app.sfx.move();
          if (!(session.config.mode !== "rush" && event.solvedBoard)) app.saveActiveSession();
          break;
        }
        case "boardCleared": {
          this.anims.clear();
          this.clearedFlashUntil = now + 520;
          this.clearedFlashText = "\u5B8C\u6210 +1";
          app.sfx.clearBoard();
          app.vibrate();
          break;
        }
        case "won": {
          app.sfx.win();
          app.vibrate();
          app.clearSavedSession();
          if (!this.pendingFinish) this.pendingFinish = { at: now + WIN_DELAY_MS, done: false };
          break;
        }
        case "ended": {
          if (event.reason === "time_up") {
            app.sfx.win();
            app.vibrate();
          }
          if (!this.pendingFinish) this.pendingFinish = { at: now + 260, done: false };
          break;
        }
        case "paused": {
          if (this.overlay !== "stopConfirm") this.overlay = "pause";
          break;
        }
        case "resumed": {
          this.overlay = null;
          break;
        }
        default:
          break;
      }
    }
    startTileAnim(info, now) {
      const session = this.app.session;
      if (!session) return;
      const size = session.size;
      const existing = this.anims.get(info.tile);
      let fromRow = rowOf(info.from, size);
      let fromCol = colOf(info.from, size);
      if (existing) {
        const current = this.currentAnimPosition(existing, now);
        if (current) {
          fromRow = current.row;
          fromCol = current.col;
        }
      }
      const duration = this.app.profile.settings.animations ? SLIDE_ANIM_MS : 0;
      this.anims.set(info.tile, {
        fromRow,
        fromCol,
        toRow: rowOf(info.to, size),
        toCol: colOf(info.to, size),
        start: now,
        duration
      });
    }
    currentAnimPosition(anim, now) {
      if (anim.duration <= 0) return null;
      const p = (now - anim.start) / anim.duration;
      if (p >= 1) return null;
      const t = easeOutCubic(clamp(p, 0, 1));
      return {
        row: anim.fromRow + (anim.toRow - anim.fromRow) * t,
        col: anim.fromCol + (anim.toCol - anim.fromCol) * t
      };
    }
    // ------------------------------------------------------------------ 每帧更新
    update(_dtMs) {
      const app = this.app;
      const session = app.session;
      if (!session) return;
      const now = app.now();
      session.tick();
      if (session.isFinished && !this.pendingFinish) {
        this.pendingFinish = { at: now + 260, done: false };
      }
      for (const [tile, anim] of this.anims) {
        if (now >= anim.start + anim.duration) this.anims.delete(tile);
      }
      if (this.invalid && now > this.invalid.until) this.invalid = null;
      if (this.clearedFlashUntil > 0 && now > this.clearedFlashUntil) this.clearedFlashUntil = 0;
      if (this.pendingFinish && !this.pendingFinish.done && now >= this.pendingFinish.at) {
        this.pendingFinish.done = true;
        app.completeSession(session);
      }
    }
    // ------------------------------------------------------------------ 渲染
    render(ctx, w, h) {
      var _a;
      const app = this.app;
      const session = app.session;
      if (!session) return;
      const hits = this.hits;
      hits.reset();
      const now = app.now();
      const insets = app.insets();
      const pad = 24;
      const cw = w - pad * 2;
      const size = session.size;
      const mode = session.config.mode;
      const headerTop = insets.top + 10;
      const headerH = 34;
      if (!session.isFinished) {
        const pauseRect = hits.add("pause", { x: pad, y: headerTop, w: 68, h: headerH });
        fillRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 17, COLORS.surface);
        strokeRoundRect(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 17, COLORS.line, 1);
        drawText(ctx, "\u6682\u505C", pauseRect.x + pauseRect.w / 2, pauseRect.y + 22, {
          size: 13,
          color: COLORS.lightGray,
          weight: 600,
          align: "center"
        });
        const restartRect = hits.add("restart", { x: w - pad - 68, y: headerTop, w: 68, h: headerH });
        fillRoundRect(ctx, restartRect.x, restartRect.y, restartRect.w, restartRect.h, 17, COLORS.surface);
        strokeRoundRect(ctx, restartRect.x, restartRect.y, restartRect.w, restartRect.h, 17, COLORS.line, 1);
        drawText(ctx, "\u91CD\u5F00", restartRect.x + restartRect.w / 2, restartRect.y + 22, {
          size: 13,
          color: COLORS.lightGray,
          weight: 600,
          align: "center"
        });
      }
      drawText(ctx, describeSession(session), w / 2, headerTop + 22, {
        size: 14,
        color: COLORS.white,
        weight: 700,
        align: "center"
      });
      const hudY = headerTop + headerH + 14;
      const hudH = 78;
      if (mode === "rush") {
        const leftW = cw - 122;
        const remaining = (_a = session.remainingMs) != null ? _a : 0;
        const remainingColor = session.isFinished ? COLORS.white : remaining <= 1e4 ? COLORS.red : COLORS.green;
        fillRoundRect(ctx, pad, hudY, leftW, hudH, 14, COLORS.surface);
        strokeRoundRect(ctx, pad, hudY, leftW, hudH, 14, COLORS.line, 1);
        drawText(ctx, "\u5269\u4F59\u65F6\u95F4", pad + 14, hudY + 22, { size: 11, color: COLORS.midGray });
        drawText(ctx, formatTime(remaining), pad + 14, hudY + 60, {
          size: 32,
          weight: 700,
          font: "mono",
          color: remainingColor
        });
        const rightX = pad + leftW + 10;
        const miniH = 37;
        fillRoundRect(ctx, rightX, hudY, 112, miniH, 12, COLORS.surface);
        strokeRoundRect(ctx, rightX, hudY, 112, miniH, 12, COLORS.line, 1);
        drawText(ctx, "\u5DF2\u5B8C\u6210", rightX + 12, hudY + 23, { size: 11, color: COLORS.midGray });
        drawText(ctx, `${session.completedBoards} \u76D8`, rightX + 100, hudY + 24, {
          size: 15,
          weight: 700,
          font: "mono",
          color: COLORS.green,
          align: "right"
        });
        const mini2Y = hudY + miniH + 4;
        fillRoundRect(ctx, rightX, mini2Y, 112, miniH, 12, COLORS.surface);
        strokeRoundRect(ctx, rightX, mini2Y, 112, miniH, 12, COLORS.line, 1);
        drawText(ctx, "\u603B\u6B65\u6570", rightX + 12, mini2Y + 23, { size: 11, color: COLORS.midGray });
        drawText(ctx, String(session.moves), rightX + 100, mini2Y + 24, {
          size: 15,
          weight: 700,
          font: "mono",
          color: COLORS.white,
          align: "right"
        });
      } else {
        const cardW = (cw - 10) / 2;
        fillRoundRect(ctx, pad, hudY, cardW, hudH, 14, COLORS.surface);
        strokeRoundRect(ctx, pad, hudY, cardW, hudH, 14, COLORS.line, 1);
        drawText(ctx, "\u65F6\u95F4", pad + 16, hudY + 22, { size: 11, color: COLORS.midGray });
        const timeColor = session.status === "won" ? COLORS.green : COLORS.white;
        drawText(ctx, formatTime(session.elapsedMs), pad + 16, hudY + 60, {
          size: 30,
          weight: 700,
          font: "mono",
          color: timeColor
        });
        const card2X = pad + cardW + 10;
        fillRoundRect(ctx, card2X, hudY, cardW, hudH, 14, COLORS.surface);
        strokeRoundRect(ctx, card2X, hudY, cardW, hudH, 14, COLORS.line, 1);
        drawText(ctx, "\u6B65\u6570", card2X + 16, hudY + 22, { size: 11, color: COLORS.midGray });
        drawText(ctx, String(session.moves), card2X + 16, hudY + 60, {
          size: 30,
          weight: 700,
          font: "mono",
          color: COLORS.white
        });
        drawText(ctx, `\u5F52\u4F4D ${session.placedCount}/${session.totalTiles}`, card2X + cardW - 16, hudY + 58, {
          size: 10.5,
          color: COLORS.dimGray,
          align: "right"
        });
      }
      const regionTop = hudY + hudH + 12;
      const regionBottom = h - insets.bottom - 36;
      const innerH = Math.max(160, regionBottom - 28 - regionTop);
      const side = Math.max(200, Math.min(cw, innerH));
      const bx = (w - side) / 2;
      const by = regionTop + Math.max(0, (innerH - side) / 2);
      const gap = size === 5 ? 6 : 8;
      const cell = (side - gap * (size + 1)) / size;
      const cellRadius = size === 5 ? 8 : size === 4 ? 10 : 12;
      this.boardRect = { x: bx, y: by, w: side, h: side };
      this.cellGap = gap;
      this.cellSize = cell;
      fillRoundRect(ctx, bx, by, side, side, 20, "#141414");
      strokeRoundRect(ctx, bx, by, side, side, 20, session.status === "won" ? COLORS.green : COLORS.line, session.status === "won" ? 2 : 1);
      const cellXY = (row, col) => ({
        x: bx + gap + col * (cell + gap),
        y: by + gap + row * (cell + gap)
      });
      const blank = session.board.indexOf(0);
      if (blank >= 0) {
        const p = cellXY(rowOf(blank, size), colOf(blank, size));
        fillRoundRect(ctx, p.x, p.y, cell, cell, cellRadius, "#0B0B0B");
      }
      const movingTiles = [];
      for (let i = 0; i < session.board.length; i++) {
        const value = session.board[i];
        if (value === 0) continue;
        const animating = this.anims.has(value);
        if (animating) {
          movingTiles.push({ value, index: i });
          continue;
        }
        const p = cellXY(rowOf(i, size), colOf(i, size));
        this.drawTile(ctx, value, p.x, p.y, cell, cellRadius, value === i + 1, i, now);
      }
      for (const item of movingTiles) {
        const anim = this.anims.get(item.value);
        let row = rowOf(item.index, size);
        let col = colOf(item.index, size);
        if (anim) {
          const pos = this.currentAnimPosition(anim, now);
          if (pos) {
            row = pos.row;
            col = pos.col;
          }
        }
        const x = bx + gap + col * (cell + gap);
        const y = by + gap + row * (cell + gap);
        this.drawTile(ctx, item.value, x, y, cell, cellRadius, item.value === item.index + 1, item.index, now);
      }
      if (this.invalid && now < this.invalid.until) {
        const idx = this.invalid.index;
        if (idx >= 0 && idx < session.board.length && session.board[idx] !== 0) {
          const p = cellXY(rowOf(idx, size), colOf(idx, size));
          strokeRoundRect(ctx, p.x + 1, p.y + 1, cell - 2, cell - 2, cellRadius, COLORS.red, 2);
        }
      }
      if (this.clearedFlashUntil > now) {
        const alpha = clamp((this.clearedFlashUntil - now) / 520, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        drawText(ctx, this.clearedFlashText, bx + side / 2, by + side / 2 + 10, {
          size: 28,
          weight: 800,
          font: "mono",
          color: COLORS.green,
          align: "center"
        });
        ctx.restore();
      }
      const infoY = by + side + 28;
      if (session.status === "ready") {
        drawText(ctx, "\u70B9\u51FB\u6216\u6ED1\u52A8\u4E0E\u7A7A\u767D\u683C\u76F8\u90BB\u7684\u65B9\u5757\uFF0C\u628A\u6570\u5B57\u6309\u987A\u5E8F\u5F52\u4F4D", w / 2, infoY, {
          size: 11.5,
          color: COLORS.dimGray,
          align: "center"
        });
      } else if (mode === "classic") {
        const stats = getModeStats(app.profile, "classic", size);
        const text = stats.bestTimeMs !== null ? `\u4E2A\u4EBA\u6700\u4F73 ${formatTime(stats.bestTimeMs)}${stats.bestMoves !== null ? ` \xB7 \u6700\u5C11 ${stats.bestMoves} \u6B65` : ""}` : "\u5B8C\u6210\u7B2C\u4E00\u5C40\u5373\u53EF\u8BB0\u5F55\u4E2A\u4EBA\u6700\u4F73";
        drawText(ctx, text, w / 2, infoY, { size: 11.5, color: COLORS.dimGray, align: "center" });
      } else if (mode === "daily") {
        const record = session.config.dailyId ? app.profile.daily[session.config.dailyId] : void 0;
        const text = record ? `\u4ECA\u65E5\u6700\u4F73 ${formatTime(record.bestTimeMs)} \xB7 \u6700\u5C11 ${record.bestMoves} \u6B65` : "\u4ECA\u65E5\u5C1A\u672A\u901A\u5173\uFF0C\u6210\u4E3A\u7B2C\u4E00\u4E2A\u8BB0\u5F55\u4FDD\u6301\u8005";
        drawText(ctx, text, w / 2, infoY, { size: 11.5, color: COLORS.dimGray, align: "center" });
      } else {
        const stopRect = hits.add("stop", { x: w / 2 - 70, y: infoY - 18, w: 140, h: 36 });
        drawText(ctx, "\u7ED3\u675F\u6311\u6218", stopRect.x + stopRect.w / 2, infoY + 4, {
          size: 12.5,
          color: COLORS.midGray,
          align: "center"
        });
      }
      if (this.overlay) this.renderOverlay(ctx, w, h);
    }
    drawTile(ctx, value, x, y, cell, radius, placed, index, now) {
      fillRoundRect(ctx, x, y, cell, cell, radius, COLORS.tile);
      const fontSize = Math.round(cell * (cell < 62 ? 0.42 : 0.44));
      drawText(ctx, String(value), x + cell / 2, y + cell / 2 + 1, {
        size: fontSize,
        weight: 800,
        font: "mono",
        color: COLORS.tileInk,
        align: "center",
        baseline: "middle"
      });
      if (placed) {
        const barW = cell * 0.32;
        fillRoundRect(ctx, x + (cell - barW) / 2, y + cell - 9, barW, 3, 1.5, COLORS.tilePlaced);
      }
      if (this.invalid && now < this.invalid.until && this.invalid.index === index) {
        strokeRoundRect(ctx, x + 1, y + 1, cell - 2, cell - 2, radius, COLORS.red, 2);
      }
    }
    renderOverlay(ctx, w, h) {
      const hits = this.hits;
      const app = this.app;
      ctx.fillStyle = COLORS.overlay;
      ctx.fillRect(0, 0, w, h);
      const panelW = 300;
      const panelH = 248;
      const px = (w - panelW) / 2;
      const py = (h - panelH) / 2 - 12;
      fillRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.surface);
      strokeRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.line, 1);
      if (this.overlay === "pause") {
        const session = app.session;
        const isRush = (session == null ? void 0 : session.config.mode) === "rush";
        drawText(ctx, "\u5DF2\u6682\u505C", px + panelW / 2, py + 42, { size: 22, weight: 800, color: COLORS.white, align: "center" });
        drawText(ctx, "\u8BA1\u65F6\u5DF2\u51BB\u7ED3\uFF0C\u7EE7\u7EED\u540E\u63A5\u7740\u6311\u6218", px + panelW / 2, py + 66, {
          size: 12,
          color: COLORS.midGray,
          align: "center"
        });
        const resumeRect = hits.add("resume", { x: px + 24, y: py + 88, w: panelW - 48, h: 48 });
        drawPrimaryButton(ctx, resumeRect, "\u7EE7\u7EED\u6E38\u620F", 17);
        const restartRect = hits.add("restart", { x: px + 24, y: py + 146, w: panelW - 48, h: 42 });
        drawOutlineButton(ctx, restartRect, "\u91CD\u65B0\u5F00\u59CB", { fontSize: 14 });
        const exitRect = hits.add("exit", { x: px + 24, y: py + 194, w: panelW - 48, h: 38 });
        drawText(ctx, isRush ? "\u7ED3\u675F\u6311\u6218\u5E76\u7ED3\u7B97" : "\u9000\u51FA\u672C\u5C40", px + panelW / 2, exitRect.y + 26, {
          size: 13,
          color: COLORS.midGray,
          align: "center"
        });
      } else if (this.overlay === "stopConfirm") {
        drawText(ctx, "\u63D0\u524D\u7ED3\u675F\u6311\u6218\uFF1F", px + panelW / 2, py + 46, { size: 19, weight: 800, color: COLORS.white, align: "center" });
        drawText(ctx, "\u5F53\u524D\u6210\u7EE9\u4F1A\u7ACB\u5373\u7ED3\u7B97\uFF0C\u8BA1\u65F6\u505C\u6B62", px + panelW / 2, py + 72, {
          size: 12,
          color: COLORS.midGray,
          align: "center"
        });
        const cancelRect = hits.add("cancelStop", { x: px + 24, y: py + 108, w: panelW - 48, h: 48 });
        drawOutlineButton(ctx, cancelRect, "\u7EE7\u7EED\u6311\u6218", { fontSize: 15 });
        const stopRect = hits.add("stopNow", { x: px + 24, y: py + 166, w: panelW - 48, h: 48 });
        fillRoundRect(ctx, stopRect.x, stopRect.y, stopRect.w, stopRect.h, 14, "rgba(255, 77, 79, 0.14)");
        strokeRoundRect(ctx, stopRect.x, stopRect.y, stopRect.w, stopRect.h, 14, "rgba(255, 77, 79, 0.5)", 1);
        drawText(ctx, "\u7ED3\u675F\u5E76\u7ED3\u7B97", stopRect.x + stopRect.w / 2, stopRect.y + stopRect.h / 2 + 1, {
          size: 14,
          weight: 700,
          color: COLORS.red,
          align: "center",
          baseline: "middle"
        });
      }
    }
    // ------------------------------------------------------------------ 输入
    onPointerDown(x, y) {
      this.pointerStart = { x, y };
    }
    onPointerUp(x, y) {
      const session = this.app.session;
      const start = this.pointerStart;
      this.pointerStart = null;
      if (!session) return;
      const id = this.hits.hit(x, y);
      if (this.overlay) {
        if (id) this.handleOverlayAction(id);
        return;
      }
      if (id) {
        this.handleAction(id);
        return;
      }
      if (!start || !contains(this.boardRect, x, y) || !contains(this.boardRect, start.x, start.y)) return;
      if (session.isFinished || session.status === "paused") return;
      const dx = x - start.x;
      const dy = y - start.y;
      if (Math.hypot(dx, dy) < SWIPE_THRESHOLD) {
        const index = this.indexAt(start.x, start.y);
        if (index >= 0) this.attemptMove(index);
      } else {
        let direction;
        if (Math.abs(dx) >= Math.abs(dy)) direction = dx > 0 ? "right" : "left";
        else direction = dy > 0 ? "down" : "up";
        const index = tileIndexForSwipe(session.board, session.size, direction);
        if (index >= 0) this.attemptMove(index);
      }
    }
    indexAt(x, y) {
      const session = this.app.session;
      if (!session) return -1;
      const { x: bx, y: by } = this.boardRect;
      const gap = this.cellGap;
      const cell = this.cellSize;
      if (cell <= 0) return -1;
      const col = Math.floor((x - bx - gap) / (cell + gap));
      const row = Math.floor((y - by - gap) / (cell + gap));
      if (col < 0 || row < 0 || col >= session.size || row >= session.size) return -1;
      const localX = x - bx - gap - col * (cell + gap);
      const localY = y - by - gap - row * (cell + gap);
      if (localX > cell || localY > cell) return -1;
      return row * session.size + col;
    }
    attemptMove(index) {
      const session = this.app.session;
      if (!session) return;
      const outcome = session.tryMove(index);
      if (!outcome.accepted && outcome.reason === "illegal") {
        this.invalid = { index, until: this.app.now() + 200 };
        this.app.sfx.error();
        this.app.vibrate();
      }
    }
    handleAction(id) {
      const app = this.app;
      const session = app.session;
      if (!session) return;
      app.sfx.tap();
      if (id === "pause") {
        if (session.status === "playing") {
          session.pause();
          this.overlay = "pause";
        } else if (session.status === "paused") {
          this.overlay = "pause";
        }
      } else if (id === "restart") {
        app.restartSession();
      } else if (id === "stop") {
        if (session.status === "playing") this.overlay = "stopConfirm";
      }
    }
    handleOverlayAction(id) {
      const app = this.app;
      const session = app.session;
      if (!session) return;
      app.sfx.tap();
      if (id === "resume") {
        if (session.resume()) this.overlay = null;
        else this.overlay = null;
      } else if (id === "restart") {
        this.overlay = null;
        app.restartSession();
      } else if (id === "exit") {
        this.overlay = null;
        app.abandonSession();
      } else if (id === "stopNow") {
        this.overlay = null;
        session.stop();
      } else if (id === "cancelStop") {
        this.overlay = null;
      }
    }
  };

  // src/ui/screens/home.ts
  var HomeScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "home";
      this.hits = new HitList();
      this.pressed = null;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const pad = 24;
      const cw = w - pad * 2;
      const insets = app.insets();
      const baseTop = insets.top + 34;
      drawSpacedText(ctx, "\u6570\u5B57\u98CE\u66B4", w / 2, baseTop + 46, 4, {
        size: 46,
        weight: 800,
        color: COLORS.white
      });
      drawSpacedText(ctx, "DIGITAL STORM", w / 2, baseTop + 72, 6, {
        size: 11,
        weight: 600,
        color: COLORS.midGray
      });
      fillRoundRect(ctx, w / 2 - 16, baseTop + 86, 32, 3, 2, COLORS.green);
      const size = app.selectedSize;
      const spec = difficultyOf(size);
      const stats = getModeStats(app.profile, "classic", size);
      const bestY = baseTop + 108;
      const bestH = 56;
      fillRoundRect(ctx, pad, bestY, cw, bestH, 14, COLORS.surface);
      strokeRoundRect(ctx, pad, bestY, cw, bestH, 14, COLORS.line, 1);
      drawText(ctx, `\u4E2A\u4EBA\u6700\u4F73 \xB7 \u7ECF\u5178 ${spec.label}`, pad + 16, bestY + 22, {
        size: 12,
        color: COLORS.midGray,
        weight: 500
      });
      if (stats.bestTimeMs !== null) {
        drawText(ctx, formatTime(stats.bestTimeMs), pad + 16, bestY + 45, {
          size: 20,
          color: COLORS.green,
          weight: 700,
          font: "mono"
        });
      } else {
        drawText(ctx, "\u5C1A\u65E0\u5B8C\u8D5B\u7EAA\u5F55", pad + 16, bestY + 43, { size: 14, color: COLORS.dimGray, weight: 500 });
      }
      if (stats.bestMoves !== null) {
        drawText(ctx, "\u6700\u5C11\u6B65\u6570", pad + cw - 16, bestY + 22, {
          size: 11,
          color: COLORS.dimGray,
          align: "right"
        });
        drawText(ctx, `${stats.bestMoves} \u6B65`, pad + cw - 16, bestY + 45, {
          size: 15,
          color: COLORS.white,
          weight: 700,
          align: "right",
          font: "mono"
        });
      }
      const segY = bestY + bestH + 16;
      const segH = 62;
      const segGap = 8;
      const segW = (cw - segGap * 2) / 3;
      DIFFICULTY_LIST.forEach((item, index) => {
        const x = pad + index * (segW + segGap);
        const selected = item.size === size;
        const r = hits.add(`size:${item.size}`, { x, y: segY, w: segW, h: segH });
        if (selected) {
          fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.white);
        } else {
          fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.surface);
          strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.line, 1);
        }
        drawText(ctx, item.label, r.x + r.w / 2, r.y + 28, {
          size: 19,
          weight: 800,
          font: "mono",
          color: selected ? COLORS.black : COLORS.lightGray,
          align: "center"
        });
        drawText(ctx, item.name, r.x + r.w / 2, r.y + 47, {
          size: 11,
          weight: 500,
          color: selected ? "#4A4A4A" : COLORS.midGray,
          align: "center"
        });
      });
      const startY = segY + segH + 18;
      const startH = 56;
      const startRect = hits.add("start", { x: pad, y: startY, w: cw, h: startH });
      fillRoundRect(ctx, startRect.x, startRect.y, startRect.w, startRect.h, 16, COLORS.green);
      drawText(ctx, "\u5F00\u59CB\u6311\u6218", w / 2 - 10, startY + startH / 2 + 1, {
        size: 19,
        color: COLORS.greenInk,
        weight: 800,
        align: "center",
        baseline: "middle"
      });
      drawText(ctx, `${spec.label} \xB7 ${spec.name}`, startRect.x + startRect.w - 20, startY + startH / 2 + 1, {
        size: 12,
        color: "rgba(16, 16, 16, 0.62)",
        weight: 600,
        align: "right",
        baseline: "middle"
      });
      const gridY = startY + startH + 16;
      const gap = 10;
      const tileW = (cw - gap) / 2;
      const tileH = 60;
      const todayKey = dateKeyOf(/* @__PURE__ */ new Date());
      const todayId = dailyIdOf(todayKey);
      const dailyRecord = app.profile.daily[todayId];
      const rushStats = getModeStats(app.profile, "rush", 4);
      const totals = getTotals(app.profile);
      const tiles = [
        {
          id: "daily",
          col: 0,
          row: 0,
          title: "\u6BCF\u65E5\u6311\u6218",
          sub: dailyRecord ? `${todayId} \xB7 \u6700\u4F73 ${formatTime(dailyRecord.bestTimeMs)}` : `${todayId} \xB7 \u4ECA\u65E5\u53EF\u6311\u6218`
        },
        {
          id: "rush",
          col: 1,
          row: 0,
          title: "\u6781\u901F\u6311\u6218",
          sub: rushStats.bestBoards ? `\u5355\u5C40\u6700\u591A ${rushStats.bestBoards} \u76D8` : "30 \u79D2 / 60 \u79D2\u9650\u65F6"
        },
        { id: "leaderboard", col: 0, row: 1, title: "\u6392\u884C\u699C", sub: "\u597D\u53CB \xB7 \u6BCF\u65E5 \xB7 \u603B\u699C" },
        { id: "stats", col: 1, row: 1, title: "\u6211\u7684\u6210\u7EE9", sub: `\u5DF2\u901A\u5173 ${totals.completions} \u6B21` }
      ];
      for (const tile of tiles) {
        const x = pad + tile.col * (tileW + gap);
        const y = gridY + tile.row * (tileH + gap);
        const r = hits.add(tile.id, { x, y, w: tileW, h: tileH });
        fillRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.surface);
        strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 14, COLORS.line, 1);
        drawText(ctx, tile.title, r.x + 16, r.y + 26, { size: 15, color: COLORS.white, weight: 700 });
        ctx.font = '500 11px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
        const sub = ellipsize(ctx, tile.sub, r.w - 32);
        drawText(ctx, sub, r.x + 16, r.y + 45, { size: 11, color: COLORS.midGray, weight: 500 });
      }
      const settingsY = gridY + tileH * 2 + gap + 10;
      const settingsRect = hits.add("settings", { x: pad, y: settingsY, w: cw, h: 44 });
      fillRoundRect(ctx, settingsRect.x, settingsRect.y, settingsRect.w, settingsRect.h, 14, "rgba(255,255,255,0.02)");
      strokeRoundRect(ctx, settingsRect.x, settingsRect.y, settingsRect.w, settingsRect.h, 14, COLORS.line, 1);
      drawText(ctx, "\u8BBE\u7F6E", settingsRect.x + 16, settingsY + 27, { size: 13, color: COLORS.lightGray, weight: 600 });
      drawText(ctx, "\u97F3\u6548 \xB7 \u9707\u52A8 \xB7 \u52A8\u753B \xB7 \u672C\u5730\u6570\u636E", settingsRect.x + settingsRect.w - 16, settingsY + 27, {
        size: 11,
        color: COLORS.dimGray,
        align: "right"
      });
      const footY = h - 20 - insets.bottom;
      drawText(ctx, `v${APP_VERSION} \xB7 \u6296\u97F3\u5C0F\u6E38\u620F \xB7 \u6392\u884C\u699C\u4E3A\u6F14\u793A\u6570\u636E`, w / 2, footY, {
        size: 10.5,
        color: COLORS.dimGray,
        align: "center"
      });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      this.app.sfx.tap();
      const [kind, value] = id.split(":");
      switch (kind) {
        case "size":
          this.app.selectSize(Number(value));
          break;
        case "start":
          this.app.startClassic(this.app.selectedSize);
          break;
        case "daily":
          this.app.setScreen("daily");
          break;
        case "rush":
          this.app.setScreen("rush");
          break;
        case "leaderboard":
          this.app.setScreen("leaderboard");
          break;
        case "stats":
          this.app.setScreen("stats");
          break;
        case "settings":
          this.app.setScreen("settings");
          break;
        default:
          break;
      }
    }
  };

  // src/data/leaderboard.ts
  var LEADERBOARD_DEMO_NOTE = "\u6F14\u793A\u6570\u636E \xB7 \u975E\u771F\u5B9E\u73A9\u5BB6\u6392\u540D";
  var LEADERBOARD_PROVIDER_NOT_READY = "\u771F\u5B9E\u6392\u884C\u699C\u5C1A\u672A\u63A5\u5165\uFF1A\u5F53\u524D\u4EC5\u5C55\u793A\u6F14\u793A\u6570\u636E\uFF0C\u4E0D\u5305\u542B\u4EFB\u4F55\u771F\u5B9E\u73A9\u5BB6\u6216\u5728\u7EBF\u4EBA\u6570\u3002";
  var LEADERBOARD_LABELS = {
    friends: "\u597D\u53CB\u699C",
    daily: "\u6BCF\u65E5\u699C",
    global: "\u603B\u699C"
  };
  var DEMO_NAMES = [
    "\u6F14\u793A\u73A9\u5BB6 \xB7 01",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 02",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 03",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 04",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 05",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 06",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 07",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 08",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 09",
    "\u6F14\u793A\u73A9\u5BB6 \xB7 10"
  ];
  function getDemoLeaderboard(kind, dateKey) {
    const seed = hashSeed(`digital-storm:leaderboard:${kind}:${dateKey}`);
    const rng = createRng(seed);
    const baseTime = kind === "daily" ? 18e3 : kind === "friends" ? 26e3 : 21e3;
    const entries = [];
    let time = baseTime + Math.floor(rng() * 8e3);
    for (let i = 0; i < DEMO_NAMES.length; i++) {
      entries.push({
        rank: i + 1,
        name: DEMO_NAMES[(i + Math.floor(rng() * DEMO_NAMES.length)) % DEMO_NAMES.length] + ` #${i + 1}`,
        timeMs: time,
        moves: 58 + Math.floor(rng() * 90)
      });
      time += 1800 + Math.floor(rng() * 5200);
    }
    return {
      kind,
      label: LEADERBOARD_LABELS[kind],
      entries,
      demo: true,
      note: LEADERBOARD_DEMO_NOTE,
      updatedAt: 0
    };
  }

  // src/ui/screens/leaderboard.ts
  var KINDS = ["friends", "daily", "global"];
  var LeaderboardScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "leaderboard";
      this.hits = new HitList();
      this.pressed = null;
      this.kind = "friends";
    }
    enter() {
      this.pressed = null;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u6392\u884C\u699C");
      hits.add("back", header.back);
      const pad = 24;
      const cw = w - pad * 2;
      const bannerY = header.contentTop;
      const bannerH = 54;
      fillRoundRect(ctx, pad, bannerY, cw, bannerH, 14, withAlpha(COLORS.green, 0.06));
      strokeRoundRect(ctx, pad, bannerY, cw, bannerH, 14, withAlpha(COLORS.green, 0.32), 1);
      drawText(ctx, "\u6F14\u793A\u6570\u636E \xB7 \u975E\u771F\u5B9E\u73A9\u5BB6\u6392\u540D", pad + 16, bannerY + 23, {
        size: 12.5,
        weight: 700,
        color: COLORS.green
      });
      ctx.font = '500 10.5px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
      drawText(ctx, "\u63A5\u5165\u6296\u97F3\u6392\u884C\u699C\u4E0E\u670D\u52A1\u7AEF\u540E\u66FF\u6362\u4E3A\u771F\u5B9E\u6570\u636E", pad + 16, bannerY + 41, {
        size: 10.5,
        color: COLORS.midGray
      });
      const tabY = bannerY + bannerH + 14;
      const tabH = 40;
      const tabW = (cw - 16) / 3;
      KINDS.forEach((kind, index) => {
        const x = pad + index * (tabW + 8);
        const selected = kind === this.kind;
        const r = hits.add(`tab:${kind}`, { x, y: tabY, w: tabW, h: tabH });
        if (selected) {
          fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, COLORS.white);
        } else {
          fillRoundRect(ctx, r.x, r.y, r.w, r.h, 12, COLORS.surface);
          strokeRoundRect(ctx, r.x, r.y, r.w, r.h, 12, COLORS.line, 1);
        }
        drawText(ctx, LEADERBOARD_LABELS[kind], r.x + r.w / 2, r.y + 25, {
          size: 13.5,
          weight: 700,
          color: selected ? COLORS.black : COLORS.midGray,
          align: "center"
        });
      });
      const board = getDemoLeaderboard(this.kind, dateKeyOf(/* @__PURE__ */ new Date()));
      const listY = tabY + tabH + 16;
      const rowH = 45;
      board.entries.forEach((entry, index) => {
        const y = listY + index * rowH;
        if (y + rowH > h - 26) return;
        const rankText = String(entry.rank).padStart(2, "0");
        drawText(ctx, rankText, pad + 2, y + 28, {
          size: 13,
          weight: 700,
          font: "mono",
          color: entry.rank <= 3 ? COLORS.green : COLORS.dimGray
        });
        drawText(ctx, entry.name, pad + 44, y + 28, {
          size: 13.5,
          weight: 500,
          color: COLORS.lightGray
        });
        drawText(ctx, formatTime(entry.timeMs), pad + cw - 2, y + 28, {
          size: 14,
          weight: 700,
          font: "mono",
          color: COLORS.white,
          align: "right"
        });
        ctx.fillStyle = COLORS.line;
        ctx.fillRect(pad, y + rowH - 1, cw, 1);
      });
      drawText(ctx, LEADERBOARD_PROVIDER_NOT_READY, w / 2, h - 14, {
        size: 10,
        color: COLORS.dimGray,
        align: "center"
      });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      this.app.sfx.tap();
      if (id === "back") {
        this.app.setScreen("home");
      } else if (id.startsWith("tab:")) {
        const kind = id.slice(4);
        if (KINDS.includes(kind)) this.kind = kind;
      }
    }
  };

  // src/ui/screens/result.ts
  var ResultScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "result";
      this.hits = new HitList();
      this.pressed = null;
    }
    enter() {
      this.pressed = null;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const rv = app.lastResult;
      const insets = app.insets();
      const pad = 24;
      if (!rv) {
        drawText(ctx, "\u6682\u65E0\u7ED3\u7B97\u6570\u636E", w / 2, h / 2, { size: 16, color: COLORS.midGray, align: "center" });
        const backRect = hits.add("home", { x: pad, y: h - insets.bottom - 80, w: w - pad * 2, h: 52 });
        drawPrimaryButton(ctx, backRect, "\u8FD4\u56DE\u9996\u9875", 17);
        return;
      }
      const r = rv.result;
      const isRush = r.mode === "rush";
      const won = r.won;
      const top = insets.top + 24;
      drawSpacedText(ctx, "DIGITAL STORM", w / 2, top + 8, 5, { size: 10, weight: 600, color: COLORS.dimGray });
      const title = isRush ? "\u6311\u6218\u7ED3\u675F" : won ? "\u6311\u6218\u5B8C\u6210" : "\u6311\u6218\u7ED3\u675F";
      drawText(ctx, title, w / 2, top + 62, { size: 32, weight: 800, color: COLORS.white, align: "center" });
      drawText(ctx, rv.modeLabel, w / 2, top + 90, { size: 13, color: COLORS.midGray, align: "center" });
      const cardX = pad;
      const cardW = w - pad * 2;
      const cardY = top + 116;
      const cardH = 214;
      fillRoundRect(ctx, cardX, cardY, cardW, cardH, 20, COLORS.surface);
      strokeRoundRect(ctx, cardX, cardY, cardW, cardH, 20, COLORS.line, 1);
      if (isRush) {
        drawText(ctx, "\u5B8C\u6210\u68CB\u76D8", w / 2, cardY + 38, { size: 12, color: COLORS.midGray, align: "center" });
        const numberText = String(r.completedBoards);
        const numW = drawText(ctx, numberText, w / 2 - 8, cardY + 108, {
          size: 64,
          weight: 800,
          font: "mono",
          color: COLORS.green,
          align: "center"
        });
        drawText(ctx, "\u76D8", w / 2 - 8 + numW / 2 + 10, cardY + 104, { size: 16, weight: 700, color: COLORS.lightGray });
        drawDivider(ctx, cardX + 24, cardY + 128, cardW - 48);
        drawText(ctx, "\u603B\u79FB\u52A8\u6B65\u6570", cardX + 24, cardY + 156, { size: 11, color: COLORS.midGray });
        drawText(ctx, `${r.moves}`, cardX + 24, cardY + 184, { size: 22, weight: 700, font: "mono", color: COLORS.white });
        drawText(ctx, "\u6311\u6218\u65F6\u957F", cardX + cardW - 24, cardY + 156, { size: 11, color: COLORS.midGray, align: "right" });
        drawText(ctx, formatTime(r.timeMs), cardX + cardW - 24, cardY + 184, {
          size: 22,
          weight: 700,
          font: "mono",
          color: COLORS.white,
          align: "right"
        });
        drawText(ctx, r.endReason === "time_up" ? "\u65F6\u95F4\u5230 \xB7 \u81EA\u52A8\u7ED3\u7B97" : "\u5DF2\u63D0\u524D\u7ED3\u675F\u6311\u6218", w / 2, cardY + 204, {
          size: 10.5,
          color: COLORS.dimGray,
          align: "center"
        });
      } else {
        drawText(ctx, "\u5B8C\u6210\u65F6\u95F4", w / 2, cardY + 38, { size: 12, color: COLORS.midGray, align: "center" });
        drawText(ctx, formatTime(r.timeMs), w / 2, cardY + 100, {
          size: 46,
          weight: 800,
          font: "mono",
          color: won ? COLORS.green : COLORS.white,
          align: "center"
        });
        drawDivider(ctx, cardX + 24, cardY + 124, cardW - 48);
        drawText(ctx, "\u79FB\u52A8\u6B65\u6570", cardX + 24, cardY + 152, { size: 11, color: COLORS.midGray });
        drawText(ctx, `${r.moves} \u6B65`, cardX + 24, cardY + 180, {
          size: 22,
          weight: 700,
          font: "mono",
          color: COLORS.white
        });
        drawText(ctx, "\u68CB\u76D8\u96BE\u5EA6", cardX + cardW - 24, cardY + 152, { size: 11, color: COLORS.midGray, align: "right" });
        drawText(ctx, `${r.size}\xD7${r.size}`, cardX + cardW - 24, cardY + 180, {
          size: 22,
          weight: 700,
          font: "mono",
          color: COLORS.white,
          align: "right"
        });
      }
      const badges = [];
      if (rv.newBestTime) badges.push("\u65B0\u7EAA\u5F55 \xB7 \u6700\u5FEB\u65F6\u95F4");
      if (rv.newBestMoves) badges.push("\u65B0\u7EAA\u5F55 \xB7 \u6700\u5C11\u6B65\u6570");
      if (rv.newDailyBest && r.mode === "daily") badges.push("\u6BCF\u65E5\u6700\u4F73");
      if (badges.length > 0) {
        let totalW = 0;
        const widths = badges.map((label) => {
          ctx.font = '700 12px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
          const bw = ctx.measureText(label).width + 24;
          totalW += bw + 8;
          return bw;
        });
        totalW -= 8;
        let cursor = w / 2 - totalW / 2;
        const badgeY = cardY + cardH + 14;
        for (let i = 0; i < badges.length; i++) {
          drawBadge(ctx, cursor + widths[i] / 2, badgeY, badges[i]);
          cursor += widths[i] + 8;
        }
      }
      let summary = "";
      if (r.mode === "classic") {
        const stats = getModeStats(app.profile, "classic", r.size);
        if (stats.bestTimeMs !== null) {
          summary = `\u4E2A\u4EBA\u6700\u4F73 ${formatTime(stats.bestTimeMs)}${stats.bestMoves !== null ? ` \xB7 \u6700\u5C11 ${stats.bestMoves} \u6B65` : ""}`;
        }
      } else if (r.mode === "daily" && r.dailyId) {
        const record = app.profile.daily[r.dailyId];
        if (record) summary = `\u4ECA\u65E5\u6700\u4F73 ${formatTime(record.bestTimeMs)} \xB7 \u6700\u5C11 ${record.bestMoves} \u6B65`;
      } else if (r.mode === "rush") {
        const stats = getModeStats(app.profile, "rush", r.size);
        if (stats.bestBoards !== null) summary = `\u5355\u5C40\u6700\u591A\u5B8C\u6210 ${stats.bestBoards} \u76D8 \xB7 \u7D2F\u8BA1\u5B8C\u6210 ${stats.completions} \u76D8`;
      }
      if (summary) {
        drawText(ctx, summary, w / 2, cardY + cardH + 64, { size: 12, color: COLORS.midGray, align: "center" });
      }
      if (r.mode === "daily" && !rv.verifiedDaily) {
        drawText(ctx, "\u6210\u7EE9\u6821\u9A8C\u672A\u901A\u8FC7\uFF0C\u672C\u6B21\u6210\u7EE9\u4E0D\u8BA1\u5165\u6BCF\u65E5\u8BB0\u5F55", w / 2, cardY + cardH + 84, {
          size: 11,
          color: COLORS.red,
          align: "center"
        });
      }
      const btnH = 52;
      const gap = 12;
      const homeY = h - insets.bottom - 20 - 40;
      const shareY = homeY - gap - btnH;
      const againY = shareY - gap - btnH;
      const againRect = hits.add("again", { x: pad, y: againY, w: cardW, h: btnH });
      drawPrimaryButton(ctx, againRect, isRush ? "\u518D\u6311\u6218\u4E00\u6B21" : "\u518D\u6765\u4E00\u5C40", 18);
      const shareRect = hits.add("share", { x: pad, y: shareY, w: cardW, h: btnH });
      drawOutlineButton(ctx, shareRect, "\u5206\u4EAB\u6210\u7EE9\u5361", { fontSize: 15 });
      const homeRect = hits.add("home", { x: pad, y: homeY, w: cardW, h: 40 });
      drawText(ctx, "\u8FD4\u56DE\u9996\u9875", w / 2, homeRect.y + 26, { size: 13.5, color: COLORS.midGray, align: "center" });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      const app = this.app;
      app.sfx.tap();
      if (id === "again") app.restartSession();
      else if (id === "share") app.setScreen("share");
      else if (id === "home") app.abandonSession();
    }
  };

  // src/ui/screens/rush.ts
  var RushScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "rush";
      this.hits = new HitList();
      this.pressed = null;
    }
    enter() {
      this.pressed = null;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u6781\u901F\u6311\u6218");
      hits.add("back", header.back);
      const pad = 24;
      const cw = w - pad * 2;
      let y = header.contentTop + 10;
      drawText(ctx, "\u9650\u65F6\u6E05\u7A7A\u5C3D\u53EF\u80FD\u591A\u7684\u68CB\u76D8", pad, y + 16, { size: 19, weight: 800, color: COLORS.white });
      drawText(ctx, "\u6BCF\u5B8C\u6210\u4E00\u76D8\u7ACB\u5373\u8FDB\u5165\u4E0B\u4E00\u76D8\uFF0C\u6B65\u6570\u7D2F\u8BA1\uFF1B\u65F6\u95F4\u5230\u81EA\u52A8\u7ED3\u7B97\u3002", pad, y + 42, {
        size: 12,
        color: COLORS.midGray
      });
      y += 62;
      const options = [
        { seconds: 30, title: "30 \u79D2\u6311\u6218", desc: "\u8282\u594F\u7D27\u51D1 \xB7 \u51B2\u523A\u624B\u901F" },
        { seconds: 60, title: "60 \u79D2\u6311\u6218", desc: "\u66F4\u5145\u88D5 \xB7 \u5237\u65B0\u7EAA\u5F55" }
      ];
      for (const opt of options) {
        const card = hits.add(`rush:${opt.seconds * 1e3}`, { x: pad, y, w: cw, h: 108 });
        fillRoundRect(ctx, card.x, card.y, card.w, card.h, 18, COLORS.surface);
        strokeRoundRect(ctx, card.x, card.y, card.w, card.h, 18, COLORS.line, 1);
        drawText(ctx, opt.title, card.x + 20, card.y + 46, { size: 21, weight: 800, color: COLORS.white });
        drawText(ctx, opt.desc, card.x + 20, card.y + 72, { size: 12, color: COLORS.midGray });
        drawText(ctx, String(opt.seconds), card.x + card.w - 52, card.y + 62, {
          size: 42,
          weight: 800,
          font: "mono",
          color: COLORS.green,
          align: "right"
        });
        drawText(ctx, "s", card.x + card.w - 22, card.y + 62, {
          size: 15,
          weight: 700,
          font: "mono",
          color: COLORS.midGray,
          align: "right"
        });
        y += 108 + 14;
      }
      const stats = getModeStats(app.profile, "rush", 4);
      y += 8;
      const summaryText = stats.bestBoards !== null ? `\u5386\u53F2\u5355\u5C40\u6700\u591A\u5B8C\u6210 ${stats.bestBoards} \u76D8 \xB7 \u7D2F\u8BA1\u5B8C\u6210 ${stats.completions} \u76D8` : "\u8FD8\u6CA1\u6709\u6781\u901F\u6311\u6218\u8BB0\u5F55\uFF0C\u9009\u4E00\u4E2A\u9650\u65F6\u5F00\u59CB\u5427";
      drawText(ctx, summaryText, w / 2, y + 12, { size: 12, color: COLORS.midGray, align: "center" });
      const tipY = header.contentTop + 10 + 62 + 108 * 2 + 14 + 54;
      drawText(ctx, "\u6BCF\u76D8\u56FA\u5B9A\u4E3A 4\xD74 \u68CB\u76D8\uFF1B\u5B8C\u6210\u5224\u5B9A\u4E3A 1\u201315 \u987A\u5E8F\u5F52\u4F4D\u3001\u7A7A\u767D\u683C\u5728\u53F3\u4E0B\u89D2\u3002", pad + 4, tipY, {
        size: 11,
        color: COLORS.dimGray
      });
      drawText(ctx, "\u65F6\u95F4\u4EE5\u6BEB\u79D2\u8BA1\u65F6\uFF1B\u5207\u5230\u540E\u53F0\u4F1A\u81EA\u52A8\u6682\u505C\u5E76\u51BB\u7ED3\u5269\u4F59\u65F6\u95F4\u3002", pad + 4, tipY + 19, {
        size: 11,
        color: COLORS.dimGray
      });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      this.app.sfx.tap();
      if (id === "back") {
        this.app.setScreen("home");
      } else if (id.startsWith("rush:")) {
        const duration = Number(id.slice(5));
        if (duration > 0) this.app.startRush(duration);
      }
    }
  };

  // src/ui/screens/settings.ts
  var TOGGLES = [
    { key: "sound", label: "\u97F3\u6548", desc: "\u79FB\u52A8\u3001\u5B8C\u6210\u68CB\u76D8\u4E0E\u80DC\u5229\u63D0\u793A\u97F3" },
    { key: "vibration", label: "\u9707\u52A8\u53CD\u9988", desc: "\u5B8C\u6210\u68CB\u76D8\u3001\u80DC\u5229\u4E0E\u975E\u6CD5\u64CD\u4F5C\u65F6\u8F7B\u9707" },
    { key: "animations", label: "\u6ED1\u52A8\u52A8\u753B", desc: "\u5173\u95ED\u540E\u65B9\u5757\u77AC\u95F4\u5F52\u4F4D\uFF0C\u6210\u7EE9\u4E0D\u53D7\u5F71\u54CD" }
  ];
  var SettingsScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "settings";
      this.hits = new HitList();
      this.pressed = null;
      this.confirmClear = false;
    }
    enter() {
      this.pressed = null;
      this.confirmClear = false;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u8BBE\u7F6E");
      hits.add("back", header.back);
      const pad = 24;
      const cw = w - pad * 2;
      const settings = app.profile.settings;
      const cardY = header.contentTop;
      const rowH = 66;
      const cardH = TOGGLES.length * rowH;
      fillRoundRect(ctx, pad, cardY, cw, cardH, 16, COLORS.surface);
      strokeRoundRect(ctx, pad, cardY, cw, cardH, 16, COLORS.line, 1);
      TOGGLES.forEach((item, index) => {
        const y = cardY + index * rowH;
        const r = hits.add(`toggle:${item.key}`, { x: pad, y, w: cw, h: rowH });
        drawText(ctx, item.label, r.x + 18, y + 27, { size: 14.5, weight: 600, color: COLORS.white });
        drawText(ctx, item.desc, r.x + 18, y + 47, { size: 11, color: COLORS.midGray });
        drawSwitch(ctx, r.x + r.w - 18, y + rowH / 2, Boolean(settings[item.key]));
        if (index < TOGGLES.length - 1) {
          ctx.fillStyle = COLORS.line;
          ctx.fillRect(pad + 18, y + rowH - 1, cw - 36, 1);
        }
      });
      const dataY = cardY + cardH + 16;
      fillRoundRect(ctx, pad, dataY, cw, 58, 16, COLORS.surface);
      strokeRoundRect(ctx, pad, dataY, cw, 58, 16, COLORS.line, 1);
      const clearRect = hits.add("clear", { x: pad, y: dataY, w: cw, h: 58 });
      drawText(ctx, "\u6E05\u9664\u672C\u5730\u6210\u7EE9", clearRect.x + 18, dataY + 35, { size: 14, weight: 600, color: COLORS.red });
      drawText(ctx, "\u6700\u4F73\u7EAA\u5F55 / \u6700\u8FD1\u8BB0\u5F55 / \u8BBE\u7F6E", clearRect.x + cw - 18, dataY + 35, {
        size: 11,
        color: COLORS.dimGray,
        align: "right"
      });
      const infoY = dataY + 58 + 30;
      drawText(ctx, "\u5173\u4E8E", pad + 4, infoY, { size: 12, weight: 700, color: COLORS.midGray });
      const lines = [
        `\u7248\u672C v${APP_VERSION}`,
        `\u8FD0\u884C\u5E73\u53F0\uFF1A${app.platform.name === "douyin" ? "\u6296\u97F3\u5C0F\u6E38\u620F" : "\u6D4F\u89C8\u5668\u9884\u89C8\uFF08Web\uFF09"}`,
        "\u6210\u7EE9\u53EA\u4FDD\u5B58\u5728\u672C\u673A\uFF0C\u4E0D\u4F1A\u4E0A\u4F20\uFF1B\u6392\u884C\u699C\u5F53\u524D\u4E3A\u6F14\u793A\u6570\u636E\u3002"
      ];
      lines.forEach((line, index) => {
        drawText(ctx, line, pad + 4, infoY + 24 + index * 20, { size: 11.5, color: COLORS.dimGray });
      });
      if (this.confirmClear) this.renderConfirm(ctx, w, h);
    }
    renderConfirm(ctx, w, h) {
      const hits = this.hits;
      ctx.fillStyle = COLORS.overlay;
      ctx.fillRect(0, 0, w, h);
      const panelW = 304;
      const panelH = 216;
      const px = (w - panelW) / 2;
      const py = (h - panelH) / 2 - 12;
      fillRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.surface);
      strokeRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.line, 1);
      drawText(ctx, "\u6E05\u9664\u672C\u5730\u6210\u7EE9\uFF1F", px + panelW / 2, py + 44, { size: 19, weight: 800, color: COLORS.white, align: "center" });
      drawText(ctx, "\u6700\u4F73\u7EAA\u5F55\u3001\u6700\u8FD1\u8BB0\u5F55\u548C\u8BBE\u7F6E\u90FD\u4F1A\u6062\u590D\u9ED8\u8BA4\uFF0C", px + panelW / 2, py + 72, {
        size: 12,
        color: COLORS.midGray,
        align: "center"
      });
      drawText(ctx, "\u6B64\u64CD\u4F5C\u4E0D\u53EF\u64A4\u9500\u3002", px + panelW / 2, py + 92, { size: 12, color: COLORS.midGray, align: "center" });
      const cancelRect = hits.add("cancelClear", { x: px + 24, y: py + 114, w: panelW - 48, h: 44 });
      drawOutlineButton(ctx, cancelRect, "\u53D6\u6D88", { fontSize: 14 });
      const confirmRect = hits.add("confirmClear", { x: px + 24, y: py + 164 - 6, w: panelW - 48, h: 44 });
      fillRoundRect(ctx, confirmRect.x, confirmRect.y, confirmRect.w, confirmRect.h, 12, "rgba(255, 77, 79, 0.16)");
      strokeRoundRect(ctx, confirmRect.x, confirmRect.y, confirmRect.w, confirmRect.h, 12, "rgba(255, 77, 79, 0.55)", 1);
      drawText(ctx, "\u786E\u8BA4\u6E05\u9664", confirmRect.x + confirmRect.w / 2, confirmRect.y + confirmRect.h / 2 + 1, {
        size: 14,
        weight: 700,
        color: COLORS.red,
        align: "center",
        baseline: "middle"
      });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      const app = this.app;
      app.sfx.tap();
      if (this.confirmClear) {
        if (id === "cancelClear") this.confirmClear = false;
        else if (id === "confirmClear") {
          this.confirmClear = false;
          app.clearLocalData();
        }
        return;
      }
      if (id === "back") {
        app.setScreen("home");
      } else if (id === "clear") {
        this.confirmClear = true;
      } else if (id.startsWith("toggle:")) {
        const key = id.slice(7);
        const current = app.profile.settings[key];
        app.applySettings({ [key]: !current });
      }
    }
  };

  // src/ui/shareCard.ts
  var SHARE_CARD_BASE_W = 288;
  var SHARE_CARD_BASE_H = 384;
  function buildShareCardData(rv) {
    const r = rv.result;
    const date = dateKeyOf(new Date(r.playedAt));
    if (r.mode === "rush") {
      return {
        title: "\u6311\u6218\u7ED3\u675F",
        modeLabel: rv.modeLabel,
        metricLabel: "\u5B8C\u6210\u68CB\u76D8",
        metricValue: String(r.completedBoards),
        metricUnit: " \u76D8",
        stats: [
          { label: "\u603B\u79FB\u52A8\u6B65\u6570", value: `${r.moves} \u6B65` },
          { label: "\u6311\u6218\u65F6\u957F", value: formatTime(r.timeMs) },
          { label: "\u6311\u6218\u65E5\u671F", value: date }
        ]
      };
    }
    return {
      title: "\u6311\u6218\u5B8C\u6210",
      modeLabel: rv.modeLabel,
      metricLabel: "\u5B8C\u6210\u65F6\u95F4",
      metricValue: formatTime(r.timeMs),
      metricUnit: "",
      stats: [
        { label: "\u79FB\u52A8\u6B65\u6570", value: `${r.moves} \u6B65` },
        { label: "\u68CB\u76D8\u96BE\u5EA6", value: `${r.size}\xD7${r.size}` },
        { label: "\u6311\u6218\u65E5\u671F", value: date }
      ]
    };
  }
  function drawShareCard(ctx, x, y, scale, data) {
    const W = SHARE_CARD_BASE_W;
    const H = SHARE_CARD_BASE_H;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    fillRoundRect(ctx, 0, 0, W, H, 20, "#0E0E0E");
    strokeRoundRect(ctx, 0.5, 0.5, W - 1, H - 1, 20, COLORS.line, 1);
    drawText(ctx, "\u6570\u5B57\u98CE\u66B4", 22, 46, { size: 26, weight: 800, color: COLORS.white });
    drawText(ctx, "DIGITAL STORM", 22, 64, { size: 9, weight: 600, color: COLORS.midGray });
    fillRoundRect(ctx, W - 34, 34, 12, 12, 3, COLORS.green);
    fillRoundRect(ctx, 22, 80, 34, 3, 1.5, COLORS.green);
    drawText(ctx, data.modeLabel, 22, 110, { size: 12.5, weight: 600, color: COLORS.lightGray });
    drawText(ctx, data.metricLabel, 22, 142, { size: 10.5, weight: 500, color: COLORS.midGray });
    const bigSize = data.metricValue.length > 5 ? 42 : 58;
    const valueWidth = drawText(ctx, data.metricValue, 22, 200, {
      size: bigSize,
      weight: 800,
      font: "mono",
      color: COLORS.green
    });
    if (data.metricUnit) {
      drawText(ctx, data.metricUnit, 22 + valueWidth + 6, 198, { size: 15, weight: 700, color: COLORS.lightGray });
    }
    ctx.fillStyle = COLORS.line;
    ctx.fillRect(22, 222, W - 44, 1);
    let rowY = 252;
    for (const row of data.stats) {
      drawText(ctx, row.label, 22, rowY, { size: 11, weight: 500, color: COLORS.midGray });
      drawText(ctx, row.value, W - 22, rowY, {
        size: 12.5,
        weight: 600,
        font: "mono",
        color: COLORS.white,
        align: "right"
      });
      rowY += 27;
    }
    drawText(ctx, "\u6765\u6311\u6218\u6211\u7684\u7EAA\u5F55", 22, 360, { size: 11, weight: 700, color: COLORS.green });
    drawText(ctx, "DIGITAL STORM", W - 22, 360, {
      size: 8.5,
      weight: 600,
      color: COLORS.dimGray,
      align: "right"
    });
    ctx.restore();
  }

  // src/ui/screens/share.ts
  var ShareScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "share";
      this.hits = new HitList();
      this.pressed = null;
      this.busy = false;
    }
    enter() {
      this.pressed = null;
      this.busy = false;
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u6210\u7EE9\u5206\u4EAB\u5361");
      hits.add("back", header.back);
      const insets = app.insets();
      const rv = app.lastResult;
      if (!rv) {
        drawText(ctx, "\u6682\u65E0\u53EF\u5206\u4EAB\u7684\u6210\u7EE9", w / 2, h / 2, { size: 15, color: COLORS.midGray, align: "center" });
        return;
      }
      const data = buildShareCardData(rv);
      const cardW = SHARE_CARD_BASE_W;
      const cardH = SHARE_CARD_BASE_H;
      const cardX = (w - cardW) / 2;
      const cardY = header.contentTop + 8;
      drawShareCard(ctx, cardX, cardY, 1, data);
      const pad = 24;
      const cw = w - pad * 2;
      const rowY = cardY + cardH + 18;
      const halfW = (cw - 10) / 2;
      const saveRect = hits.add("save", { x: pad, y: rowY, w: halfW, h: 46 });
      drawOutlineButton(ctx, saveRect, "\u4FDD\u5B58\u56FE\u7247", { fontSize: 14 });
      const shareRect = hits.add("share", { x: pad + halfW + 10, y: rowY, w: halfW, h: 46 });
      fillRoundRect(ctx, shareRect.x, shareRect.y, shareRect.w, shareRect.h, 12, COLORS.green);
      drawText(ctx, "\u5206\u4EAB\u7ED9\u597D\u53CB", shareRect.x + shareRect.w / 2, shareRect.y + shareRect.h / 2 + 1, {
        size: 14,
        weight: 700,
        color: COLORS.greenInk,
        align: "center",
        baseline: "middle"
      });
      const copyRect = hits.add("copy", { x: pad, y: rowY + 58, w: cw, h: 42 });
      fillRoundRect(ctx, copyRect.x, copyRect.y, copyRect.w, copyRect.h, 12, COLORS.surface);
      strokeRoundRect(ctx, copyRect.x, copyRect.y, copyRect.w, copyRect.h, 12, COLORS.line, 1);
      drawText(ctx, "\u590D\u5236\u6210\u7EE9\u6587\u6848", copyRect.x + copyRect.w / 2, copyRect.y + 26, {
        size: 13,
        color: COLORS.lightGray,
        align: "center"
      });
      const tipY = Math.min(h - insets.bottom - 16, rowY + 122);
      drawText(ctx, "\u5206\u4EAB\u5361\u4EC5\u5305\u542B\u672C\u673A\u6210\u7EE9\u4FE1\u606F\uFF0C\u4E0D\u5305\u542B\u8D26\u53F7\u6216\u9690\u79C1\u6570\u636E", w / 2, tipY, {
        size: 10.5,
        color: COLORS.dimGray,
        align: "center"
      });
    }
    onPointerDown(x, y) {
      this.pressed = this.hits.hit(x, y);
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (!id || id !== this.pressed) {
        this.pressed = null;
        return;
      }
      this.pressed = null;
      const app = this.app;
      app.sfx.tap();
      if (id === "back") {
        app.setScreen(app.lastResult ? "result" : "home");
      } else if (id === "save") {
        void this.saveCard();
      } else if (id === "copy") {
        void this.copyText();
      } else if (id === "share") {
        void this.share();
      }
    }
    async saveCard() {
      if (this.busy) return;
      const app = this.app;
      const rv = app.lastResult;
      if (!rv) return;
      this.busy = true;
      try {
        const scale = 2.5;
        const canvas = app.platform.createOffscreenCanvas(SHARE_CARD_BASE_W * scale, SHARE_CARD_BASE_H * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          app.toast("\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u5BFC\u51FA\u56FE\u7247");
          return;
        }
        drawShareCard(ctx, 0, 0, scale, buildShareCardData(rv));
        const maybe = canvas;
        if (typeof maybe.toDataURL !== "function") {
          app.toast("\u5F53\u524D\u73AF\u5883\u6682\u4E0D\u652F\u6301\u4FDD\u5B58\u56FE\u7247\uFF0C\u53EF\u590D\u5236\u6587\u6848\u5206\u4EAB");
          return;
        }
        const dataUrl = maybe.toDataURL("image/png");
        const date = dateKeyOf(new Date(rv.result.playedAt));
        const ok = await app.platform.saveImage(dataUrl, `digital-storm-${date}.png`);
        app.toast(ok ? "\u6210\u7EE9\u5361\u5DF2\u4FDD\u5B58" : "\u5F53\u524D\u73AF\u5883\u6682\u4E0D\u652F\u6301\u4FDD\u5B58\u56FE\u7247\uFF0C\u53EF\u590D\u5236\u6587\u6848\u5206\u4EAB");
      } catch {
        app.toast("\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      } finally {
        this.busy = false;
      }
    }
    async copyText() {
      const app = this.app;
      const ok = await app.platform.copyText(app.shareText());
      app.toast(ok ? "\u6210\u7EE9\u6587\u6848\u5DF2\u590D\u5236" : "\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u590D\u5236");
    }
    async share() {
      if (this.busy) return;
      const app = this.app;
      this.busy = true;
      try {
        const outcome = await app.platform.share(app.buildSharePayload());
        if (outcome === "shared") app.toast("\u5DF2\u8C03\u8D77\u5206\u4EAB");
        else if (outcome === "copied") app.toast("\u5206\u4EAB\u6587\u6848\u5DF2\u590D\u5236");
        else if (outcome === "cancelled") app.toast("\u5DF2\u53D6\u6D88\u5206\u4EAB");
        else if (outcome === "unsupported") app.toast("\u5F53\u524D\u73AF\u5883\u4E0D\u652F\u6301\u76F4\u63A5\u5206\u4EAB\uFF0C\u53EF\u590D\u5236\u6587\u6848");
        else app.toast("\u5206\u4EAB\u672A\u5B8C\u6210\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      } catch {
        app.toast("\u5206\u4EAB\u672A\u5B8C\u6210\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      } finally {
        this.busy = false;
      }
    }
  };

  // src/ui/screens/stats.ts
  function recentTitle(game) {
    if (game.mode === "classic") return `\u7ECF\u5178 ${game.size}\xD7${game.size}`;
    if (game.mode === "daily") return "\u6BCF\u65E5\u6311\u6218";
    return `\u6781\u901F ${game.size}\xD7${game.size}`;
  }
  function recentValue(game) {
    if (game.mode === "rush") return `${game.completedBoards} \u76D8 \xB7 ${game.moves} \u6B65`;
    if (game.won) return `${formatTime(game.timeMs)} \xB7 ${game.moves} \u6B65`;
    return `\u672A\u5B8C\u6210 \xB7 ${game.moves} \u6B65`;
  }
  function recentTime(playedAt) {
    const d = new Date(playedAt);
    const pad = (n) => n < 10 ? `0${n}` : String(n);
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  var StatsScreen = class {
    constructor(app) {
      this.app = app;
      this.name = "stats";
      this.hits = new HitList();
    }
    render(ctx, w, h) {
      const app = this.app;
      const hits = this.hits;
      hits.reset();
      const header = drawPageHeader(ctx, app, w, "\u6211\u7684\u6210\u7EE9");
      hits.add("back", header.back);
      const pad = 24;
      const cw = w - pad * 2;
      const profile = app.profile;
      const totals = getTotals(profile);
      const sumY = header.contentTop;
      const sumH = 90;
      fillRoundRect(ctx, pad, sumY, cw, sumH, 16, COLORS.surface);
      strokeRoundRect(ctx, pad, sumY, cw, sumH, 16, COLORS.line, 1);
      drawText(ctx, "\u603B\u6311\u6218\u6B21\u6570", pad + 20, sumY + 28, { size: 11, color: COLORS.midGray });
      drawText(ctx, String(totals.attempts), pad + 20, sumY + 66, { size: 30, weight: 800, font: "mono", color: COLORS.white });
      drawText(ctx, "\u901A\u5173\u6B21\u6570", pad + cw / 2 + 6, sumY + 28, { size: 11, color: COLORS.midGray });
      drawText(ctx, String(totals.completions), pad + cw / 2 + 6, sumY + 66, {
        size: 30,
        weight: 800,
        font: "mono",
        color: COLORS.green
      });
      ctx.fillStyle = COLORS.line;
      ctx.fillRect(pad + cw / 2 - 10, sumY + 20, 1, sumH - 40);
      const bestY = sumY + sumH + 14;
      const todayId = `DS-${dateKeyOf(/* @__PURE__ */ new Date()).replace(/-/g, "")}`;
      const todayRecord = profile.daily[todayId];
      const rushStats = getModeStats(profile, "rush", 4);
      const rows = [];
      [3, 4, 5].forEach((size) => {
        var _a;
        const stats = getModeStats(profile, "classic", size);
        rows.push({
          label: `\u7ECF\u5178 ${size}\xD7${size}`,
          value: stats.bestTimeMs !== null ? `${formatTime(stats.bestTimeMs)} \xB7 ${(_a = stats.bestMoves) != null ? _a : "-"} \u6B65` : "\u2014",
          dim: stats.bestTimeMs === null
        });
      });
      rows.push({
        label: "\u6BCF\u65E5\u6311\u6218\uFF08\u4ECA\u65E5\uFF09",
        value: todayRecord ? `${formatTime(todayRecord.bestTimeMs)} \xB7 ${todayRecord.bestMoves} \u6B65` : "\u2014",
        dim: !todayRecord
      });
      rows.push({
        label: "\u6781\u901F\u6311\u6218\uFF08\u6700\u591A\u5B8C\u6210\uFF09",
        value: rushStats.bestBoards !== null ? `${rushStats.bestBoards} \u76D8` : "\u2014",
        dim: rushStats.bestBoards === null
      });
      const bestH = 42 + rows.length * 34;
      fillRoundRect(ctx, pad, bestY, cw, bestH, 16, COLORS.surface);
      strokeRoundRect(ctx, pad, bestY, cw, bestH, 16, COLORS.line, 1);
      drawText(ctx, "\u6700\u4F73\u7EAA\u5F55", pad + 16, bestY + 26, { size: 12, weight: 700, color: COLORS.midGray });
      rows.forEach((row, index) => {
        const y = bestY + 42 + index * 34;
        drawText(ctx, row.label, pad + 16, y + 18, { size: 13, color: COLORS.lightGray });
        drawText(ctx, row.value, pad + cw - 16, y + 18, {
          size: 12.5,
          weight: 600,
          font: "mono",
          color: row.dim ? COLORS.dimGray : COLORS.white,
          align: "right"
        });
        if (index < rows.length - 1) {
          ctx.fillStyle = COLORS.line;
          ctx.fillRect(pad + 16, y + 29, cw - 32, 1);
        }
      });
      const recentTitleY = bestY + bestH + 34;
      drawText(ctx, "\u6700\u8FD1\u8BB0\u5F55", pad + 2, recentTitleY, { size: 13.5, weight: 700, color: COLORS.white });
      const listTop = recentTitleY + 14;
      const limit = Math.max(0, Math.min(4, Math.floor((h - listTop - 16) / 44)));
      if (profile.recent.length === 0) {
        drawText(ctx, "\u8FD8\u6CA1\u6709\u6E38\u620F\u8BB0\u5F55\uFF0C\u56DE\u9996\u9875\u5F00\u59CB\u7B2C\u4E00\u5C40\u5427", w / 2, listTop + 40, {
          size: 12.5,
          color: COLORS.dimGray,
          align: "center"
        });
      } else {
        profile.recent.slice(0, limit).forEach((game, index) => {
          const y = listTop + index * 44;
          drawText(ctx, recentTitle(game), pad + 2, y + 20, { size: 13, color: COLORS.lightGray, weight: 500 });
          drawText(ctx, recentTime(game.playedAt), pad + 2, y + 37, { size: 10.5, color: COLORS.dimGray });
          const isFailedClassic = game.mode !== "rush" && !game.won;
          drawText(ctx, recentValue(game), pad + cw - 2, y + 26, {
            size: 12.5,
            weight: 600,
            font: "mono",
            color: isFailedClassic ? COLORS.midGray : game.mode === "rush" ? COLORS.green : COLORS.white,
            align: "right"
          });
          ctx.fillStyle = COLORS.line;
          ctx.fillRect(pad, y + 42, cw, 1);
        });
      }
    }
    onPointerUp(x, y) {
      const id = this.hits.hit(x, y);
      if (id === "back") {
        this.app.sfx.tap();
        this.app.setScreen("home");
      }
    }
  };

  // src/ui/app.ts
  var SAVED_SESSION_KEY = "digital-storm:session";
  var LAST_SIZE_KEY = "digital-storm:last-size";
  function describeSession(session) {
    const { mode, size, rushDurationMs, dailyId } = session.config;
    if (mode === "classic") return `\u7ECF\u5178\u6A21\u5F0F \xB7 ${size}\xD7${size}`;
    if (mode === "rush") return `\u6781\u901F\u6311\u6218 \xB7 ${Math.round((rushDurationMs != null ? rushDurationMs : 0) / 1e3)} \u79D2`;
    return `\u6BCF\u65E5\u6311\u6218 \xB7 ${dailyId != null ? dailyId : ""}`;
  }
  var App = class {
    constructor(platform) {
      this.session = null;
      this.lastResult = null;
      /** 首页选中的经典难度（同时持久化到本地） */
      this.selectedSize = 4;
      this.restartedFromSession = false;
      this.toastMessage = null;
      this.toastUntil = 0;
      this.lastFrame = 0;
      this.frameCount = 0;
      this.loopErrorLogged = false;
      /** 供页面读取当前帧的屏幕高度（设计坐标） */
      this.designHeight = 844;
      this.platform = platform;
      this.sfx = createSfx(platform.name);
      this.profile = loadProfile(platform.storage);
      this.sfx.setEnabled(this.profile.settings.sound);
      this.selectedSize = this.loadSelectedSize();
      this.screens = {
        home: new HomeScreen(this),
        game: new GameScreen(this),
        result: new ResultScreen(this),
        daily: new DailyScreen(this),
        rush: new RushScreen(this),
        leaderboard: new LeaderboardScreen(this),
        stats: new StatsScreen(this),
        settings: new SettingsScreen(this),
        share: new ShareScreen(this)
      };
      this.current = this.screens.home;
      platform.onPointer({
        down: (x, y) => this.dispatch("onPointerDown", x, y),
        move: (x, y) => this.dispatch("onPointerMove", x, y),
        up: (x, y) => this.dispatch("onPointerUp", x, y)
      });
      platform.onHide(() => this.handleHide());
      platform.onShow(() => this.handleShow());
      platform.setShareHandler(() => this.buildSharePayload());
      this.restoreSavedSession();
      this.startLoop();
    }
    // ------------------------------------------------------------------ 路由
    setScreen(name) {
      var _a, _b, _c, _d;
      const next = this.screens[name];
      if (this.current && this.current !== next) (_b = (_a = this.current).exit) == null ? void 0 : _b.call(_a);
      this.current = next;
      (_d = (_c = this.current).enter) == null ? void 0 : _d.call(_c);
    }
    dispatch(method, cssX, cssY) {
      var _a, _b, _c, _d;
      try {
        const m = this.platform.metrics();
        const scale = m.width / DESIGN_WIDTH;
        const x = cssX / scale;
        const y = cssY / scale;
        if (x < -20 || y < -20 || x > DESIGN_WIDTH + 20 || y > this.designHeight + 20) {
          if (method === "onPointerUp") (_b = (_a = this.current)[method]) == null ? void 0 : _b.call(_a, x, y);
          return;
        }
        (_d = (_c = this.current)[method]) == null ? void 0 : _d.call(_c, x, y);
      } catch (error) {
        this.reportError("pointer", error);
      }
    }
    // ------------------------------------------------------------------ 会话管理
    startClassic(size) {
      const spec = difficultyOf(size);
      this.selectedSize = size;
      this.persistSelectedSize();
      const session = new GameSession({ mode: "classic", size, seed: freshSeed(), depth: spec.depth });
      this.beginSession(session);
    }
    startRush(durationMs) {
      const session = new GameSession({
        mode: "rush",
        size: RUSH_SIZE,
        seed: freshSeed(),
        depth: RUSH_DEPTH,
        rushDurationMs: durationMs
      });
      this.beginSession(session);
    }
    startDaily(dateKey = dateKeyOf(/* @__PURE__ */ new Date())) {
      const config = dailyConfigFor(dateKey);
      const session = new GameSession(config);
      this.beginSession(session);
    }
    beginSession(session) {
      this.session = session;
      this.profile = startAttempt(this.profile, session.config.mode, session.size);
      this.persistProfile();
      this.saveActiveSession();
      this.setScreen("game");
    }
    /** 重新开始：沿用当前会话的模式/尺寸/限时，但换一道新题（每日挑战保持当日同一题）。 */
    restartSession() {
      var _a;
      const session = this.session;
      if (!session) return;
      const base = session.config;
      let config;
      if (base.mode === "daily") {
        const dateKey = (_a = base.dateKey) != null ? _a : dateKeyOf(/* @__PURE__ */ new Date());
        config = dailyConfigFor(dateKey);
      } else {
        config = { ...base, seed: freshSeed() };
      }
      this.beginSession(new GameSession(config));
    }
    /** 放弃当前对局并回到首页（不写入成绩）。 */
    abandonSession() {
      this.clearSavedSession();
      this.session = null;
      this.setScreen("home");
    }
    /** 会话结束（胜利 / 极速结束）时写入成绩并跳转结算页。 */
    completeSession(session, verifiedDaily = true) {
      if (this.session !== session) return;
      const result = session.buildResult();
      const outcome = applyResult(this.profile, result);
      this.profile = outcome.profile;
      this.persistProfile();
      this.clearSavedSession();
      this.lastResult = {
        result,
        modeLabel: describeSession(session),
        newBestTime: outcome.newBestTime,
        newBestMoves: outcome.newBestMoves,
        newDailyBest: outcome.newDailyBest,
        verifiedDaily
      };
      this.setScreen("result");
    }
    /** 把当前进行中的对局写入本地快照，供下次启动恢复。 */
    saveActiveSession() {
      const session = this.session;
      if (!session || session.isFinished) {
        this.clearSavedSession();
        return;
      }
      try {
        this.platform.storage.setItem(SAVED_SESSION_KEY, JSON.stringify(session.serialize()));
      } catch {
      }
    }
    clearSavedSession() {
      try {
        this.platform.storage.removeItem(SAVED_SESSION_KEY);
      } catch {
      }
    }
    restoreSavedSession() {
      let restored = null;
      try {
        const raw = this.platform.storage.getItem(SAVED_SESSION_KEY);
        if (raw) {
          const snapshot = JSON.parse(raw);
          restored = GameSession.restore(snapshot);
          if (!restored) this.clearSavedSession();
        }
      } catch {
        this.clearSavedSession();
      }
      if (restored) {
        this.session = restored;
        this.setScreen("game");
      } else {
        this.setScreen("home");
      }
    }
    // ------------------------------------------------------------------ 档案 / 设置
    persistProfile() {
      saveProfile(this.platform.storage, this.profile);
    }
    applySettings(patch) {
      this.profile = updateSettings(this.profile, patch);
      this.sfx.setEnabled(this.profile.settings.sound);
      this.persistProfile();
    }
    clearLocalData() {
      this.profile = createDefaultProfile();
      this.sfx.setEnabled(this.profile.settings.sound);
      this.selectedSize = 4;
      this.clearSavedSession();
      this.persistProfile();
      this.toast("\u672C\u5730\u6210\u7EE9\u5DF2\u6E05\u9664");
    }
    loadSelectedSize() {
      try {
        const raw = this.platform.storage.getItem(LAST_SIZE_KEY);
        const num = Number(raw);
        if (num === 3 || num === 4 || num === 5) return num;
      } catch {
      }
      return 4;
    }
    persistSelectedSize() {
      try {
        this.platform.storage.setItem(LAST_SIZE_KEY, String(this.selectedSize));
      } catch {
      }
    }
    // ------------------------------------------------------------------ 提示 / 分享
    toast(message) {
      this.toastMessage = message;
      this.toastUntil = this.now() + 2e3;
    }
    shareText() {
      const rv = this.lastResult;
      if (!rv) return `\u6570\u5B57\u98CE\u66B4 DIGITAL STORM \xB7 \u6570\u5B57\u534E\u5BB9\u9053\u7ADE\u6280\uFF0C\u6765\u6311\u6218\u4F60\u7684\u6700\u4F73\u7EAA\u5F55\uFF01`;
      const r = rv.result;
      if (r.mode === "rush") {
        return `\u3010\u6570\u5B57\u98CE\u66B4\u3011\u6781\u901F\u6311\u6218 ${rv.modeLabel.replace("\u6781\u901F\u6311\u6218 \xB7 ", "")}\uFF1A\u5B8C\u6210 ${r.completedBoards} \u76D8\uFF0C\u5171 ${r.moves} \u6B65\uFF0C\u7528\u65F6 ${formatTime(r.timeMs)}\u3002\u6765\u6311\u6218\u6211\uFF01`;
      }
      return `\u3010\u6570\u5B57\u98CE\u66B4\u3011${rv.modeLabel}\uFF1A\u5B8C\u6210\u65F6\u95F4 ${formatTime(r.timeMs)}\uFF0C\u79FB\u52A8 ${r.moves} \u6B65\u3002\u6765\u6311\u6218\u6211\u7684\u7EAA\u5F55\uFF01`;
    }
    buildSharePayload() {
      const rv = this.lastResult;
      if (!rv) {
        return { title: "\u6570\u5B57\u98CE\u66B4 DIGITAL STORM \xB7 \u6570\u5B57\u534E\u5BB9\u9053\u7ADE\u6280", desc: "\u6781\u7B80\u9ED1\u767D\u7ADE\u6280\u98CE\u6570\u5B57\u534E\u5BB9\u9053\uFF0C\u6765\u6311\u6218\u4F60\u7684\u6700\u4F73\u7EAA\u5F55\uFF01" };
      }
      const r = rv.result;
      if (r.mode === "rush") {
        return {
          title: `\u6570\u5B57\u98CE\u66B4 \xB7 ${rv.modeLabel} \u5B8C\u6210 ${r.completedBoards} \u76D8`,
          desc: `\u6211\u5728\u6570\u5B57\u98CE\u66B4\u5B8C\u6210 ${r.completedBoards} \u76D8\u3001\u5171 ${r.moves} \u6B65\uFF0C\u6765\u6311\u6218\u6211\uFF01`,
          query: `mode=rush&boards=${r.completedBoards}`
        };
      }
      return {
        title: `\u6570\u5B57\u98CE\u66B4 \xB7 ${rv.modeLabel} ${formatTime(r.timeMs)}`,
        desc: `\u6211\u7528 ${formatTime(r.timeMs)}\u3001${r.moves} \u6B65\u5B8C\u6210\u4E86\u300C${rv.modeLabel}\u300D\uFF0C\u6765\u6311\u6218\u6211\u7684\u7EAA\u5F55\uFF01`,
        query: r.dailyId ? `mode=daily&dailyId=${r.dailyId}` : `mode=classic&size=${r.size}`
      };
    }
    // ------------------------------------------------------------------ 平台生命周期
    handleHide() {
      var _a, _b, _c;
      try {
        if (this.current.name === "game") {
          (_a = this.session) == null ? void 0 : _a.handleHide();
        }
        this.saveActiveSession();
        (_c = (_b = this.current).onHide) == null ? void 0 : _c.call(_b);
      } catch (error) {
        this.reportError("hide", error);
      }
    }
    handleShow() {
      var _a, _b;
      try {
        (_b = (_a = this.current).onShow) == null ? void 0 : _b.call(_a);
      } catch (error) {
        this.reportError("show", error);
      }
    }
    // ------------------------------------------------------------------ 主循环
    now() {
      return this.platform.now();
    }
    /** 当前屏幕的安全区（逻辑设计坐标换算后的顶部/底部留白） */
    insets() {
      const m = this.platform.metrics();
      const scale = m.width / DESIGN_WIDTH;
      return { top: m.safeTop / scale, bottom: m.safeBottom / scale };
    }
    selectSize(size) {
      this.selectedSize = size;
      this.persistSelectedSize();
    }
    /** 遵循设置中的震动开关执行短震动 */
    vibrate() {
      if (this.profile.settings.vibration) this.platform.vibrateShort();
    }
    startLoop() {
      this.lastFrame = this.platform.now();
      const frame = () => {
        try {
          this.frame();
        } catch (error) {
          this.reportError("frame", error);
        }
        this.platform.requestFrame(frame);
      };
      this.platform.requestFrame(frame);
    }
    frame() {
      var _a, _b;
      const now = this.platform.now();
      const dt = Math.min(100, Math.max(0, now - this.lastFrame));
      this.lastFrame = now;
      this.frameCount++;
      const metrics = this.platform.metrics();
      const scale = metrics.width / DESIGN_WIDTH;
      const designHeight = metrics.height / scale;
      this.designHeight = designHeight;
      (_b = (_a = this.current).update) == null ? void 0 : _b.call(_a, dt);
      const ctx = this.platform.ctx;
      ctx.setTransform(metrics.pixelRatio * scale, 0, 0, metrics.pixelRatio * scale, 0, 0);
      ctx.fillStyle = COLORS.black;
      ctx.fillRect(0, 0, DESIGN_WIDTH, designHeight);
      this.current.render(ctx, DESIGN_WIDTH, designHeight);
      this.renderToast(ctx, designHeight);
    }
    renderToast(ctx, height) {
      if (!this.toastMessage || this.now() > this.toastUntil) return;
      ctx.font = `500 13px ${FONTS.sans}`;
      const textWidth = ctx.measureText(this.toastMessage).width;
      const w = Math.min(DESIGN_WIDTH - 48, textWidth + 36);
      const x = (DESIGN_WIDTH - w) / 2;
      const y = height - 92;
      fillRoundRect(ctx, x, y, w, 40, 20, "rgba(232, 232, 232, 0.96)");
      drawText(ctx, this.toastMessage, DESIGN_WIDTH / 2, y + 25, {
        size: 13,
        color: COLORS.black,
        weight: 600,
        align: "center"
      });
    }
    /** 便于调试/测试读取的运行时信息 */
    get debugInfo() {
      return { version: APP_VERSION, frames: this.frameCount };
    }
    reportError(where, error) {
      if (this.loopErrorLogged && where === "frame") return;
      this.loopErrorLogged = true;
      if (typeof console !== "undefined" && typeof console.error === "function") {
        console.error(`[digital-storm] ${where} error:`, error);
      }
    }
  };

  // src/main.ts
  function boot() {
    try {
      const platform = createPlatform();
      const app = new App(platform);
      globalThis.__digitalStorm = app;
    } catch (error) {
      if (typeof console !== "undefined" && typeof console.error === "function") {
        console.error("[digital-storm] boot failed:", error);
      }
    }
  }
  var hasDom = typeof document !== "undefined";
  if (hasDom && document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
