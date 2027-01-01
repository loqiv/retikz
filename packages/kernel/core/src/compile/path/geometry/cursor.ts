import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalPathStep } from '../../../resolve';
import type { IRPosition, IRTarget } from '../../../schemas';
import { BuiltinCompileWarningCode } from '../../_shared';
import type { PathTargetContext } from '../target';
import type { PathCommandEmitter } from './commands';
import type { PathTargetStep } from './utils';
import { isPathTargetStep, nodeIdFromResolvableTarget } from './utils';

/** 同一次路径降级共享的只读查询与诊断上下文 */
export type PathLoweringContext = PathTargetContext & {
  /** 当前路径的诊断出口 */
  warn: (code: string, message: string, subPath?: PropertyPath) => void;
};

/** 同一次路径降级的可变命令写入与游标状态 */
export type PathLoweringState = {
  /** 当前路径的命令写入器 */
  commandEmitter: PathCommandEmitter;
  /** 当前步骤游标 */
  cursor: PathCursor;
};

/** 最近一个可用 path step 及其预解析 anchor */
export type PathPreviousTarget = {
  /** 具有普通 `to` 目标的前驱 step */
  step: PathTargetStep;
  /** 前驱目标的几何参考点 */
  anchor: IRPosition;
};

/** 路径步骤循环共享的游标，初始化时按声明顺序预解析普通目标 anchor，推进时仅消费前驱 step */
export class PathCursor {
  /** axis-line 激活后的相对坐标基线；null 表示继续使用预归一化结果 */
  relativeBaseline: IRPosition | null = null;
  /** 当前编译持有的步骤序列，运行时目标求值按需写时复制 */
  private steps: ReadonlyArray<CanonicalPathStep>;
  /** 写时复制后的可变步骤数组 */
  private mutableSteps?: Array<CanonicalPathStep>;
  /** 与步骤同下标的预解析目标 anchor */
  private readonly anchors: Array<IRPosition | null>;
  /** 最近一个具有普通目标的前驱步骤下标 */
  private lastTargetIndex = -1;
  /** 最近 move 的原始目标，供 cycle 闭合 */
  private moveTarget: IRTarget | null = null;
  /** 特殊形状留给后续步骤的笔位覆盖 */
  private penOverride: IRPosition | null = null;

  /** 使用已绑定的目标预解析 anchor，不再访问 namespace 或 provider */
  constructor(steps: ReadonlyArray<CanonicalPathStep>, { targetView, scopeChain, warn }: PathLoweringContext) {
    this.steps = steps;
    this.anchors = steps.map((step, index) => {
      if (!isPathTargetStep(step)) return null;

      const anchor = targetView.pointOfTarget(step.to, scopeChain);
      const targetId = nodeIdFromResolvableTarget(step.to);
      if (!anchor && targetId !== undefined) {
        warn(
          BuiltinCompileWarningCode.UnresolvedNodeReference,
          `Step.to references undefined node id '${targetId}'; the entire path is skipped`,
          ['children', index, 'to'],
        );
      }

      return anchor;
    });
  }

  /** 只消费当前索引的前一个 step，推进 previous 与最近 move */
  advance(index: number): void {
    if (index <= 0) return;

    const previousStep = this.steps[index - 1];
    if (isPathTargetStep(previousStep)) this.lastTargetIndex = index - 1;
    if (previousStep.kind === 'move') this.moveTarget = previousStep.to;
  }

  /** 读取最近一个有效目标 step，不包含当前 step */
  previous(): PathPreviousTarget | null {
    if (this.lastTargetIndex === -1) return null;

    const step = this.steps[this.lastTargetIndex];
    if (!isPathTargetStep(step)) return null;

    const anchor = this.anchors[this.lastTargetIndex];
    return !anchor ? null : { step, anchor };
  }

  /** 读取指定 step 预解析后的目标 anchor */
  anchorAt(index: number): IRPosition | null {
    return this.anchors[index] ?? null;
  }

  /** 用运行时解析结果替换指定 target step 与 anchor */
  setTargetAt(index: number, step: PathTargetStep, anchor: IRPosition): void {
    if (this.mutableSteps === undefined) {
      this.mutableSteps = [...this.steps];
      this.steps = this.mutableSteps;
    }
    this.mutableSteps[index] = step;
    this.anchors[index] = anchor;
  }

  /** 读取最近 move 的原始目标，供 cycle 闭合 */
  lastMoveTarget(): IRTarget | null {
    return this.moveTarget;
  }

  /** 读取但不消费特殊形状留下的笔位覆盖 */
  getPenOverride(): IRPosition | null {
    return this.penOverride;
  }

  /** 读取并清空特殊形状留下的笔位覆盖 */
  takePenOverride(): IRPosition | null {
    const point = this.penOverride;
    this.penOverride = null;
    return point;
  }

  /** 覆盖特殊形状留给后续 step 的笔位 */
  setPenOverride(point: IRPosition | null): void {
    this.penOverride = point;
  }

  /** 清空笔位覆盖 */
  clearPenOverride(): void {
    this.penOverride = null;
  }
}
