import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';
import { isFinitePoint } from '@retikz/math';

import type { Transform } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { PathResolution, CanonicalPathStep } from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import { BuiltinCompileWarningCode } from '../../_shared';
import type { CompileWarning } from '../../_shared';
import type { PathTargetView } from '../target';
import { PathCommandEmitter } from './commands';
import type { PathLoweringContext, PathLoweringState } from './cursor';
import { PathCursor } from './cursor';
import type { LoweredPathGeometry } from './path';
import { applyRoundedCorners } from './rounded-corners';
import type { PathCornerSpan } from './rounded-corners';
import { isPathSegmentStep, lowerSegmentStep } from './segments';
import { isPathShapeStep, lowerShapeStep } from './shapes';
import { evaluatePathStep } from './step';

/** 将路径步骤转换为共享的几何命令与采样数据 */
export const lowerPathGeometry = (
  resolution: PathResolution,
  targetView: PathTargetView,
  { scopeChain, onWarn }: Readonly<{ scopeChain: ReadonlyArray<Transform>; onWarn: (warning: CompileWarning) => void }>,
): LoweredPathGeometry | null => {
  const { canonicalPath: path, irPath } = resolution;
  const canonicalSteps = path.children;

  const warn = (code: string, message: string, subPath: PropertyPath = []): void => {
    onWarn({ code, message, path: [...irPath, ...subPath] });
  };

  // relative/relativeAccumulate target 已由 compile 目标绑定阶段绑定为当前 scope 的局部坐标
  const steps = [...canonicalSteps];

  // 自包含 shape step（rectangle 自带 from/to 两对角、不依赖游标）单独成 path 合法；其余 step 至少需要起点和一段绘制
  const soloSelfContained = steps.length === 1 && steps[0].kind === 'rectangle';
  if (steps.length < 2 && !soloSelfContained) {
    if (path.marks?.length)
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        `Cannot locate marks on an empty path at ${formatPropertyPath(irPath)}.marks`,
      );
    warn(
      BuiltinCompileWarningCode.PathTooShort,
      `Path requires at least 2 steps (got ${steps.length}); the entire path is skipped`,
      ['children'],
    );
    return null;
  }

  const loweringContext: PathLoweringContext = { targetView, scopeChain, warn };
  const cursor = new PathCursor(steps, loweringContext);

  const commandEmitter = new PathCommandEmitter(value => value);
  const { commands, provenance, stepIndexes, boundsPoints, endpointSource } = commandEmitter;
  const loweringState: PathLoweringState = { commandEmitter, cursor };

  for (let i = 0; i < steps.length; i++) {
    cursor.advance(i);

    let step = steps[i];
    const originalStep = canonicalSteps[i];
    commandEmitter.beginStep(i, step.kind);

    step = evaluatePathStep(step, originalStep, i, loweringContext, cursor);

    // move 自身不绘制；其 to 仅供下个绘制段的 findPrev 引用
    // 显式 move 开启新游标，必须切断 penOverride 并保留子路径边界
    if (step.kind === 'move') {
      cursor.clearPenOverride();
      commandEmitter.requestNewSubPath();
      continue;
    }

    if (isPathShapeStep(step)) {
      const lowered = lowerShapeStep(step, i, loweringContext, loweringState);
      if (!lowered) return null;
      const pen = cursor.getPenOverride();
      if (pen !== null) cursor.relativeBaseline = pen;
      continue;
    }

    const previous = cursor.previous();
    const currentPen = cursor.getPenOverride();
    if (!previous && currentPen === null) {
      warn(
        BuiltinCompileWarningCode.PathTooShort,
        `Step '${step.kind}' requires a previous position; the entire path is skipped`,
        ['children', i],
      );
      return null;
    }

    if (step.kind === 'axis-line' && originalStep.kind === 'axis-line') {
      const targetReference = targetView.pointOfTarget(originalStep.to, scopeChain);
      if (!targetReference) return null;

      const currentReference = currentPen ?? previous!.anchor;
      const projected: IRPosition =
        step.axis === 'horizontal'
          ? [targetReference[0], currentReference[1]]
          : [currentReference[0], targetReference[1]];
      if (!isFinitePoint(projected)) {
        throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'Axis-line produced a non-finite projected endpoint.');
      }

      const projectedStep: Extract<CanonicalPathStep, { kind: 'axis-line' }> = { ...step, to: projected };
      cursor.setTargetAt(i, projectedStep, projected);
      step = projectedStep;
      cursor.relativeBaseline = projected;
    }

    const currentAnchor = cursor.anchorAt(i);
    if (!currentAnchor) return null;

    // arc/circlePath/ellipsePath 后 penOverride 决定下段起点（弧终点或圆心）
    // 普通段继续对 previous.step.to 做 boundary clip；用完即清空
    const usedOverride = cursor.takePenOverride();

    if (!isPathSegmentStep(step)) {
      const unhandledStep: never = step;
      return unhandledStep;
    }

    const lowered = lowerSegmentStep(
      step,
      { previous, currentAnchor, penOverride: usedOverride },
      loweringContext,
      commandEmitter,
    );
    if (!lowered) return null;
  }

  // 折线几何圆角：对 line step ↔ line step 的内接缝插入圆弧
  // 在 shrink / split / marks 之前作用于未变换的 commands；缺省或 0 时逐字不变
  let hasRoundedCommands = false;
  let activeCommands = commands;
  let activeStepIndexes = stepIndexes;
  let spans: Array<Array<PathCornerSpan>> = [];
  if (path.cornerRadius !== undefined && path.cornerRadius > 0) {
    const before = commands.length;
    const next = applyRoundedCorners({
      commands,
      provenance,
      sourceStepIndexes: stepIndexes,
      radius: path.cornerRadius,
      round: value => value,
    });

    // 仅在确实改写 commands 时切换输出数组，无圆角或未改写时直接共享原数组引用
    if (next.commands.length !== before || next.commands.some((command, index) => command !== commands[index])) {
      spans = next.spans;
      activeCommands = next.commands;
      activeStepIndexes = next.sourceStepIndexes;
      hasRoundedCommands = true;
    }
  }

  return {
    commands: activeCommands,
    originalCommands: commands,
    originalStepIndexes: stepIndexes,
    spans,
    stepIndexes: activeStepIndexes,
    boundsPoints,
    endpointSource,
    hasRoundedCommands,
  };
};
