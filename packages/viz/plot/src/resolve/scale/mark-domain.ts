import type { DataRecord } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type { CoordinateFrame, MarkChannels, PositionScale } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition, DomainPaddingTarget } from '../../providers';
import type { IRPlotMark, IRPlotMarkDomainPadding, IRPlotScaleOperation, PlotMark } from '../../schemas';
import { PlotDomainPaddingKind } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { MarkDataView } from '../mark';
import { resolveMarkInstances, resolveMarkOperation } from '../mark';
import type { MarkPositionResolution } from '../position-adjustment';
import { orientNumericRange, registerPositionScaleRebuilder } from './mapping';
import type { MarkPaddingResolution, MarkPaddingSample } from './mark-padding';
import { solveMarkPadding } from './mark-padding';
import type { DomainPaddingScale } from './types';

const DEFAULT_CLEARANCE = 0;

/** 保留原始值供最终 provider 映射验证的内部约束 */
type MarkDomainSample = MarkPaddingSample & { value: unknown; actual?: number };

/** 同一共享域中的面板外缘约束 */
type DomainPaddingObservation = {
  samples: () => Array<MarkDomainSample>;
  mapping: DomainPaddingScale;
  range: NumericRange;
  length: number;
  clearance: MarkPaddingResolution;
  fixed: Partial<MarkPaddingResolution>;
  minimum: MarkPaddingResolution;
};

/** 按本轮全部面板的观测求共同留白并复核最终映射；不提交组状态 */
const calculateGroupPadding = (
  groupKey: string,
  group: { observations: Map<string, DomainPaddingObservation>; padding?: MarkPaddingResolution },
): MarkPaddingResolution => {
  const constraints: Array<MarkPaddingSample> = [];
  const fixed: Partial<MarkPaddingResolution> = {};
  const minimum = { lower: 0, upper: 0 };
  let maximumLength = 1;
  const observations = [...group.observations].map(
    ([scope, observation]) => [scope, { ...observation, samples: observation.samples() }] as const,
  );

  for (const [, observation] of observations) {
    maximumLength = Math.max(maximumLength, observation.length);
    const [start, end] = observation.range;
    const parameter = observation.mapping.parameter ?? ((position: number) => (position - start) / (end - start));
    const direction = Math.sign(end - start);
    minimum.lower = Math.max(
      minimum.lower,
      parameter(start + direction * observation.minimum.lower, observation.range),
    );
    minimum.upper = Math.max(
      minimum.upper,
      1 - parameter(end - direction * observation.minimum.upper, observation.range),
    );

    for (const sample of observation.samples)
      constraints.push({
        position: sample.position,
        lower: parameter(start + direction * (sample.lower + observation.clearance.lower), observation.range),
        upper: 1 - parameter(end - direction * (sample.upper + observation.clearance.upper), observation.range),
      });

    for (const side of ['lower', 'upper'] as const) {
      const value = observation.fixed[side];
      if (value === undefined) continue;

      const ratio =
        side === 'lower'
          ? parameter(start + direction * value, observation.range)
          : 1 - parameter(end - direction * value, observation.range);
      if (fixed[side] !== undefined && Math.abs(fixed[side] - ratio) > 1e-12) {
        throw new RetikzPlotError(`scale ${groupKey} has incompatible fixed padding across shared ranges`);
      }

      fixed[side] = ratio;
    }
  }

  let padding: MarkPaddingResolution;

  try {
    padding = solveMarkPadding(constraints, fixed, 0.01 / maximumLength, minimum);
  } catch (cause) {
    throw new RetikzPlotError(
      `scale ${groupKey}, scopes [${[...group.observations.keys()].join(', ')}]: mark domainPadding has no feasible positive range`,
      { cause },
    );
  }

  const previous = group.padding;
  if (
    previous !== undefined &&
    (fixed.lower !== undefined || previous.lower >= minimum.lower) &&
    (fixed.upper !== undefined || previous.upper >= minimum.upper) &&
    Math.abs(previous.lower - padding.lower) + Math.abs(previous.upper - padding.upper) < 0.01 / maximumLength &&
    constraints.every(sample => {
      const position = previous.lower + sample.position * (1 - previous.lower - previous.upper);
      return (
        (fixed.lower !== undefined || position >= sample.lower) &&
        (fixed.upper !== undefined || position <= 1 - sample.upper)
      );
    })
  )
    padding = previous;

  for (const [scope, observation] of observations) {
    const finalScale = observation.mapping.createScale(padding, observation.range);
    const [start, end] = finalScale.range;

    for (const sample of observation.samples) {
      if (
        sample.actual !== undefined &&
        (group.padding?.lower !== padding.lower || group.padding.upper !== padding.upper)
      )
        continue;

      const mappedValue = sample.actual ?? finalScale.map(sample.value);
      const distance = (mappedValue - start) * Math.sign(end - start);
      if (
        !Number.isFinite(distance) ||
        (observation.fixed.lower === undefined && distance < sample.lower + observation.clearance.lower) ||
        (observation.fixed.upper === undefined &&
          observation.length - distance < sample.upper + observation.clearance.upper)
      ) {
        throw new RetikzPlotError(`scale ${groupKey} in scope "${scope}" cannot preserve final mark padding`);
      }
    }
  }

  return padding;
};

