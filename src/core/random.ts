/**
 * 可复现的伪随机数工具。
 * 所有随机性都必须通过显式种子进入，禁止在核心逻辑里直接调用 Math.random()。
 */

/** FNV-1a 32 位字符串哈希，用于把日期、种子文本转成 uint32。 */
export function hashSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32：轻量、可复现的 32 位 PRNG，返回 [0, 1)。 */
export function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 从 [0, max) 中取一个整数，rng 由调用方提供保证确定性。 */
export function randomInt(rng: () => number, max: number): number {
  if (max <= 0) return 0;
  const value = Math.floor(rng() * max);
  return value >= max ? max - 1 : value;
}

/** 生成给定种子的下一个独立种子（用于极速模式连续出题）。 */
export function deriveSeed(seed: number, step: number): number {
  let x = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/** 为经典模式生成一次性种子（这是唯一允许使用系统随机源的地方）。 */
export function freshSeed(): number {
  const a = (Date.now() & 0xffffffff) >>> 0;
  const b = Math.floor(Math.random() * 0xffffffff) >>> 0;
  return (a ^ Math.imul(b, 0x9e3779b1)) >>> 0;
}
