import type { ScaleDefinition } from '@retikz/data';
import { BuiltinDataScale, coerceTimestamp, FieldMeasurementType } from '@retikz/data';
import type { NumericRange } from '@retikz/math';
import { isFiniteNumber } from '@retikz/math';

import type { ColorScale, PositionScale, PositionScaleContinuity, PositionScalePolicy } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { POSITION_SCALE_POLICIES } from '../../providers';
import type { IRPlotMark, IRPlotScale, IRPlotScaleOperation } from '../../schemas';
import { PathClosureKind, PlotDomainPaddingKind, PlotMark } from '../../schemas';
import { resolvePathClosure } from '../mark';
import { resolvePaddedDomain, DEFAULT_POW_EXPONENT } from './domain';
import {
  createDomainPaddingScale,
  createPositionScale,
  isBuiltinScaleOperation,
  orientNumericRange,
  registerPositionScaleRebuilder,
  resolveColorMapping,
  resolvePositionMapping,
} from './mapping';
import type { ChannelScaleResolveContext, ScaleResolveContext } from './types';

/** 计算数值数组的 `[min, max]` 范围；空数组或无有效数值时回退为 `[0, 1]` */
const calculateSafeExtent = (values: Array<number>): NumericRange => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  return lo <= hi ? [lo, hi] : [0, 1];
};

/**
 * 读取指定比例尺类型在位置坐标轴上的消费策略（合并内置策略与自定义比例尺策略）
 * @param type 比例尺类型名称
 * @param context 包含自定义位置策略表的解析上下文
 * @returns 命中的位置比例尺消费策略；非位置比例尺返回 `undefined`
 * @throws {RetikzPlotError} 当自定义策略与内置位置比例尺类型重名时抛出
 */
export const resolvePositionScalePolicy = (
  type: string,
  context: Pick<ScaleResolveContext, 'positionScalePolicies'> = {},
): PositionScalePolicy | undefined => {
  const builtin = Object.hasOwn(POSITION_SCALE_POLICIES, type) ? POSITION_SCALE_POLICIES[type] : undefined;
  const policies = context.positionScalePolicies;
  const custom = policies !== undefined && Object.hasOwn(policies, type) ? policies[type] : undefined;
  if (custom !== undefined && builtin !== undefined) {
    throw new RetikzPlotError(`plot: custom position scale policy "${type}" collides with a built-in scale type`, {
      code: RetikzPlotErrorCode.ProviderDuplicate,
      details: { providerKey: type },
    });
  }
  return custom ?? builtin;
};

/** 在注册表中查找 scale definition，未注册时抛出错误；custom operation 的 schema 校验由后续调用完成 */
export const requireScaleDefinition = (
  operation: IRPlotScaleOperation,
  registry: ReadonlyMap<string, ScaleDefinition>,
): ScaleDefinition => {
  const def = registry.get(operation.type);
  if (def === undefined) {
    const available = [...registry.keys()].sort();
    throw new RetikzPlotError(
      `plot: scale type "${operation.type}" is not registered; pass a ScaleDefinition via options.definitions.scales (available: ${available.join(', ')})`,
      {
        code: RetikzPlotErrorCode.ProviderUnknown,
        details: { providerKey: operation.type, scaleName: operation.name, available },
      },
    );
  }

  return def;
};

const inferBuiltinContinuousDomain = (
  operation: IRPlotScale,
  values: ReadonlyArray<unknown>,
): NumericRange | undefined => {
  switch (operation.type) {
    case BuiltinDataScale.Linear:
    case BuiltinDataScale.Pow:
    case BuiltinDataScale.Symlog:
      return operation.domain ?? calculateSafeExtent(values.filter(isFiniteNumber));
    case BuiltinDataScale.Log:
      return (
        operation.domain ??
        (() => {
          const positiveValues = values.filter((value): value is number => isFiniteNumber(value) && value > 0);
          return positiveValues.length === 0 ? [1, 10] : calculateSafeExtent(positiveValues);
        })()
      );
    case BuiltinDataScale.Sqrt:
    case BuiltinDataScale.Radial:
      return (
        operation.domain ??
        calculateSafeExtent(values.filter((value): value is number => isFiniteNumber(value) && value >= 0))
      );
    case BuiltinDataScale.Time:
      return (
        operation.domain ??
        calculateSafeExtent(values.map(coerceTimestamp).filter((stamp): stamp is number => stamp !== undefined))
      );
    default:
      return undefined;
  }
};