/** 创建 `MarkPaddingContext` 所需的纯依赖项（不耦合通道解析上下文，消除 `resolve/scale -> resolve/channel` 反向依赖） */
export type MarkPaddingContextOptions = Readonly<{
  markRegistry: Readonly<Record<PlotMark, AnyMarkDefinition>>;
  getMarkChannels: (view: MarkDataView) => MarkChannels;
  place?: (
    view: MarkDataView,
    frame: CoordinateFrame,
    dimensions: Readonly<{ width: number; height: number }>,
  ) => MarkPositionResolution | undefined;
}>;

/** 创建一次编译的尺寸缓存及共享域约束协调器 */
export const createMarkPaddingContext = ({
  markRegistry,
  getMarkChannels,
  place,
}: MarkPaddingContextOptions): MarkPaddingContext => {
  const identities = new WeakMap<Array<DataRecord>, number>();
  let nextIdentity = 0;
  let revision = 0;
  const targets = new WeakMap<object, WeakMap<Array<DataRecord>, Map<string, Array<DomainPaddingTarget>>>>();
  const mappings = new Map<string, DomainPaddingScale>();
  const protectedMarks = new WeakMap<PositionScale, ReadonlyArray<string | IRPlotMark>>();
  const groups = new Map<
    string,
    { observations: Map<string, DomainPaddingObservation>; padding?: MarkPaddingResolution }
  >();

  const identityOf = (rows: Array<DataRecord>): number => {
    let identity = identities.get(rows);
    if (identity === undefined) {
      identity = nextIdentity++;
      identities.set(rows, identity);
    }

    return identity;
  };

  return {
    // 使用尺寸通道的实际输出确定留白上界，包含自定义映射的观测结果
    maximumRadiusOf: (view: MarkDataView): number => {
      const resolved = getMarkChannels(view);
      const descriptor = resolved.descriptors?.find(item => item.channel === 'size');
      const sizeOf = resolved.values?.size;
      let maximum = 0;
      const range = descriptor === undefined || 'colorScale' in descriptor ? [] : descriptor.range;
      for (const value of range) {
        if (typeof value === 'number' && Number.isFinite(value)) maximum = Math.max(maximum, value);
      }
      for (const row of view.dataView.rows) {
        const value = sizeOf?.(row);
        if (typeof value === 'number' && Number.isFinite(value)) maximum = Math.max(maximum, value);
      }
      return maximum;
    },
    // 每轮只收集本轮最终 range，不混用预布局尺寸或上轮约束
    beginLayout: (): void => {
      for (const group of groups.values()) group.observations.clear();
    },
    // 布局完成后统一求解共享域，返回本轮是否已稳定
    finishLayout: (): boolean => {
      const previousRevision = revision;
      const dirtyScopes = new Set<string>();

      // 径向等后置角色先更新；同 scope 内若有后置角色变更，则延后前置角色至下一轮消费不可变新帧
      for (const [groupKey, group] of [...groups].reverse()) {
        if (group.observations.size === 0) continue;

        let dependsOnUpdatedScope = false;
        for (const scopeKey of group.observations.keys()) {
          if (dirtyScopes.has(scopeKey)) {
            dependsOnUpdatedScope = true;
            break;
          }
        }
        if (dependsOnUpdatedScope) continue;

        const padding = calculateGroupPadding(groupKey, group);
        if (
          group.padding === undefined ||
          group.padding.lower !== padding.lower ||
          group.padding.upper !== padding.upper
        ) {
          group.padding = padding;
          revision++;
          for (const scopeKey of group.observations.keys()) dirtyScopes.add(scopeKey);
        }
      }

      return previousRevision === revision;
    },
    mappingOf: (key: string, create: () => DomainPaddingScale): DomainPaddingScale => {
      let mapping = mappings.get(key);
      if (mapping === undefined) {
        mapping = create();
        mappings.set(key, mapping);
      }

      return mapping;
    },
    groupOf: (name: string, role: string, views: Array<MarkDataView>): string =>
      JSON.stringify([name, role, views.map(view => [view.markIndex, identityOf(view.dataView.rows)])]),
    // 在当前映射上撤销留白，得到实际 placement 位置的基准参数
    positionOf: (key: string, coordinate: number, mapping: DomainPaddingScale, range: NumericRange): number => {
      const parameter = mapping.parameter?.(coordinate, range) ?? (coordinate - range[0]) / (range[1] - range[0]);
      const padding = groups.get(key)?.padding ?? { lower: 0, upper: 0 };
      return (parameter - padding.lower) / (1 - padding.lower - padding.upper);
    },
    placedTargetsOf: (
      view: MarkDataView,
      frame: CoordinateFrame,
      dimensions: Readonly<{ width: number; height: number }>,
    ): MarkPositionResolution | undefined => place?.(view, frame, dimensions),
    protects: (scale: PositionScale | undefined, mark: IRPlotMark): boolean =>
      scale !== undefined &&
      (protectedMarks
        .get(scale)
        ?.some(reference => (typeof reference === 'string' ? reference === mark.id : reference === mark)) ??
        false),
    targetsOf: (view: MarkDataView, roles: ReadonlyArray<DimensionRole>): Array<DomainPaddingTarget> => {
      let byRows = targets.get(view.mark);
      if (byRows === undefined) {
        byRows = new WeakMap();
        targets.set(view.mark, byRows);
      }

      let byRoles = byRows.get(view.dataView.rows);
      if (byRoles === undefined) {
        byRoles = new Map();
        byRows.set(view.dataView.rows, byRoles);
      }

      const roleKey = roles.join('|');
      const previous = byRoles.get(roleKey);
      if (previous !== undefined) return previous;

      const resolved = resolveMarkOperation(view.mark, { registry: markRegistry });
      if (resolved.definition.domainPadding === undefined)
        throw new RetikzPlotError(`mark "${view.mark.id}" has no domainPadding capability`);

      const markChannels = getMarkChannels(view);
      const result = resolved.definition.domainPadding(
        resolved.operation as never,
        resolveMarkInstances(resolved.operation, view.dataView.rows),
        roles,
        markChannels,
      );

      for (const target of result) {
        if (
          target.values.length !== roles.length ||
          target.extent.length !== roles.length ||
          target.extent.some(radius => !Number.isFinite(radius) || radius < 0)
        ) {
          throw new RetikzPlotError(`mark "${view.mark.id}" returned invalid domainPadding targets`);
        }
      }

      byRoles.set(roleKey, result);

      return result;
    },
    scaleOf: (
      { groupKey, scopeKey },
      source,
      samples,
      { mapping, initialRange, reverse, minimum = { lower: 0, upper: 0 }, participants },
    ): PositionScale => {
      let group = groups.get(groupKey);
      if (group === undefined) {
        group = { observations: new Map() };
        groups.set(groupKey, group);
      }

      const activeGroup = group;
      const frozenPadding = activeGroup.padding ?? { lower: 0, upper: 0 };
      const trackedMarks = participants ?? source.marks;

      const buildForLogicalRange = (logicalRange: NumericRange): PositionScale => {
        const effectiveRange = orientNumericRange(logicalRange, reverse);
        const length = Math.abs(effectiveRange[1] - effectiveRange[0]);
        if (!Number.isFinite(length) || length <= 0)
          throw new RetikzPlotError(`scale ${groupKey} domainPadding requires positive range`);

        activeGroup.observations.set(scopeKey, {
          samples,
          mapping,
          range: effectiveRange,
          length,
          clearance: {
            lower:
              (typeof source.clearance === 'object' ? source.clearance.lower : source.clearance) ?? DEFAULT_CLEARANCE,
            upper:
              (typeof source.clearance === 'object' ? source.clearance.upper : source.clearance) ?? DEFAULT_CLEARANCE,
          },
          fixed: { lower: source.lower, upper: source.upper },
          minimum,
        });

        const inner = mapping.createScale(frozenPadding, effectiveRange);
        const result: PositionScale = registerPositionScaleRebuilder(
          {
            map: inner.map,
            domain: inner.domain,
            range: inner.range,
            ticks: inner.ticks,
            tickKind: inner.tickKind,
            bandwidth: inner.bandwidth,
            step: inner.step,
            continuity: inner.continuity,
          },
          nextRange => buildForLogicalRange(nextRange),
        );
        protectedMarks.set(result, trackedMarks);
        return result;
      };

      return buildForLogicalRange(initialRange);
    },
  };
};

