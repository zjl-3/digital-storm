/** 项目内共享的基础类型。棋盘统一用一维数组按行优先存储，0 表示空白格。 */

export type BoardSize = 3 | 4 | 5;

/** 一维棋盘：长度为 size * size，元素为 0..size*size-1 的排列，0 为空白格。 */
export type Board = number[];

export type GameMode = 'classic' | 'rush' | 'daily';

/** 一次合法移动的完整描述，供动画与测试使用。 */
export interface MoveInfo {
  /** 被移动方块的数字 */
  tile: number;
  /** 方块移动前所在格（即玩家点击/滑动的格） */
  from: number;
  /** 方块移动后所在格（即移动前空白格的位置） */
  to: number;
  /** 移动发生时的时钟读数（毫秒） */
  atMs: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';