const toDomainTuple = ([start, end]: NumericRange): [number, number] => [start, end];

/** 为内置 position scale 计算默认定义域、单值展开与 domainPadding；自定义 definition 保持原 operation 不变 */
export const resolveBuiltinPositionOperation = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  fallbackRange: NumericRange,
): IRPlotScaleOperation => {
  if (!isBuiltinScaleOperation(operation)) return operation;

  switch (operation.type) {
    case BuiltinDataScale.Linear:
      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'linear',
            domain: operation.domain ?? calculateSafeExtent(values.filter(isFiniteNumber)),
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
          }),
        ),
      };
    case BuiltinDataScale.Log: {
      const domain =
        operation.domain ??
        (() => {
          const positiveValues = values.filter((value): value is number => isFiniteNumber(value) && value > 0);
          return positiveValues.length === 0 ? ([1, 10] as const) : calculateSafeExtent(positiveValues);
        })();

      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'log',
            domain,
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
            base: operation.base,
          }),
        ),
      };
    }
    case BuiltinDataScale.Pow: {
      const sourceDomain = operation.domain ?? calculateSafeExtent(values.filter(isFiniteNumber));
      const exponent = operation.exponent ?? DEFAULT_POW_EXPONENT;
      if (!Number.isInteger(exponent) && (sourceDomain[0] < 0 || sourceDomain[1] < 0)) {
        throw new RetikzPlotError(
          `plot: pow scale "${operation.name}" with non-integer exponent ${exponent} requires a non-negative domain (got [${sourceDomain[0]}, ${sourceDomain[1]}])`,
          {
            code: RetikzPlotErrorCode.ScaleInvalid,
            details: { scaleName: operation.name, providerKey: operation.type, received: sourceDomain },
          },
        );
      }

      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'pow',
            domain: sourceDomain,
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
            exponent,
          }),
        ),
      };
    }
    case BuiltinDataScale.Sqrt:
      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'sqrt',
            domain:
              operation.domain ??
              calculateSafeExtent(values.filter((value): value is number => isFiniteNumber(value) && value >= 0)),
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
          }),
        ),
      };
    case BuiltinDataScale.Symlog:
      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'symlog',
            domain: operation.domain ?? calculateSafeExtent(values.filter(isFiniteNumber)),
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
            constant: operation.constant,
          }),
        ),
      };
    case BuiltinDataScale.Radial:
      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'radial',
            domain:
              operation.domain ??
              calculateSafeExtent(values.filter((value): value is number => isFiniteNumber(value) && value >= 0)),
            range: orientNumericRange(operation.range ?? fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
          }),
        ),
      };
    case BuiltinDataScale.Time: {
      const domain =
        operation.domain ??
        calculateSafeExtent(values.map(coerceTimestamp).filter((stamp): stamp is number => stamp !== undefined));
      return {
        ...operation,
        domain: toDomainTuple(
          resolvePaddedDomain({
            scaleName: operation.name,
            family: 'time',
            domain,
            range: orientNumericRange(fallbackRange, operation.reverse),
            domainPadding: operation.domainPadding,
            singleValueSpan: operation.singleValueSpan,
          }),
        ),
      };
    }
    default:
      return operation;
  }
};

const hasStaticRangeDomainPadding = (operation: IRPlotScaleOperation): boolean => {
  if (!isBuiltinScaleOperation(operation) || !('domainPadding' in operation) || operation.domainPadding === undefined) {
    return false;
  }
  const padding = operation.domainPadding;
  if (typeof padding === 'number') return padding > 0;
  return (
    (padding.kind === undefined || padding.kind === PlotDomainPaddingKind.Range) &&
    ((padding.lower ?? 0) > 0 || (padding.upper ?? 0) > 0)
  );
};

