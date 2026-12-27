import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';

import type { Transform } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { CanonicalPathStep, PathResolution } from '../../../resolve';
import type { IRPosition, IRTarget } from '../../../schemas';
import type { BoundPathResolution, PathCompileContext, PathTargetResolver, TargetResolution } from '../types';

/** 通过调用方提供的解析器读取目标的局部坐标，无法解析时返回 null */
const pointOfTarget = (
  target: IRTarget,
  resolver: PathTargetResolver | undefined,
  scopeChain: ReadonlyArray<Transform>,
): IRPosition | null => resolver?.pointOfTarget(target, scopeChain) ?? null;

/** 优先获取目标的完整绑定；未提供绑定时读取坐标，参考点缺省时沿用局部点 */
const bindTarget = (
  target: IRTarget,
  resolver: PathTargetResolver | undefined,
  scopeChain: ReadonlyArray<Transform>,
): TargetResolution => {
  const bound = resolver?.bindTarget?.(target, scopeChain);
  if (bound !== null && bound !== undefined) return bound;

  const point = pointOfTarget(target, resolver, scopeChain);
  const referencePoint = resolver?.referencePointOfTarget?.(target, scopeChain) ?? point;

  return { target, point, referencePoint };
};

/** 叠加相对目标偏移并拦截非有限结果 */
const addFiniteRelativeOffset = (base: IRPosition, delta: IRPosition): IRPosition => {
  const x = base[0] + delta[0];
  const y = base[1] + delta[1];
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'Relative path target evaluated to a non-finite position.');
  }
  return [x, y];
};

/** 解析路径步骤中可确定的目标坐标并按字段路径登记；普通相对目标不更新基点、累积相对目标更新基点，经过轴向线或平滑步骤后保留给游标处理 */
const bindPathStepTargets = (
  steps: ReadonlyArray<CanonicalPathStep>,
  context: Partial<Pick<PathCompileContext, 'scopeChain' | 'targetResolver'>>,
  targets: Map<string, TargetResolution>,
  prefix: PropertyPath,
): Array<CanonicalPathStep> => {
  // ⚡只编码一次可变前缀，固定字段和数组索引直接追加为相同的 JSON 路径键
  const childrenKey = encodePropertyPath([...prefix, 'children']).slice(0, -1);
  const resolver = context.targetResolver;
  const scopeChain = context.scopeChain ?? [];
  let previous: IRPosition | null = null;
  let deferRelative = false;
  const out: Array<CanonicalPathStep> = [];

  const bindStepTarget = (target: IRTarget, key: string): { value: IRTarget; binding: TargetResolution } => {
    let value = target;
    if (!deferRelative && !Array.isArray(target)) {
      if ('relative' in target) {
        value = addFiniteRelativeOffset(previous ?? [0, 0], target.relative);
      } else if ('relativeAccumulate' in target) {
        value = addFiniteRelativeOffset(previous ?? [0, 0], target.relativeAccumulate);
      }
    }

    const binding = bindTarget(value, resolver, scopeChain);
    targets.set(key, binding);

    return { value, binding };
  };

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (step.kind === 'cycle' || step.kind === 'circlePath' || step.kind === 'ellipsePath') {
      deferRelative = true;
      out.push(step);
      continue;
    }

    if (step.kind === 'axis-line') {
      const { value } = bindStepTarget(step.to, `${childrenKey},${index},"to"]`);
      deferRelative = true;
      out.push({ ...step, to: value as typeof step.to });
      continue;
    }

    if (step.kind === 'arc') {
      const center =
        step.center === undefined ? undefined : bindStepTarget(step.center, `${childrenKey},${index},"center"]`).value;
      deferRelative = true;
      out.push(center === undefined ? step : { ...step, center });
      continue;
    }

    if (step.kind === 'smooth') {
      let smoothPrevious: IRPosition | null = previous;
      const pointsKey = `${childrenKey},${index},"points",`;
      const points = step.points.map((target, pointIndex) => {
        const key = `${pointsKey}${pointIndex}]`;
        let value: IRTarget = target;
        if (!deferRelative && !Array.isArray(target)) {
          if ('relative' in target) {
            value = addFiniteRelativeOffset(smoothPrevious ?? [0, 0], target.relative);
          } else if ('relativeAccumulate' in target) {
            value = addFiniteRelativeOffset(smoothPrevious ?? [0, 0], target.relativeAccumulate);
          }
        }

        const binding = bindTarget(value, resolver, scopeChain);
        targets.set(key, binding);
        const point = binding.point;
        if (point && (Array.isArray(target) || !('relative' in target))) smoothPrevious = point;

        return value;
      });
      previous = smoothPrevious;
      deferRelative = true;
      out.push({ ...step, points });
      continue;
    }

    if (step.kind === 'rectangle') {
      const from = bindStepTarget(step.from, `${childrenKey},${index},"from"]`).value;
      const to = bindStepTarget(step.to, `${childrenKey},${index},"to"]`).value;
      deferRelative = true;
      out.push({ ...step, from, to });
      continue;
    }

    const { value, binding } = bindStepTarget(step.to, `${childrenKey},${index},"to"]`);
    out.push({ ...step, to: value });
    if (Array.isArray(step.to) || !('relative' in step.to)) {
      if (binding.point) previous = binding.point;
    }
  }

  return out;
};

