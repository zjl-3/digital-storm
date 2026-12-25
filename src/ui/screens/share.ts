import { dateKeyOf } from '../../data/daily';
import { COLORS } from '../../config/theme';
import type { App, Screen } from '../app';
import { drawOutlineButton, drawPageHeader } from '../components';
import { drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { buildShareCardData, drawShareCard, SHARE_CARD_BASE_H, SHARE_CARD_BASE_W } from '../shareCard';
import { HitList } from '../widgets';

/** 分享卡片页：预览成绩卡，支持保存图片、复制文案与调用平台分享。 */
export class ShareScreen implements Screen {
  readonly name = 'share' as const;
  private readonly hits = new HitList();
  private pressed: string | null = null;
  private busy = false;

  constructor(private readonly app: App) {}

  enter(): void {
    this.pressed = null;
    this.busy = false;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();
    const header = drawPageHeader(ctx, app, w, '成绩分享卡');
    hits.add('back', header.back);
    const insets = app.insets();
    const rv = app.lastResult;

    if (!rv) {
      drawText(ctx, '暂无可分享的成绩', w / 2, h / 2, { size: 15, color: COLORS.midGray, align: 'center' });
      return;
    }

    const data = buildShareCardData(rv);
    const cardW = SHARE_CARD_BASE_W;
    const cardH = SHARE_CARD_BASE_H;
    const cardX = (w - cardW) / 2;
    const cardY = header.contentTop + 8;
    drawShareCard(ctx, cardX, cardY, 1, data);

    // 按钮区
    const pad = 24;
    const cw = w - pad * 2;
    const rowY = cardY + cardH + 18;
    const halfW = (cw - 10) / 2;
    const saveRect = hits.add('save', { x: pad, y: rowY, w: halfW, h: 46 });
    drawOutlineButton(ctx, saveRect, '保存图片', { fontSize: 14 });
    const shareRect = hits.add('share', { x: pad + halfW + 10, y: rowY, w: halfW, h: 46 });
    fillRoundRect(ctx, shareRect.x, shareRect.y, shareRect.w, shareRect.h, 12, COLORS.green);
    drawText(ctx, '分享给好友', shareRect.x + shareRect.w / 2, shareRect.y + shareRect.h / 2 + 1, {
      size: 14,
      weight: 700,
      color: COLORS.greenInk,
      align: 'center',
      baseline: 'middle',
    });

    const copyRect = hits.add('copy', { x: pad, y: rowY + 58, w: cw, h: 42 });
    fillRoundRect(ctx, copyRect.x, copyRect.y, copyRect.w, copyRect.h, 12, COLORS.surface);
    strokeRoundRect(ctx, copyRect.x, copyRect.y, copyRect.w, copyRect.h, 12, COLORS.line, 1);
    drawText(ctx, '复制成绩文案', copyRect.x + copyRect.w / 2, copyRect.y + 26, {
      size: 13,
      color: COLORS.lightGray,
      align: 'center',
    });

    const tipY = Math.min(h - insets.bottom - 16, rowY + 122);
    drawText(ctx, '分享卡仅包含本机成绩信息，不包含账号或隐私数据', w / 2, tipY, {
      size: 10.5,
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
    const app = this.app;
    app.sfx.tap();
    if (id === 'back') {
      app.setScreen(app.lastResult ? 'result' : 'home');
    } else if (id === 'save') {
      void this.saveCard();
    } else if (id === 'copy') {
      void this.copyText();
    } else if (id === 'share') {
      void this.share();
    }
  }

  private async saveCard(): Promise<void> {
    if (this.busy) return;
    const app = this.app;
    const rv = app.lastResult;
    if (!rv) return;
    this.busy = true;
    try {
      const scale = 2.5;
      const canvas = app.platform.createOffscreenCanvas(SHARE_CARD_BASE_W * scale, SHARE_CARD_BASE_H * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        app.toast('当前环境不支持导出图片');
        return;
      }
      drawShareCard(ctx, 0, 0, scale, buildShareCardData(rv));
      const maybe = canvas as unknown as { toDataURL?: (type?: string) => string };
      if (typeof maybe.toDataURL !== 'function') {
        app.toast('当前环境暂不支持保存图片，可复制文案分享');
        return;
      }
      const dataUrl = maybe.toDataURL('image/png');
      const date = dateKeyOf(new Date(rv.result.playedAt));
      const ok = await app.platform.saveImage(dataUrl, `digital-storm-${date}.png`);
      app.toast(ok ? '成绩卡已保存' : '当前环境暂不支持保存图片，可复制文案分享');
    } catch {
      app.toast('保存失败，请稍后重试');
    } finally {
      this.busy = false;
    }
  }

  private async copyText(): Promise<void> {
    const app = this.app;
    const ok = await app.platform.copyText(app.shareText());
    app.toast(ok ? '成绩文案已复制' : '当前环境不支持复制');
  }

  private async share(): Promise<void> {
    if (this.busy) return;
    const app = this.app;
    this.busy = true;
    try {
      const outcome = await app.platform.share(app.buildSharePayload());
      if (outcome === 'shared') app.toast('已调起分享');
      else if (outcome === 'copied') app.toast('分享文案已复制');
      else if (outcome === 'cancelled') app.toast('已取消分享');
      else if (outcome === 'unsupported') app.toast('当前环境不支持直接分享，可复制文案');
      else app.toast('分享未完成，请稍后重试');
    } catch {
      app.toast('分享未完成，请稍后重试');
    } finally {
      this.busy = false;
    }
  }
}
