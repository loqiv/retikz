import type { IRDataModel, IRDataTransform } from '@retikz/data';
import { BuiltinDataScale, FieldMeasurementType } from '@retikz/data';
import type {
  IRPlotCoordinateOperation,
  IRPlotCustomScale,
  IRPlotMark,
  IRPlotScale,
  IRPlotScaleOperation,
} from '@retikz/plot';

import { RetikzPlotVanillaError } from '../../error';
import type {
  InputPlotCoordinate,
  InputPlotPolar2DCoordinate,
  MarkTransformShortcutDefinition,
  PlotDeclarationNormalizationState,
} from './contracts';
import type { InputPlotPositionScaleType, InputPlotScale, InputPlotScaleDimension } from './input-scales';

/** 省略横轴比例尺名称时的引用 */
export const AUTO_X = '__x';

/** 省略纵轴比例尺名称时的引用 */
export const AUTO_Y = '__y';

const AUTO_COLOR = '__color';

const BUILTIN_CONTINUOUS_POSITION_SCALES: ReadonlySet<string> = new Set([
  'linear',
  'time',
  'log',
  'pow',
  'sqrt',
  'symlog',
  'radial',
]);

/** 按颜色字段模型选择连续或分类比例尺 */
export const buildColorScale = (field: string, model: IRDataModel | undefined): IRPlotScale => {
  const type = model?.find(item => item.name === field)?.type;
  if (type === FieldMeasurementType.Continuous || type === FieldMeasurementType.Temporal)
    return { type: BuiltinDataScale.Sequential, name: AUTO_COLOR };

  return { type: BuiltinDataScale.Ordinal, name: AUTO_COLOR };
};

type InputContinuousScale = Extract<InputPlotScale, { type: Exclude<InputPlotPositionScaleType, 'band' | 'point'> }>;

type InputBandScale = Extract<InputPlotScale, { type: 'band' }>;

type InputPointScale = Extract<InputPlotScale, { type: 'point' }>;

type PositionScaleOptions = Pick<
  InputContinuousScale,
  'base' | 'constant' | 'domain' | 'domainPadding' | 'exponent' | 'reverse' | 'singleValueSpan'
>;

const isContinuousScaleProps = (options: InputPlotScale | undefined): options is InputContinuousScale =>
  options !== undefined && BUILTIN_CONTINUOUS_POSITION_SCALES.has(options.type);

const continuousPositionScaleOptions = (options: PositionScaleOptions | undefined): PositionScaleOptions => ({
  ...(options?.base !== undefined ? { base: options.base } : {}),
  ...(options?.constant !== undefined ? { constant: options.constant } : {}),
  ...(options?.domain !== undefined ? { domain: options.domain } : {}),
  ...(options?.domainPadding !== undefined ? { domainPadding: options.domainPadding } : {}),
  ...(options?.exponent !== undefined ? { exponent: options.exponent } : {}),
  ...(options?.reverse !== undefined ? { reverse: options.reverse } : {}),
  ...(options?.singleValueSpan !== undefined ? { singleValueSpan: options.singleValueSpan } : {}),
});

const pointPositionScaleOptions = (
  options: InputPointScale | undefined,
): Pick<InputPointScale, 'align' | 'domain' | 'domainPadding' | 'padding' | 'reverse'> => ({
  ...(options?.domain !== undefined ? { domain: options.domain } : {}),
  ...(options?.domainPadding !== undefined ? { domainPadding: options.domainPadding } : {}),
  ...(options?.padding !== undefined ? { padding: options.padding } : {}),
  ...(options?.align !== undefined ? { align: options.align } : {}),
  ...(options?.reverse !== undefined ? { reverse: options.reverse } : {}),
});

const bandPositionScaleOptions = (
  options: InputBandScale | undefined,
): Pick<InputBandScale, 'align' | 'domain' | 'domainPadding' | 'paddingInner' | 'paddingOuter' | 'reverse'> => ({
  ...(options?.domain !== undefined ? { domain: options.domain } : {}),
  ...(options?.domainPadding !== undefined ? { domainPadding: options.domainPadding } : {}),
  ...(options?.paddingInner !== undefined ? { paddingInner: options.paddingInner } : {}),
  ...(options?.paddingOuter !== undefined ? { paddingOuter: options.paddingOuter } : {}),
  ...(options?.align !== undefined ? { align: options.align } : {}),
  ...(options?.reverse !== undefined ? { reverse: options.reverse } : {}),
});

const customPositionScaleOptions = (options: InputPlotScale | undefined): Omit<IRPlotCustomScale, 'name' | 'type'> => {
  if (options === undefined) return {};
  const record = options as Readonly<Record<string, unknown>>;
  return {
    ...(record.domain !== undefined ? { domain: record.domain as IRPlotCustomScale['domain'] } : {}),
    ...(record.range !== undefined ? { range: record.range as IRPlotCustomScale['range'] } : {}),
    ...(options.reverse !== undefined ? { reverse: options.reverse } : {}),
    ...(record.params !== undefined ? { params: record.params as IRPlotCustomScale['params'] } : {}),
    ...(options.domainPadding !== undefined ? { domainPadding: options.domainPadding } : {}),
  };
};

