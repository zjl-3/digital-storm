import { COLORS } from '../../config/theme';
import { dateKeyOf } from '../../data/daily';
import {
  getDemoLeaderboard,
  LEADERBOARD_LABELS,
  LEADERBOARD_PROVIDER_NOT_READY,
  type LeaderboardKind,
} from '../../data/leaderboard';
import { formatTime } from '../../core/timer';
import type { App, Screen } from '../app';
import { drawPageHeader } from '../components';
import { drawText, fillRoundRect, strokeRoundRect, withAlpha } from '../draw';
import { HitList } from '../widgets';

const KINDS: LeaderboardKind[] = ['friends', 'daily', 'global'];

/** 排行榜页：好友榜 / 每日榜 / 总榜。第一阶段全部为明确标注的演示数据。 */
export class LeaderboardScreen implements Screen {
  readonly name = 'leaderboard' as const;
  private readonly hits = new HitList();
  private pressed: string | null = null;
  private kind: LeaderboardKind = 'friends';

  constructor(private readonly app: App) {}

  enter(): void {
    this.pressed = null;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();
    const header = drawPageHeader(ctx, app, w, '排行榜');
    hits.add('back', header.back);
    const pad = 24;
    const cw = w - pad * 2;

    // 演示数据提示条（必须醒目，避免被误认为真实数据）
    const bannerY = header.contentTop;
    const bannerH = 54;
    fillRoundRect(ctx, pad, bannerY, cw, bannerH, 14, withAlpha(COLORS.green, 0.06));
    strokeRoundRect(ctx, pad, bannerY, cw, bannerH, 14, withAlpha(COLORS.green, 0.32), 1);
    drawText(ctx, '演示数据 · 非真实玩家排名', pad + 16, bannerY + 23, {
      size: 12.5,
      weight: 700,
      color: COLORS.green,
    });
    ctx.font = '500 10.5px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
    drawText(ctx, '接入抖音排行榜与服务端后替换为真实数据', pad + 16, bannerY + 41, {
      size: 10.5,
      color: COLORS.midGray,
    });

    // 榜单切换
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
        align: 'center',
      });
    });

    // 榜单列表（演示数据）
    const board = getDemoLeaderboard(this.kind, dateKeyOf(new Date()));
    const listY = tabY + tabH + 16;
    const rowH = 45;
    board.entries.forEach((entry, index) => {
      const y = listY + index * rowH;
      if (y + rowH > h - 26) return;
      const rankText = String(entry.rank).padStart(2, '0');
      drawText(ctx, rankText, pad + 2, y + 28, {
        size: 13,
        weight: 700,
        font: 'mono',
        color: entry.rank <= 3 ? COLORS.green : COLORS.dimGray,
      });
      drawText(ctx, entry.name, pad + 44, y + 28, {
        size: 13.5,
        weight: 500,
        color: COLORS.lightGray,
      });
      drawText(ctx, formatTime(entry.timeMs), pad + cw - 2, y + 28, {
        size: 14,
        weight: 700,
        font: 'mono',
        color: COLORS.white,
        align: 'right',
      });
      ctx.fillStyle = COLORS.line;
      ctx.fillRect(pad, y + rowH - 1, cw, 1);
    });

    // 页脚说明
    drawText(ctx, LEADERBOARD_PROVIDER_NOT_READY, w / 2, h - 14, {
      size: 10,
      color: COLORS.dimGray,
      align: 'center',
    });
  }

  onPointerDown(x: number, y: number): void {
    this.pressed = this.hits.hit(x, y);
  }

  onPointerUp(x: number, y: number): void {
    const id = this.hits.hit(x, y);
    if (!id || id !== this.pressed) {
      this.pressed = null;
      return;
    }
    this.pressed = null;
    this.app.sfx.tap();
    if (id === 'back') {
      this.app.setScreen('home');
    } else if (id.startsWith('tab:')) {
      const kind = id.slice(4) as LeaderboardKind;
      if (KINDS.includes(kind)) this.kind = kind;
    }
  }
}