/** 根据 position scale operation 建立不可变位置比例尺，统一执行 definition 查找与 position/channel family 校验 */
export const resolvePositionScale = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  fallbackRange: NumericRange,
  context: ScaleResolveContext,
): PositionScale => {
  requireScaleDefinition(operation, context.registry);
  const policy = resolvePositionScalePolicy(operation.type, context);
  if (policy === undefined) {
    if (isBuiltinScaleOperation(operation)) {
      throw new RetikzPlotError(
        `resolvePositionScale: ${operation.type} scale "${operation.name}" cannot drive a positional (x/y) channel; color scales bind the color channel only`,
        {
          code: RetikzPlotErrorCode.ScaleInvalid,
          details: { scaleName: operation.name, providerKey: operation.type, expected: 'position scale' },
        },
      );
    }
    throw new RetikzPlotError(
      `resolvePositionScale: custom scale "${operation.name}" (${operation.type}) cannot drive a positional channel without a positionScalePolicies entry; register options.definitions.positionScalePolicies["${operation.type}"]`,
      {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: {
          scaleName: operation.name,
          providerKey: operation.type,
          expected: 'options.definitions.positionScalePolicies',
        },
      },
    );
  }

  const effectiveOperation = resolveBuiltinPositionOperation(operation, values, fallbackRange);

  const mapping = resolvePositionMapping(effectiveOperation, values, fallbackRange, context.registry);
  if (!isBuiltinScaleOperation(operation) && operation.domainPadding !== undefined) {
    const [rawRangeStart, rawRangeEnd] = mapping.range;
    if (
      typeof rawRangeStart !== 'number' ||
      !Number.isFinite(rawRangeStart) ||
      typeof rawRangeEnd !== 'number' ||
      !Number.isFinite(rawRangeEnd)
    ) {
      throw new RetikzPlotError(`position scale "${operation.name}" requires a numeric range`, {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: { scaleName: operation.name, providerKey: operation.type },
      });
    }
    const padding = operation.domainPadding;
    if (typeof padding === 'object' && padding.kind === PlotDomainPaddingKind.Mark)
      throw new RetikzPlotError('mark domainPadding requires a coordinate padding context', {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: { scaleName: operation.name, providerKey: operation.type },
      });
    const lower = typeof padding === 'number' ? padding : (padding.lower ?? 0);
    const upper = typeof padding === 'number' ? padding : (padding.upper ?? 0);
    if (lower > 0 || upper > 0) {
      const isRatio = typeof padding === 'object' && padding.kind === PlotDomainPaddingKind.Ratio;
      const domainPaddingScale = createDomainPaddingScale(mapping, operation.name, policy, {
        reverse: operation.reverse,
        scaleType: operation.type,
      });
      const buildCustomForRange = (targetRange: NumericRange): PositionScale => {
        const divisor = isRatio ? 1 + lower + upper : Math.abs(targetRange[1] - targetRange[0]);
        if (divisor <= 0 || lower + upper >= divisor) {
          throw new RetikzPlotError(
            `plot: domainPadding on custom scale "${operation.name}" leaves no positive drawable range`,
            {
              code: RetikzPlotErrorCode.ScaleInvalid,
              details: { scaleName: operation.name, providerKey: operation.type },
            },
          );
        }
        const created = domainPaddingScale.createScale(
          { lower: lower / divisor, upper: upper / divisor },
          orientNumericRange(targetRange, operation.reverse),
        );
        return isRatio ? created : registerPositionScaleRebuilder(created, buildCustomForRange);
      };
      const explicitRange =
        Array.isArray(operation.range) &&
        operation.range.length === 2 &&
        operation.range.every((value): value is number => typeof value === 'number' && Number.isFinite(value))
          ? ([operation.range[0], operation.range[1]] as const)
          : undefined;
      return buildCustomForRange(explicitRange ?? fallbackRange);
    }
  }
  if (
    isBuiltinScaleOperation(operation) &&
    (operation.type === 'band' || operation.type === 'point') &&
    operation.domainPadding !== undefined
  ) {
    const padding = operation.domainPadding;
    if (typeof padding === 'object' && padding.kind === PlotDomainPaddingKind.Mark)
      throw new RetikzPlotError('mark domainPadding requires a coordinate padding context', {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: { scaleName: operation.name, providerKey: operation.type },
      });
    const lower = typeof padding === 'number' ? padding : (padding.lower ?? 0);
    const upper = typeof padding === 'number' ? padding : (padding.upper ?? 0);
    const isRatio = typeof padding === 'object' && padding.kind === PlotDomainPaddingKind.Ratio;
    const domainPaddingScale = createDomainPaddingScale(mapping, operation.name, policy, {
      reverse: operation.reverse,
      scaleType: operation.type,
    });
    const buildCategoricalForRange = (targetRange: NumericRange): PositionScale => {
      const divisor = isRatio ? 1 + lower + upper : Math.abs(targetRange[1] - targetRange[0]);
      if (divisor <= 0 || lower + upper >= divisor)
        throw new RetikzPlotError('categorical domainPadding leaves no positive range', {
          code: RetikzPlotErrorCode.ScaleInvalid,
          details: { scaleName: operation.name, providerKey: operation.type },
        });
      const created = domainPaddingScale.createScale(
        { lower: lower / divisor, upper: upper / divisor },
        orientNumericRange(targetRange, operation.reverse),
      );
      return isRatio ? created : registerPositionScaleRebuilder(created, buildCategoricalForRange);
    };
    return buildCategoricalForRange(fallbackRange);
  }

  if (hasStaticRangeDomainPadding(operation) && isBuiltinScaleOperation(operation)) {
    const baseDomain = inferBuiltinContinuousDomain(operation, values);
    const baseOperation: IRPlotScale =
      baseDomain === undefined ? operation : ({ ...operation, domain: baseDomain } as IRPlotScale);
    const rangeClearedOperation =
      'range' in baseOperation ? ({ ...baseOperation, range: undefined } as IRPlotScale) : baseOperation;
    const rebuildStaticRangePadded = (nextRange: NumericRange): PositionScale => {
      const nextOperation = resolveBuiltinPositionOperation(rangeClearedOperation, [], nextRange);
      const nextMapping = resolvePositionMapping(nextOperation, [], nextRange, context.registry);
      return registerPositionScaleRebuilder(
        createPositionScale(nextMapping, operation.type, policy, operation.reverse),
        rebuildStaticRangePadded,
      );
    };
    return registerPositionScaleRebuilder(
      createPositionScale(mapping, operation.type, policy, operation.reverse),
      rebuildStaticRangePadded,
    );
  }

  return createPositionScale(mapping, operation.type, policy, operation.reverse);
};

