export const APP_NAME = '数字风暴';
export const APP_NAME_EN = 'DIGITAL STORM';
export const APP_VERSION = '1.0.0';

/** 逻辑设计宽度：所有页面布局按 390 宽的坐标系绘制，运行时等比缩放适配各种屏幕。 */
export const DESIGN_WIDTH = 390;

/** 方块滑动动画时长（毫秒）；输入在动画期间不阻塞、不丢失。 */
export const SLIDE_ANIM_MS = 70;

/** 完成一盘后到进入结算页的停留时长（毫秒）。 */
export const WIN_DELAY_MS = 420;

/** 极速模式可选的限时档位（毫秒）。 */
export const RUSH_OPTIONS = [30_000, 60_000] as const;

/** 最近游戏记录保留条数。 */
export const RECENT_LIMIT = 20;

/** 本地数据结构版本。 */
export const PROFILE_VERSION = 1;

/** 每日挑战固定参数：统一 4×4、固定打乱深度，保证同一天所有玩家面对同一棋盘。 */
export const DAILY_SIZE = 4 as const;
export const DAILY_DEPTH = 80;

/** 极速模式的打乱深度（固定 4×4，节奏更快）。 */
export const RUSH_SIZE = 4 as const;
export const RUSH_DEPTH = 60;

/** 判定为滑动手势的最小位移（设计坐标像素）。 */
export const SWIPE_THRESHOLD = 18;
