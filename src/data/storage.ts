/** 存储抽象：Web 用 localStorage，抖音小游戏用 tt 的同步存储，测试用内存实现。 */

export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements KVStorage {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

/**
 * 容错包装：底层存储抛异常（隐私模式、配额已满、平台接口差异）时自动退回内存副本，
 * 保证游戏流程不因存储故障而中断；同时保留一份内存镜像供同一会话内读取。
 */
export class SafeStorage implements KVStorage {
  private readonly memory = new MemoryStorage();

  constructor(private readonly inner: KVStorage | null) {}

  getItem(key: string): string | null {
    try {
      const value = this.inner?.getItem(key);
      if (typeof value === 'string') return value;
    } catch {
      // 读取失败时退回内存镜像
    }
    return this.memory.getItem(key);
  }

  setItem(key: string, value: string): void {
    const text = String(value);
    this.memory.setItem(key, text);
    try {
      this.inner?.setItem(key, text);
    } catch {
      // 写入失败（如配额不足）时仅保留内存副本，不影响当前对局
    }
  }

  removeItem(key: string): void {
    this.memory.removeItem(key);
    try {
      this.inner?.removeItem(key);
    } catch {
      // 忽略
    }
  }
}
