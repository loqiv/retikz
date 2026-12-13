import type { ScaleResolution } from '@retikz/data';
import { BuiltinDataScale, parseScaleOperation, resolveScale } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import { RetikzPlotError } from '../../error';
import type { IRPlotDomainPadding } from '../../schemas';
import { PlotDomainPaddingKind } from '../../schemas';

/** 从 Data 内置比例尺的参数契约读取用于值域扩展与反算的数值默认值 */
const readScaleNumberDefault = (type: BuiltinDataScale, key: string): number => {
  const value = parseScaleOperation({ type }).params?.[key];
  if (typeof value !== 'number') throw new RetikzPlotError(`plot: missing numeric default for ${type}.${key}`);
  return value;
};

const DEFAULT_LOG_BASE = readScaleNumberDefault(BuiltinDataScale.Log, 'base');

/** 位置比例尺的指数校验与值域计算使用同一个默认指数 */
export const DEFAULT_POW_EXPONENT = readScaleNumberDefault(BuiltinDataScale.Pow, 'exponent');

/** 可按连续值域规则扩展的 position scale 族 */
type PositionDomainFamily = 'linear' | 'time' | 'log' | 'pow' | 'sqrt' | 'symlog' | 'radial';

/** 解析带弹性值域时需要的 scale 上下文 */
type PaddedDomainResolveOptions = {
  /** scale 名称，用于报错定位 */
  scaleName: string;
  /** 连续 position scale 族 */
  family: PositionDomainFamily;
  /** 原始 domain，可能来自用户显式配置或数据推断 */
  domain: readonly [number, number];
  /** 当前 scale 使用的有效 range */
  range: readonly [number, number];
  /** 用户声明的 domain padding；数字与省略 kind 的对象使用 range 单位 */
  domainPadding?: IRPlotDomainPadding;
  /** 单值 domain 展开跨度 */
  singleValueSpan?: number;
  /** log scale 的对数底 */
  base?: number;
  /** pow scale 的指数 */
  exponent?: number;
  /** symlog scale 的近零线性区常量 */
  constant?: number;
};

type DomainPaddingResolution = Readonly<{
  kind: PlotDomainPaddingKind;
  lower: number;
  upper: number;
}>;

const assertFiniteDomain = (domain: readonly [number, number], scaleName: string): void => {
  const [lower, upper] = domain;
  if (!isFiniteNumber(lower) || !isFiniteNumber(upper)) {
    throw new RetikzPlotError(
      `plot: scale "${scaleName}" domain must contain finite numbers (got [${lower}, ${upper}])`,
    );
  }
};

const resolveDomainPadding = (padding: IRPlotDomainPadding | undefined): DomainPaddingResolution => {
  if (typeof padding === 'object' && padding.kind === 'mark') {
    throw new RetikzPlotError('mark domainPadding requires coordinate and mark context');
  }

  if (padding === undefined) return { kind: PlotDomainPaddingKind.Range, lower: 0, upper: 0 };
  if (typeof padding === 'number') {
    return { kind: PlotDomainPaddingKind.Range, lower: padding, upper: padding };
  }

  return {
    kind: padding.kind ?? PlotDomainPaddingKind.Range,
    lower: padding.lower ?? 0,
    upper: padding.upper ?? 0,
  };
};

const defaultSingleValueSpan = (value: number): number => Math.max(Math.abs(value) * 0.2, 1);

const assertStrictlyPositive = (domain: readonly [number, number], scaleName: string, label: string): void => {
  if (domain[0] <= 0 || domain[1] <= 0) {
    throw new RetikzPlotError(
      `plot: log scale "${scaleName}" ${label} domain must be strictly positive (got [${domain[0]}, ${domain[1]}])`,
    );
  }
};

const assertNonNegative = (
  domain: readonly [number, number],
  scaleName: string,
  family: PositionDomainFamily,
  label: string,
): void => {
  if (domain[0] < 0 || domain[1] < 0) {
    throw new RetikzPlotError(
      `plot: ${family} scale "${scaleName}" ${label} domain must be non-negative (got [${domain[0]}, ${domain[1]}])`,
    );
  }
};

const expandAdditiveSingleValue = (
  value: number,
  singleValueSpan: number | undefined,
  clampLowerZero: boolean,
): [number, number] => {
  const span = singleValueSpan ?? defaultSingleValueSpan(value);
  if (clampLowerZero) return [Math.max(0, value - span / 2), value + span / 2];
  return [value - span / 2, value + span / 2];
};

const expandLogSingleValue = (value: number, singleValueSpan: number | undefined, base: number): [number, number] => {
  const logarithm = (sourceValue: number): number => Math.log(sourceValue) / Math.log(base);
  const power = (sourceValue: number): number => Math.pow(base, sourceValue);
  const span = singleValueSpan ?? 1;
  const center = logarithm(value);

  return [power(center - span / 2), power(center + span / 2)];
};

const applyAdditiveRatioPadding = (
  domain: readonly [number, number],
  padding: DomainPaddingResolution,
  clampLowerZero: boolean,
): [number, number] => {
  const span = Math.abs(domain[1] - domain[0]);
  const lower = domain[0] <= domain[1] ? domain[0] - span * padding.lower : domain[0] + span * padding.lower;
  const upper = domain[0] <= domain[1] ? domain[1] + span * padding.upper : domain[1] - span * padding.upper;

  return [clampLowerZero ? Math.max(0, lower) : lower, upper];
};