/** 按作者侧位置比例尺类型与选项构造规范 Plot 比例尺（支持内置比例尺与自定义比例尺） */
export const buildPositionScale = (
  name: string,
  type: InputPlotScale['type'],
  options?: InputPlotScale,
): IRPlotScaleOperation => {
  const scaleOptions = continuousPositionScaleOptions(isContinuousScaleProps(options) ? options : undefined);
  const bandOptions = bandPositionScaleOptions(options?.type === 'band' ? (options as InputBandScale) : undefined);
  const pointOptions = pointPositionScaleOptions(options?.type === 'point' ? (options as InputPointScale) : undefined);

  switch (type) {
    case 'linear':
      return { type: BuiltinDataScale.Linear, name, ...scaleOptions };
    case 'time':
      return { type: BuiltinDataScale.Time, name, ...scaleOptions };
    case 'band':
      return { type: BuiltinDataScale.Band, name, ...bandOptions };
    case 'point':
      return { type: BuiltinDataScale.Point, name, ...pointOptions };
    case 'log':
      return { type: BuiltinDataScale.Log, name, ...scaleOptions };
    case 'pow':
      return { type: BuiltinDataScale.Pow, name, ...scaleOptions };
    case 'sqrt':
      return { type: BuiltinDataScale.Sqrt, name, ...scaleOptions };
    case 'symlog':
      return { type: BuiltinDataScale.Symlog, name, ...scaleOptions };
    case 'radial':
      return { type: BuiltinDataScale.Radial, name, ...scaleOptions };
    default:
      return { type, name, ...customPositionScaleOptions(options) };
  }
};

/** 计算笛卡尔 x 轴比例尺：需要带宽分组时使用 `band`，否则按显式声明或默认 `linear` 构造 */
export const buildCartesianXScale = (
  forceBand: boolean,
  explicit: InputPlotScale | undefined,
): IRPlotScaleOperation => {
  if (forceBand && explicit !== undefined && explicit.type !== 'band') {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: <IntervalMark> (bar / heatmap) requires a band x scale; omit <PlotScale dimension="x" /> or set type="band"',
    );
  }

  if (forceBand) return buildPositionScale(AUTO_X, 'band', explicit);

  return buildPositionScale(AUTO_X, explicit?.type ?? 'linear', explicit);
};

/** 计算笛卡尔 y 轴比例尺：存在二维区间带宽时使用 `band`，否则按显式声明或默认 `linear` 构造 */
export const buildCartesianYScale = (hasRect: boolean, explicit: InputPlotScale | undefined): IRPlotScaleOperation => {
  if (hasRect && explicit !== undefined && explicit.type !== 'band') {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: <IntervalMark> (heatmap) requires a band y scale; omit <PlotScale dimension="y" /> or set type="band"',
    );
  }

  if (hasRect) return buildPositionScale(AUTO_Y, 'band', explicit);

  return buildPositionScale(AUTO_Y, explicit?.type ?? 'linear', explicit);
};

/** 推断极坐标角向比例尺类型（扇区为 `linear`，径向柱状为 `band`，闭合折线为 `point`，其余默认 `linear`）；显式类型冲突时报错 */
export const buildAngleScale = (
  collected: PlotDeclarationNormalizationState,
  explicit: InputPlotScale | undefined,
): IRPlotScaleOperation => {
  if (collected.hasBar && explicit !== undefined && explicit.type !== 'band') {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: <IntervalMark> in polar coordinates requires a band angle scale; omit <PlotScale dimension="x" /> or set type="band"',
    );
  }

  if (collected.hasSector && explicit !== undefined && explicit.type !== 'linear') {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: <IntervalMark angle> requires a linear angle scale; omit <PlotScale dimension="x" /> or use type="linear"',
    );
  }

  if (explicit !== undefined) return buildPositionScale(AUTO_X, explicit.type, explicit);
  if (collected.hasSector) return { type: BuiltinDataScale.Linear, name: AUTO_X };
  if (collected.hasBar) return { type: BuiltinDataScale.Band, name: AUTO_X };
  if (collected.hasClosedLine) return { type: BuiltinDataScale.Point, name: AUTO_X };

  return { type: BuiltinDataScale.Linear, name: AUTO_X };
};

/** 按规范坐标角色索引的显式比例尺集合 */
type ExplicitScaleMap = Record<string, InputPlotScale | undefined>;

/** coordinate 入口判别串（缺省 cartesian2D）；字符串简写与对象 .type 统一取值 */
const BUILTIN_COORDINATE_INPUT_TYPE_SET = new Set(['cartesian2D', 'polar2D', 'cartesian1D', 'polar1D']);

/** 把坐标入口归类为内置坐标类型或自定义坐标 */
export const coordinateTypeOf = (
  input: InputPlotCoordinate | undefined,
): 'cartesian2D' | 'polar2D' | 'cartesian1D' | 'polar1D' | 'custom' => {
  if (input === undefined) return 'cartesian2D';

  const type = typeof input === 'string' ? input : input.type;

  return BUILTIN_COORDINATE_INPUT_TYPE_SET.has(type)
    ? (type as 'cartesian2D' | 'polar2D' | 'cartesian1D' | 'polar1D')
    : 'custom';
};

