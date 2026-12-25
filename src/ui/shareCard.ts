import { COLORS } from '../config/theme';
import { dateKeyOf } from '../data/daily';
import { formatTime } from '../core/timer';
import type { ResultView } from './app';
import { drawText, fillRoundRect, strokeRoundRect } from './draw';

export const SHARE_CARD_BASE_W = 288;
export const SHARE_CARD_BASE_H = 384;

export interface ShareCardData {
  title: string;
  modeLabel: string;
  metricLabel: string;
  metricValue: string;
  metricUnit: string;
  stats: Array<{ label: string; value: string }>;
}

/** 由结算数据推导分享卡片内容（游戏名称、难度、用时、步数、日期等）。 */
export function buildShareCardData(rv: ResultView): ShareCardData {
  const r = rv.result;
  const date = dateKeyOf(new Date(r.playedAt));
  if (r.mode === 'rush') {
    return {
      title: '挑战结束',
      modeLabel: rv.modeLabel,
      metricLabel: '完成棋盘',
      metricValue: String(r.completedBoards),
      metricUnit: ' 盘',
      stats: [
        { label: '总移动步数', value: `${r.moves} 步` },
        { label: '挑战时长', value: formatTime(r.timeMs) },
        { label: '挑战日期', value: date },
      ],
    };
  }
  return {
    title: '挑战完成',
    modeLabel: rv.modeLabel,
    metricLabel: '完成时间',
    metricValue: formatTime(r.timeMs),
    metricUnit: '',
    stats: [
      { label: '移动步数', value: `${r.moves} 步` },
      { label: '棋盘难度', value: `${r.size}×${r.size}` },
      { label: '挑战日期', value: date },
    ],
  };
}

/**
 * 在画布上绘制分享成绩卡（以 288×384 为基准坐标，通过 scale 等比缩放）。
 * 页面预览用 scale=1，导出图片用 scale=2.5（720×960）。
 */
export function drawShareCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  data: ShareCardData,
): void {
  const W = SHARE_CARD_BASE_W;
  const H = SHARE_CARD_BASE_H;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  fillRoundRect(ctx, 0, 0, W, H, 20, '#0E0E0E');
  strokeRoundRect(ctx, 0.5, 0.5, W - 1, H - 1, 20, COLORS.line, 1);

  // 品牌区
  drawText(ctx, '数字风暴', 22, 46, { size: 26, weight: 800, color: COLORS.white });
  drawText(ctx, 'DIGITAL STORM', 22, 64, { size: 9, weight: 600, color: COLORS.midGray });
  fillRoundRect(ctx, W - 34, 34, 12, 12, 3, COLORS.green);
  fillRoundRect(ctx, 22, 80, 34, 3, 1.5, COLORS.green);

  // 模式与核心成绩
  drawText(ctx, data.modeLabel, 22, 110, { size: 12.5, weight: 600, color: COLORS.lightGray });
  drawText(ctx, data.metricLabel, 22, 142, { size: 10.5, weight: 500, color: COLORS.midGray });

  const bigSize = data.metricValue.length > 5 ? 42 : 58;
  const valueWidth = drawText(ctx, data.metricValue, 22, 200, {
    size: bigSize,
    weight: 800,
    font: 'mono',
    color: COLORS.green,
  });
  if (data.metricUnit) {
    drawText(ctx, data.metricUnit, 22 + valueWidth + 6, 198, { size: 15, weight: 700, color: COLORS.lightGray });
  }

  // 分隔线
  ctx.fillStyle = COLORS.line;
  ctx.fillRect(22, 222, W - 44, 1);

  // 明细
  let rowY = 252;
  for (const row of data.stats) {
    drawText(ctx, row.label, 22, rowY, { size: 11, weight: 500, color: COLORS.midGray });
    drawText(ctx, row.value, W - 22, rowY, {
      size: 12.5,
      weight: 600,
      font: 'mono',
      color: COLORS.white,
      align: 'right',
    });
    rowY += 27;
  }

  // 底部
  drawText(ctx, '来挑战我的纪录', 22, 360, { size: 11, weight: 700, color: COLORS.green });
  drawText(ctx, 'DIGITAL STORM', W - 22, 360, {
    size: 8.5,
    weight: 600,
    color: COLORS.dimGray,
    align: 'right',
  });

  ctx.restore();
}
