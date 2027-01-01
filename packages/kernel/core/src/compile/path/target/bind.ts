import type { PropertyPath } from '@retikz/foundation';
import { encodePropertyPath } from '@retikz/foundation';

import type { Transform } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { CanonicalPathStep, PathResolution } from '../../../resolve';
import type { IRPosition, IRTarget } from '../../../schemas';
import type { BoundPathResolution, PathTargetResolver, TargetResolution } from './types';

type PathTargetBindingContext = Readonly<{
  scopeChain?: ReadonlyArray<Transform>;
  targetResolver?: PathTargetResolver;
}>;

/** 优先获取目标的完整绑定；未提供绑定时读取坐标 */
const bindTarget = (
  target: IRTarget,
  resolver: PathTargetResolver | undefined,
  scopeChain: ReadonlyArray<Transform>,
): TargetResolution =>
  resolver?.bindTarget?.(target, scopeChain) ?? {
    target,
    point: resolver?.pointOfTarget(target, scopeChain) ?? null,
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

/** 展开非延迟阶段的相对目标，否则原样保留 */
const resolveRelativeStepTarget = (target: IRTarget, base: IRPosition | null, deferRelative: boolean): IRTarget => {
  if (deferRelative || Array.isArray(target)) return target;
  if ('relative' in target) return addFiniteRelativeOffset(base ?? [0, 0], target.relative);
  if ('relativeAccumulate' in target) return addFiniteRelativeOffset(base ?? [0, 0], target.relativeAccumulate);
  return target;
};

/** 解析路径步骤中可确定的目标坐标并按字段路径登记；普通相对目标不更新基点、累积相对目标更新基点，经过轴向线或平滑步骤后保留给游标处理 */
const bindPathStepTargets = (
  steps: Array<CanonicalPathStep>,
  context: PathTargetBindingContext,
  targets: Map<string, TargetResolution>,
  prefix: PropertyPath,
): Array<CanonicalPathStep> => {
  // ⚡只编码一次可变前缀，固定字段和数组索引直接追加为相同的 JSON 路径键
  const childrenKey = encodePropertyPath([...prefix, 'children']).slice(0, -1);
  const resolver = context.targetResolver;
  const scopeChain = context.scopeChain ?? [];
  let previous: IRPosition | null = null;
  let deferRelative = false;
  let out: Array<CanonicalPathStep> | undefined;

  const pushStep = (index: number, original: CanonicalPathStep, next: CanonicalPathStep): void => {
    if (next !== original && out === undefined) out = steps.slice(0, index);
    out?.push(next);
  };

  const bindStepTarget = (
    target: IRTarget,
    key: string,
    base: IRPosition | null = previous,
  ): { value: IRTarget; binding: TargetResolution } => {
    const value = resolveRelativeStepTarget(target, base, deferRelative);
    const binding = bindTarget(value, resolver, scopeChain);
    targets.set(key, binding);

    return { value, binding };
  };

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (step.kind === 'cycle' || step.kind === 'circlePath' || step.kind === 'ellipsePath') {
      deferRelative = true;
      pushStep(index, step, step);
      continue;
    }

    if (step.kind === 'axis-line') {
      targets.set(`${childrenKey},${index},"to"]`, bindTarget(step.to, resolver, scopeChain));
      deferRelative = true;
      pushStep(index, step, step);
      continue;
    }

    if (step.kind === 'arc') {
      const center =
        step.center === undefined ? undefined : bindStepTarget(step.center, `${childrenKey},${index},"center"]`).value;
      deferRelative = true;
      pushStep(index, step, center === step.center ? step : { ...step, center });
      continue;
    }

    if (step.kind === 'smooth') {
      let smoothPrevious: IRPosition | null = previous;
      const pointsKey = `${childrenKey},${index},"points",`;
      let points: Array<IRTarget> | undefined;
      for (let pointIndex = 0; pointIndex < step.points.length; pointIndex += 1) {
        const target = step.points[pointIndex];
        const { value, binding } = bindStepTarget(target, `${pointsKey}${pointIndex}]`, smoothPrevious);
        if (value !== target && points === undefined) points = step.points.slice(0, pointIndex);
        points?.push(value);
        if (binding.point && (Array.isArray(target) || !('relative' in target))) smoothPrevious = binding.point;
      }
      previous = smoothPrevious;
      deferRelative = true;
      pushStep(index, step, points === undefined ? step : { ...step, points });
      continue;
    }

    if (step.kind === 'rectangle') {
      const from = bindStepTarget(step.from, `${childrenKey},${index},"from"]`).value;
      const to = bindStepTarget(step.to, `${childrenKey},${index},"to"]`).value;
      deferRelative = true;
      pushStep(index, step, from === step.from && to === step.to ? step : { ...step, from, to });
      continue;
    }

    const { value, binding } = bindStepTarget(step.to, `${childrenKey},${index},"to"]`);
    pushStep(index, step, value === step.to ? step : { ...step, to: value });
    if (Array.isArray(step.to) || !('relative' in step.to)) {
      if (binding.point) previous = binding.point;
    }
  }

  return out ?? steps;
};