const validScaleDimensionsOf = (
  coordKind: ReturnType<typeof coordinateTypeOf>,
): ReadonlyArray<InputPlotScaleDimension> => {
  if (coordKind === 'cartesian2D') return ['x', 'y'];
  if (coordKind === 'polar2D') return ['x', 'y'];
  if (coordKind === 'cartesian1D') return ['x'];
  if (coordKind === 'polar1D') return ['x'];

  return [];
};

const scaleRoleOf = (
  dimension: InputPlotScaleDimension,
  coordKind: ReturnType<typeof coordinateTypeOf>,
): string | undefined => {
  if (coordKind === 'cartesian2D' || coordKind === 'polar2D') {
    return dimension === 'x' || dimension === 'y' ? dimension : undefined;
  }
  if (coordKind === 'cartesian1D' || coordKind === 'polar1D') return dimension === 'x' ? 'x' : undefined;

  return dimension.trim().length > 0 ? dimension : undefined;
};

/** 校验显式比例尺维度并映射到当前坐标系的规范角色（自定义坐标系允许任意非空角色名） */
export const collectExplicitScales = (
  declared: Array<InputPlotScale>,
  coordKind: ReturnType<typeof coordinateTypeOf>,
): ExplicitScaleMap => {
  const out: ExplicitScaleMap = {};
  const valid = validScaleDimensionsOf(coordKind);

  for (const scale of declared) {
    const role = scaleRoleOf(scale.dimension, coordKind);
    if (role === undefined) {
      throw new RetikzPlotVanillaError(
        `buildPlotIR: ${coordKind} coordinate system does not support scale dimension "${scale.dimension}" (valid dimensions: ${valid.join(', ') || 'non-blank custom role'})`,
      );
    }

    if (out[role] !== undefined) {
      throw new RetikzPlotVanillaError(
        `buildPlotIR: duplicate scale for "${role}" role (dimension "${scale.dimension}")`,
      );
    }

    out[role] = scale;
  }

  return out;
};

/** 将自定义坐标系与显式 `<PlotScale>` 角色声明绑定为规范 `coordinate` 与 `scales` */
export const bindCustomCoordinateScales = (
  coordinateInput: InputPlotCoordinate | undefined,
  explicitScales: ExplicitScaleMap,
): { coordinate: IRPlotCoordinateOperation; scales: Array<IRPlotScaleOperation> } => {
  if (typeof coordinateInput !== 'object' || coordinateInput.type === 'custom') {
    throw new RetikzPlotVanillaError(
      'buildPlotIR: custom coordinates must use a non-built-in type string, for example { type: "arch", archHeight: 30 }',
    );
  }

  const nextCoordinate: Record<string, unknown> = { ...coordinateInput };
  const scales: Array<IRPlotScaleOperation> = [];
  for (const [role, scale] of Object.entries(explicitScales)) {
    if (scale === undefined) continue;
    const existingBinding = nextCoordinate[role];
    const scaleName =
      typeof existingBinding === 'string' && existingBinding.trim().length > 0 ? existingBinding : `__${role}`;
    nextCoordinate[role] = scaleName;
    scales.push(buildPositionScale(scaleName, scale.type, scale));
  }

  return { coordinate: nextCoordinate as IRPlotCoordinateOperation, scales };
};

/** 按 mark type 执行作者侧 transform shortcuts 并保持定义顺序 */
export const buildShortcutTransforms = (
  marks: ReadonlyArray<IRPlotMark>,
  definitions: ReadonlyArray<MarkTransformShortcutDefinition> | undefined,
): Array<IRDataTransform> => {
  if (definitions === undefined || definitions.length === 0) return [];

  return marks.flatMap((mark, markIndex) =>
    definitions
      .filter(definition => definition.markType === mark.type)
      .flatMap(definition => definition.build({ mark, markIndex, marks }) ?? []),
  );
};

/** 作者显式提供的 polar2D 配置 */
export type PolarConfig = Pick<InputPlotPolar2DCoordinate, 'innerRadius' | 'startAngle' | 'endAngle' | 'interpolation'>;

/** 提取稀疏 polar2D 配置，其他坐标返回 `undefined` */
export const toPolarConfig = (coordinate: InputPlotCoordinate | undefined): PolarConfig | undefined => {
  if (coordinate === 'polar2D') return {};
  if (typeof coordinate === 'object' && coordinate.type === 'polar2D') {
    const polar = coordinate as InputPlotPolar2DCoordinate;
    return {
      ...(polar.innerRadius === undefined ? {} : { innerRadius: polar.innerRadius }),
      ...(polar.startAngle === undefined ? {} : { startAngle: polar.startAngle }),
      ...(polar.endAngle === undefined ? {} : { endAngle: polar.endAngle }),
      ...(polar.interpolation !== undefined ? { interpolation: polar.interpolation } : {}),
    };
  }

  return undefined;
};
