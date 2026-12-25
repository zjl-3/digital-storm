export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function contains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/**
 * 命中区域收集器：每帧渲染时登记按钮矩形，指针事件用最近一帧的登记结果做命中判断。
 * 放在渲染阶段登记，保证命中区域与绘制位置永远一致，不会出现「看到的和点到的不一样」。
 */
export class HitList {
  private readonly items: Array<{ id: string; rect: Rect }> = [];

  reset(): void {
    this.items.length = 0;
  }

  add(id: string, rect: Rect): Rect {
    this.items.push({ id, rect });
    return rect;
  }

  /** 返回命中的 id；后登记的元素优先（相当于绘制在上层的更先命中）。 */
  hit(x: number, y: number): string | null {
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (contains(this.items[i].rect, x, y)) return this.items[i].id;
    }
    return null;
  }
}

export function rect(x: number, y: number, w: number, h: number): Rect {
  return { x, y, w, h };
}