/** 将缓存中已归一化的目标应用到当前步骤，保留当前标签及其余属性 */
const restorePathStepTargets = (
  steps: Array<CanonicalPathStep>,
  targetMap: ReadonlyMap<string, TargetResolution>,
  prefix: PropertyPath,
): Array<CanonicalPathStep> => {
  if (!targetMap.size) return steps;
  const childrenKey = encodePropertyPath([...prefix, 'children']).slice(0, -1);
  return steps.map((step, index) => {
    const targetAt = (field: string, target: IRTarget, pointIndex?: number): IRTarget => {
      const key = `${childrenKey},${index},"${field}"${pointIndex === undefined ? '' : ',' + pointIndex}]`;
      return targetMap.get(key)?.target ?? target;
    };
    switch (step.kind) {
      case 'cycle':
      case 'circlePath':
      case 'ellipsePath':
        return step;
      case 'arc':
        return step.center === undefined ? step : { ...step, center: targetAt('center', step.center) };
      case 'smooth':
        return { ...step, points: step.points.map((target, pointIndex) => targetAt('points', target, pointIndex)) };
      case 'rectangle':
        return { ...step, from: targetAt('from', step.from), to: targetAt('to', step.to) };
      case 'axis-line':
        return { ...step, to: targetAt('to', step.to) as typeof step.to };
      default: {
        const to = targetAt('to', step.to);
        return to === step.to ? step : { ...step, to };
      }
    }
  });
};

/** 在布局引用就绪后绑定路径目标，不重复解析样式和默认值 */
export const bindPathTargets = (
  resolution: PathResolution,
  context: Partial<Pick<PathCompileContext, 'scopeChain' | 'targetResolver'>>,
  prepared?: ReadonlyMap<string, TargetResolution>,
): BoundPathResolution => {
  if (prepared !== undefined)
    return {
      ...resolution,
      canonicalPath:
        resolution.canonicalPath.children === undefined
          ? resolution.canonicalPath
          : {
              ...resolution.canonicalPath,
              children: restorePathStepTargets(resolution.canonicalPath.children, prepared, resolution.irPath),
            },
      targetMap: prepared,
    };
  const targetMap = new Map<string, TargetResolution>();
  const children =
    resolution.canonicalPath.children === undefined
      ? undefined
      : bindPathStepTargets(resolution.canonicalPath.children, context, targetMap, resolution.irPath);
  return {
    ...resolution,
    canonicalPath: children === undefined ? resolution.canonicalPath : { ...resolution.canonicalPath, children },
    targetMap,
  };
};