/**
 * 读取位置比例尺对应的拓扑连续性（`continuous` 或 `discrete`），供坐标系推断插值与边界默认值
 * @param operation 比例尺操作配置
 * @param context 比例尺解析上下文
 * @returns 该位置比例尺的拓扑连续性
 * @throws {RetikzPlotError} 当比例尺类型未注册或不属于位置比例尺时抛出
 */
export const resolvePositionScaleContinuity = (
  operation: IRPlotScaleOperation,
  context: ScaleResolveContext,
): PositionScaleContinuity => {
  requireScaleDefinition(operation, context.registry);
  const policy = resolvePositionScalePolicy(operation.type, context);
  if (policy === undefined) {
    if (isBuiltinScaleOperation(operation)) {
      throw new RetikzPlotError(
        `resolvePositionScaleContinuity: ${operation.type} scale "${operation.name}" cannot drive a positional (x/y) channel; color scales do not declare position continuity`,
        {
          code: RetikzPlotErrorCode.ScaleInvalid,
          details: { scaleName: operation.name, providerKey: operation.type, expected: 'position scale' },
        },
      );
    }
    throw new RetikzPlotError(
      `resolvePositionScaleContinuity: custom scale "${operation.name}" (${operation.type}) cannot drive a positional channel without a positionScalePolicies entry; register options.definitions.positionScalePolicies["${operation.type}"]`,
      {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: {
          scaleName: operation.name,
          providerKey: operation.type,
          expected: 'options.definitions.positionScalePolicies',
        },
      },
    );
  }

  return policy.continuity;
};

