import type { BoardSize } from '../core/types';

export interface DifficultySpec {
  size: BoardSize;
  label: string;
  name: string;
  /** 合法滑动打乱步数 */
  depth: number;
  description: string;
}

/** 经典模式三档难度：打乱深度随棋盘增大而提高。 */
export const DIFFICULTIES: Record<BoardSize, DifficultySpec> = {
  3: { size: 3, label: '3×3', name: '入门', depth: 40, description: '轻松热身' },
  4: { size: 4, label: '4×4', name: '标准', depth: 100, description: '经典体验' },
  5: { size: 5, label: '5×5', name: '大师', depth: 180, description: '极限挑战' },
};

export const DIFFICULTY_LIST: DifficultySpec[] = [DIFFICULTIES[3], DIFFICULTIES[4], DIFFICULTIES[5]];

export const DEFAULT_SIZE: BoardSize = 4;

export function difficultyOf(size: BoardSize): DifficultySpec {
  return DIFFICULTIES[size];
}