/** 将缓存中已归一化的目标应用到当前步骤，保留当前标签及其余属性 */
const restorePathStepTargets = (
  steps: Array<CanonicalPathStep>,
  targetMap: ReadonlyMap<string, TargetResolution>,
  prefix: PropertyPath,
): Array<CanonicalPathStep> => {
  if (!targetMap.size) return steps;
  const childrenKey = encodePropertyPath([...prefix, 'children']).slice(0, -1);
  let out: Array<CanonicalPathStep> | undefined;

  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const targetAt = (field: string, target: IRTarget, pointIndex?: number): IRTarget => {
      const key = `${childrenKey},${index},"${field}"${pointIndex === undefined ? '' : ',' + pointIndex}]`;
      return targetMap.get(key)?.target ?? target;
    };
    let next: CanonicalPathStep = step;
    switch (step.kind) {
      case 'cycle':
      case 'circlePath':
      case 'ellipsePath':
        break;
      case 'arc':
        if (step.center !== undefined) {
          const center = targetAt('center', step.center);
          if (center !== step.center) next = { ...step, center };
        }
        break;
      case 'smooth': {
        let points: Array<IRTarget> | undefined;
        for (let pointIndex = 0; pointIndex < step.points.length; pointIndex += 1) {
          const target = step.points[pointIndex];
          const resolved = targetAt('points', target, pointIndex);
          if (resolved !== target && points === undefined) points = step.points.slice(0, pointIndex);
          points?.push(resolved);
        }
        if (points !== undefined) next = { ...step, points };
        break;
      }
      case 'rectangle': {
        const from = targetAt('from', step.from);
        const to = targetAt('to', step.to);
        if (from !== step.from || to !== step.to) next = { ...step, from, to };
        break;
      }
      case 'axis-line': {
        const to = targetAt('to', step.to);
        if (to !== step.to && (Array.isArray(to) || 'id' in to)) next = { ...step, to };
        break;
      }
      default: {
        const to = targetAt('to', step.to);
        if (to !== step.to) next = { ...step, to };
        break;
      }
    }
    if (next !== step && out === undefined) out = steps.slice(0, index);
    out?.push(next);
  }
  return out ?? steps;
};

/** 在布局引用就绪后绑定路径目标，不重复解析样式和默认值 */
export const bindPathTargets = (
  resolution: PathResolution,
  context: PathTargetBindingContext,
  prepared?: ReadonlyMap<string, TargetResolution>,
): BoundPathResolution => {
  const { canonicalPath, irPath } = resolution;
  if (prepared !== undefined) {
    const children = restorePathStepTargets(canonicalPath.children, prepared, irPath);
    return {
      ...resolution,
      canonicalPath: children === canonicalPath.children ? canonicalPath : { ...canonicalPath, children },
      targetMap: prepared,
    };
  }
  const targetMap = new Map<string, TargetResolution>();
  const children = bindPathStepTargets(canonicalPath.children, context, targetMap, irPath);
  return {
    ...resolution,
    canonicalPath: children === canonicalPath.children ? canonicalPath : { ...canonicalPath, children },
    targetMap,
  };
};