/** 根据 channel scale operation 建立颜色通道解析结果；绑定非颜色比例尺或字段不兼容时报错 */
export const resolveChannelScale = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  context: ChannelScaleResolveContext,
  scaleContext: ScaleResolveContext,
): ColorScale => {
  const def = requireScaleDefinition(operation, scaleContext.registry);
  if (!def.isFieldCompatible(context.fieldType)) {
    throw new RetikzPlotError(
      `plot: color scale "${operation.name}" (${operation.type}) is incompatible with a ${context.fieldType ?? 'untyped'} field`,
      {
        code: RetikzPlotErrorCode.IncompatibleFieldType,
        details: {
          scaleName: operation.name,
          providerKey: operation.type,
          received: context.fieldType ?? 'untyped',
        },
      },
    );
  }

  return resolveColorMapping(operation, values, context, scaleContext.registry);
};

/** 校验 position family 比例尺与字段测量类型是否兼容，未知类型与 channel family 交由对应解析器处理 */
export const assertScaleFieldCompatible = (
  role: string,
  scaleType: string,
  fieldType: FieldMeasurementType,
  scaleName: string,
  context: ScaleResolveContext,
): void => {
  const def = context.registry.get(scaleType);
  if (def === undefined || resolvePositionScalePolicy(scaleType, context) === undefined) return;
  if (!def.isFieldCompatible(fieldType)) {
    throw new RetikzPlotError(
      `plot: coordinate.${role} scale "${scaleName}" (${scaleType}) is incompatible with ${fieldType} field`,
      {
        code: RetikzPlotErrorCode.IncompatibleFieldType,
        details: { role, scaleName, providerKey: scaleType, received: fieldType },
      },
    );
  }
};

/** 校验值轴比例尺是否允许 interval、baseline 或 stack closure 等依赖 0 基线的图元，不兼容时抛出错误 */
export const assertBaselineScaleCompatible = (
  valueScaleType: string,
  marks: ReadonlyArray<IRPlotMark>,
  context: ScaleResolveContext,
): void => {
  const def = context.registry.get(valueScaleType);
  if (def === undefined || resolvePositionScalePolicy(valueScaleType, context)?.allowsBaseline !== false) return;

  const hasBaselineMark = marks.some(mark => {
    if (mark.type === PlotMark.Interval) return true;
    if (mark.type !== PlotMark.Path) return false;
    const closure = resolvePathClosure(mark);
    return closure?.kind === 'stack' || closure?.kind === PathClosureKind.Baseline;
  });
  if (hasBaselineMark) {
    throw new RetikzPlotError(
      `nonlinear continuous scale (${valueScaleType}) cannot be used with interval/area/path closure because their baseline participates in the value axis; use a linear value scale or an open point/line mark`,
      {
        code: RetikzPlotErrorCode.ScaleInvalid,
        details: { providerKey: valueScaleType, expected: 'baseline-compatible scale' },
      },
    );
  }
};

/** 按字段测量类型派生默认位置比例尺配置（`temporal` 为 `time`，`categorical` 为 `band`，其余为 `linear`） */
export const derivePositionScale = (fieldType: FieldMeasurementType | undefined, name: string): IRPlotScale => {
  switch (fieldType) {
    case FieldMeasurementType.Temporal:
      return { type: BuiltinDataScale.Time, name };
    case FieldMeasurementType.Categorical:
      return { type: BuiltinDataScale.Band, name };
    default:
      return { type: BuiltinDataScale.Linear, name };
  }
};