const applyLogRatioPadding = (
  domain: readonly [number, number],
  padding: DomainPaddingResolution,
  base: number,
): [number, number] => {
  const logarithm = (value: number): number => Math.log(value) / Math.log(base);
  const power = (value: number): number => Math.pow(base, value);
  const lower = logarithm(domain[0]);
  const upper = logarithm(domain[1]);
  const span = Math.abs(upper - lower);

  return lower <= upper
    ? [power(lower - span * padding.lower), power(upper + span * padding.upper)]
    : [power(lower + span * padding.lower), power(upper - span * padding.upper)];
};

const requiresNonNegativeDomain = ({ family, exponent }: PaddedDomainResolveOptions): boolean =>
  family === 'sqrt' || family === 'radial' || (family === 'pow' && !Number.isInteger(exponent ?? DEFAULT_POW_EXPONENT));

const invertRangeEndpoints = (
  options: PaddedDomainResolveOptions,
  domain: readonly [number, number],
  range: readonly [number, number],
): [number, number] => {
  const { family, scaleName, base, exponent, constant } = options;
  // 反算只使用原始数学映射；nice 和 clamp 留到最终位置映射再应用。
  const params = {
    nice: false,
    clamp: false,
    ...(base === undefined ? {} : { base }),
    ...(exponent === undefined ? {} : { exponent }),
    ...(constant === undefined ? {} : { constant }),
  };
  let invert: ScaleResolution['invert'];
  try {
    invert = resolveScale({ type: family, domain: [...domain], range: [...range], params }).invert;
  } catch (cause) {
    throw new RetikzPlotError(`plot: ${family} scale "${scaleName}" failed to resolve domainPadding`, { cause });
  }
  if (invert === undefined)
    throw new RetikzPlotError(`plot: scale "${scaleName}" requires an inverse for domainPadding`);

  const lower = invert(options.range[0]);
  const upper = invert(options.range[1]);
  if (lower === undefined || upper === undefined) {
    // Data 不返回超出输入约束的反算值；不能用原端点替代，否则会静默丢失留白。
    const constraint =
      family === 'log'
        ? 'strictly positive and finite'
        : requiresNonNegativeDomain(options)
          ? 'non-negative and finite'
          : 'finite';
    throw new RetikzPlotError(`plot: ${family} scale "${scaleName}" padded domain must be ${constraint}`);
  }

  return [lower, upper];
};

const applyRangePadding = (
  options: PaddedDomainResolveOptions,
  domain: readonly [number, number],
  padding: DomainPaddingResolution,
): [number, number] => {
  if (padding.lower === 0 && padding.upper === 0) return [domain[0], domain[1]];

  const [rangeStart, rangeEnd] = options.range;
  const rangeLength = Math.abs(rangeEnd - rangeStart);
  if (!isFiniteNumber(rangeStart) || !isFiniteNumber(rangeEnd) || rangeLength === 0) {
    throw new RetikzPlotError(
      `plot: scale "${options.scaleName}" domainPadding range units require a finite non-zero range`,
    );
  }

  if (padding.lower + padding.upper >= rangeLength) {
    throw new RetikzPlotError(
      `plot: scale "${options.scaleName}" domainPadding range-unit sum must be less than range length ${rangeLength}`,
    );
  }

  const direction = Math.sign(rangeEnd - rangeStart);
  const innerRange: [number, number] = [rangeStart + direction * padding.lower, rangeEnd - direction * padding.upper];

  const inverted = invertRangeEndpoints(options, domain, innerRange);
  assertFiniteDomain(inverted, options.scaleName);
  return inverted;
};

/**
 * 解析连续 position scale 的最终 domain
 * @description 对单值 domain 先展开，再按显式 domain padding 单位与 scale 族约束处理 log / non-negative 等边界
 */
export const resolvePaddedDomain = (options: PaddedDomainResolveOptions): [number, number] => {
  assertFiniteDomain(options.domain, options.scaleName);
  const source: [number, number] = [options.domain[0], options.domain[1]];
  const base = options.base ?? DEFAULT_LOG_BASE;
  const clampLowerZero = requiresNonNegativeDomain(options);

  if (options.family === 'log') assertStrictlyPositive(source, options.scaleName, 'source');
  if (clampLowerZero) assertNonNegative(source, options.scaleName, options.family, 'source');

  const expanded =
    source[0] !== source[1]
      ? source
      : options.family === 'log'
        ? expandLogSingleValue(source[0], options.singleValueSpan, base)
        : expandAdditiveSingleValue(source[0], options.singleValueSpan, clampLowerZero);
  const padding = resolveDomainPadding(options.domainPadding);
  const padded =
    padding.kind === PlotDomainPaddingKind.Range
      ? applyRangePadding(options, expanded, padding)
      : options.family === 'log'
        ? applyLogRatioPadding(expanded, padding, base)
        : applyAdditiveRatioPadding(expanded, padding, clampLowerZero);

  if (options.family === 'log') assertStrictlyPositive(padded, options.scaleName, 'padded');
  if (clampLowerZero) assertNonNegative(padded, options.scaleName, options.family, 'padded');

  return padded;
};
