/**
 * 视觉设计规范（极简黑白竞技风）。
 * 主色只有黑白灰，竞技绿仅用于重点状态与成绩强调，红色仅用于必要的错误反馈。
 */
export const COLORS = {
  black: '#101010',
  surface: '#171717',
  surfaceAlt: '#1F1F1F',
  surfaceRaised: '#272727',
  line: '#2E2E2E',
  lineStrong: '#3D3D3D',
  white: '#FFFFFF',
  lightGray: '#E8E8E8',
  midGray: '#A0A0A0',
  dimGray: '#6E6E6E',
  green: '#B7FF45',
  greenInk: '#101010',
  greenDim: '#5C7A2C',
  red: '#FF4D4F',
  tile: '#F7F7F7',
  tileEdge: '#D9D9D9',
  tileInk: '#101010',
  tilePlaced: '#B7FF45',
  blank: '#141414',
  overlay: 'rgba(8, 8, 8, 0.78)',
} as const;

export const FONTS = {
  /** 中文与通用界面文字：清晰的无衬线字体 */
  sans: '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif',
  /** 计时、步数等数字：等宽数字字体，避免跳动 */
  mono: '"JetBrains Mono", "DIN Alternate", "SF Mono", "Roboto Mono", Consolas, "Liberation Mono", monospace',
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 18,
  pill: 999,
} as const;

/** 首页底部分隔线与卡片统一使用的描边宽度 */
export const BORDER = 1;
