import { COLORS, RADIUS } from '../config/theme';
import type { App } from './app';
import { drawText, fillRoundRect, strokeRoundRect } from './draw';
import type { Rect } from './widgets';

export interface HeaderLayout {
  /** 头部按钮顶部 y（已含安全区） */
  top: number;
  back: Rect;
  /** 内容区起始 y（头部下方留白之后） */
  contentTop: number;
}

/** 子页面统一头部：左侧返回胶囊 + 居中标题。调用方需自行登记 'back' 命中区域。 */
export function drawPageHeader(ctx: CanvasRenderingContext2D, app: App, width: number, title: string): HeaderLayout {
  const top = app.insets().top + 10;
  const back: Rect = { x: 20, y: top, w: 68, h: 34 };
  fillRoundRect(ctx, back.x, back.y, back.w, back.h, 17, COLORS.surface);
  strokeRoundRect(ctx, back.x, back.y, back.w, back.h, 17, COLORS.line, 1);
  drawText(ctx, '‹ 返回', back.x + back.w / 2, back.y + 22, {
    size: 13,
    color: COLORS.lightGray,
    weight: 600,
    align: 'center',
  });
  drawText(ctx, title, width / 2, top + 23, {
    size: 16,
    color: COLORS.white,
    weight: 700,
    align: 'center',
  });
  return { top, back, contentTop: top + 34 + 22 };
}

/** 主操作按钮：竞技绿底、黑色粗体文字。 */
export function drawPrimaryButton(ctx: CanvasRenderingContext2D, r: Rect, label: string, fontSize = 18): void {
  fillRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.lg, r.h / 2), COLORS.green);
  drawText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, {
    size: fontSize,
    color: COLORS.greenInk,
    weight: 800,
    align: 'center',
    baseline: 'middle',
  });
}

/** 次级按钮：深色表面 + 细描边。 */
export function drawOutlineButton(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  options: { fontSize?: number; color?: string; fill?: string; border?: string } = {},
): void {
  fillRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.md, r.h / 2), options.fill ?? COLORS.surfaceAlt);
  strokeRoundRect(ctx, r.x, r.y, r.w, r.h, Math.min(RADIUS.md, r.h / 2), options.border ?? COLORS.line, 1);
  drawText(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, {
    size: options.fontSize ?? 14,
    color: options.color ?? COLORS.lightGray,
    weight: 600,
    align: 'center',
    baseline: 'middle',
  });
}

/** 顶部小徽标（绿色系状态标签） */
export function drawBadge(ctx: CanvasRenderingContext2D, centerX: number, y: number, label: string, color: string = COLORS.green): number {
  ctx.font = `700 12px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  const textWidth = ctx.measureText(label).width;
  const w = textWidth + 24;
  const h = 28;
  fillRoundRect(ctx, centerX - w / 2, y, w, h, 14, color);
  drawText(ctx, label, centerX, y + h / 2 + 1, {
    size: 12,
    color: COLORS.greenInk,
    weight: 700,
    align: 'center',
    baseline: 'middle',
  });
  return w;
}

/** 绘制分隔细线 */
export function drawDivider(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, color: string = COLORS.line): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, 1);
}

/** 绘制开关（设置页用）：返回绘制区域，调用方登记命中区域。 */
export function drawSwitch(ctx: CanvasRenderingContext2D, rightX: number, centerY: number, on: boolean): void {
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
