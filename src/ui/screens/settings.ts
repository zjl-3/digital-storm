import { APP_VERSION } from '../../config/constants';
import { COLORS } from '../../config/theme';
import type { Settings } from '../../data/profile';
import type { App, Screen } from '../app';
import { drawOutlineButton, drawPageHeader, drawSwitch } from '../components';
import { drawText, fillRoundRect, strokeRoundRect } from '../draw';
import { HitList } from '../widgets';

interface ToggleDef {
  key: keyof Settings;
  label: string;
  desc: string;
}

const TOGGLES: ToggleDef[] = [
  { key: 'sound', label: '音效', desc: '移动、完成棋盘与胜利提示音' },
  { key: 'vibration', label: '震动反馈', desc: '完成棋盘、胜利与非法操作时轻震' },
  { key: 'animations', label: '滑动动画', desc: '关闭后方块瞬间归位，成绩不受影响' },
];

/** 设置页：音效/震动/动画开关、清除本地成绩与版本信息。 */
export class SettingsScreen implements Screen {
  readonly name = 'settings' as const;
  private readonly hits = new HitList();
  private pressed: string | null = null;
  private confirmClear = false;

  constructor(private readonly app: App) {}

  enter(): void {
    this.pressed = null;
    this.confirmClear = false;
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const app = this.app;
    const hits = this.hits;
    hits.reset();
    const header = drawPageHeader(ctx, app, w, '设置');
    hits.add('back', header.back);
    const pad = 24;
    const cw = w - pad * 2;
    const settings = app.profile.settings;

    // 开关卡片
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

    // 数据卡片
    const dataY = cardY + cardH + 16;
    fillRoundRect(ctx, pad, dataY, cw, 58, 16, COLORS.surface);
    strokeRoundRect(ctx, pad, dataY, cw, 58, 16, COLORS.line, 1);
    const clearRect = hits.add('clear', { x: pad, y: dataY, w: cw, h: 58 });
    drawText(ctx, '清除本地成绩', clearRect.x + 18, dataY + 35, { size: 14, weight: 600, color: COLORS.red });
    drawText(ctx, '最佳纪录 / 最近记录 / 设置', clearRect.x + cw - 18, dataY + 35, {
      size: 11,
      color: COLORS.dimGray,
      align: 'right',
    });

    // 关于
    const infoY = dataY + 58 + 30;
    drawText(ctx, '关于', pad + 4, infoY, { size: 12, weight: 700, color: COLORS.midGray });
    const lines = [
      `版本 v${APP_VERSION}`,
      `运行平台：${app.platform.name === 'douyin' ? '抖音小游戏' : '浏览器预览（Web）'}`,
      '成绩只保存在本机，不会上传；排行榜当前为演示数据。',
    ];
    lines.forEach((line, index) => {
      drawText(ctx, line, pad + 4, infoY + 24 + index * 20, { size: 11.5, color: COLORS.dimGray });
    });

    // 清除确认覆盖层
    if (this.confirmClear) this.renderConfirm(ctx, w, h);
  }

  private renderConfirm(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const hits = this.hits;
    ctx.fillStyle = COLORS.overlay;
    ctx.fillRect(0, 0, w, h);
    const panelW = 304;
    const panelH = 216;
    const px = (w - panelW) / 2;
    const py = (h - panelH) / 2 - 12;
    fillRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.surface);
    strokeRoundRect(ctx, px, py, panelW, panelH, 20, COLORS.line, 1);
    drawText(ctx, '清除本地成绩？', px + panelW / 2, py + 44, { size: 19, weight: 800, color: COLORS.white, align: 'center' });
    drawText(ctx, '最佳纪录、最近记录和设置都会恢复默认，', px + panelW / 2, py + 72, {
      size: 12,
      color: COLORS.midGray,
      align: 'center',
    });
    drawText(ctx, '此操作不可撤销。', px + panelW / 2, py + 92, { size: 12, color: COLORS.midGray, align: 'center' });
    const cancelRect = hits.add('cancelClear', { x: px + 24, y: py + 114, w: panelW - 48, h: 44 });
    drawOutlineButton(ctx, cancelRect, '取消', { fontSize: 14 });
    const confirmRect = hits.add('confirmClear', { x: px + 24, y: py + 164 - 6, w: panelW - 48, h: 44 });
    fillRoundRect(ctx, confirmRect.x, confirmRect.y, confirmRect.w, confirmRect.h, 12, 'rgba(255, 77, 79, 0.16)');
    strokeRoundRect(ctx, confirmRect.x, confirmRect.y, confirmRect.w, confirmRect.h, 12, 'rgba(255, 77, 79, 0.55)', 1);
    drawText(ctx, '确认清除', confirmRect.x + confirmRect.w / 2, confirmRect.y + confirmRect.h / 2 + 1, {
      size: 14,
      weight: 700,
      color: COLORS.red,
      align: 'center',
      baseline: 'middle',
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
    if (this.confirmClear) {
      if (id === 'cancelClear') this.confirmClear = false;
      else if (id === 'confirmClear') {
        this.confirmClear = false;
        app.clearLocalData();
      }
      return;
    }
    if (id === 'back') {
      app.setScreen('home');
    } else if (id === 'clear') {
      this.confirmClear = true;
    } else if (id.startsWith('toggle:')) {
      const key = id.slice(7) as keyof Settings;
      const current = app.profile.settings[key];
      app.applySettings({ [key]: !current });
    }
  }
}