/** 一次编译内共享的数据与求解状态，不写入 Source */
export type MarkPaddingContext = Readonly<{
  maximumRadiusOf: (view: MarkDataView) => number;
  beginLayout: () => void;
  finishLayout: () => boolean;
  mappingOf: (key: string, create: () => DomainPaddingScale) => DomainPaddingScale;
  groupOf: (name: string, role: string, views: Array<MarkDataView>) => string;
  positionOf: (key: string, coordinate: number, mapping: DomainPaddingScale, range: NumericRange) => number;
  placedTargetsOf: (
    view: MarkDataView,
    frame: CoordinateFrame,
    dimensions: Readonly<{ width: number; height: number }>,
  ) => MarkPositionResolution | undefined;
  protects: (scale: PositionScale | undefined, mark: IRPlotMark) => boolean;
  targetsOf: (view: MarkDataView, roles: ReadonlyArray<DimensionRole>) => Array<DomainPaddingTarget>;
  scaleOf: (
    identity: { groupKey: string; scopeKey: string },
    source: IRPlotMarkDomainPadding,
    samples: () => Array<MarkDomainSample>,
    projection: {
      mapping: DomainPaddingScale;
      initialRange: NumericRange;
      reverse?: boolean;
      minimum?: MarkPaddingResolution;
      participants?: ReadonlyArray<IRPlotMark>;
    },
  ) => PositionScale;
}>;

/** 读取公开 mark 分支，普通 padding 不进入逐点路径 */
export const markDomainPaddingOf = (scale: IRPlotScaleOperation): IRPlotMarkDomainPadding | undefined => {
  const padding = 'domainPadding' in scale ? scale.domainPadding : undefined;
  return typeof padding === 'object' && 'kind' in padding && padding.kind === PlotDomainPaddingKind.Mark
    ? padding
    : undefined;
};
