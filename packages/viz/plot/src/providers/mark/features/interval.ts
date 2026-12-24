import type { IRChild, IRPaintValue, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';

import type {
  CellGeometry,
  CellProjectionOptions,
  CoordinateCell,
  CoordinateFrame,
  DimensionRole,
  InputMarkInstance,
  IntervalContext,
  MarkChannels,
  MarkLoweringContext,
  PlotFieldCollector,
  PositionScale,
} from '../../../contract';
import {
  buildCellGeometryNode,
  canProjectCell,
  expandMarkInstances,
  getChannelField,
  getIntervalExtentBound,
  getIntervalGroupField,
  getUnencodedMarkProperty,
  mapPositionInput,
  PlotWarningCode,
  PositionScaleContinuity,
  projectCoordinateCell,
  runWithDiagnosticRowIndex,
  parseCoordinateProjection,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotIntervalMark, IRPlotMark, IRPlotPositionBinding } from '../../../schemas';
import { IntervalMarkSchema, PlotMark } from '../../../schemas';
import {
  applyNodeChannelDeliveries,
  assertFixedRolesMapped,
  attachDatumLabel,
  attachMarkAnchor,
  attachMarkLayer,
  buildNodeMarkLabels,
  collectCommonEncodingFields,
  createStaticNodeApplier,
  decorateDatum,
  formatUnsupportedMarkMessage,
  getChannelValueResolver,
  mapRoleValue,
} from '../_shared';
import type { PlacedCellItem } from '../private';
import { buildCellLayer } from '../private';
import type { MarkDefinition } from '../types';

type IntervalRoleContext = NonNullable<IntervalContext['byRole'][string]>;

/** 判断运行时位置比例尺是否属于离散带宽比例尺；手写测试桩省略 `continuity` 时回退 `bandwidth > 0` */
const isDiscretePositionScale = (scale: PositionScale): boolean =>
  scale.continuity !== undefined ? scale.continuity === PositionScaleContinuity.Discrete : scale.bandwidth > 0;

/** 为 band role 构建摆放上下文并按 group 切分等分子带，供 lowering 与 locator 共用 */
const buildBandContext = (
  bandwidth: number,
  group: string | undefined,
  rows: Array<DataRecord>,
): IntervalRoleContext => {
  const seriesValues = group ? inferCategoryDomain(rows.map(row => readFieldPath(row, group))) : [];
  const seriesRank = new Map(seriesValues.map((series, index) => [series, index] as const));
  const subCount = seriesValues.length || 1;
  const subWidth = bandwidth / subCount;

  return { bandwidth, group, seriesRank, subWidth };
};

/** 构造区间图元摆放上下文供下沉与定位器共用；帧缺少分组带宽角色对应的 `roleScales` 时抛出 `RetikzPlotError` */
export const buildIntervalContext = (
  mark: IRPlotIntervalMark,
  frame: CoordinateFrame,
  rows: Array<DataRecord>,
): IntervalContext | undefined => {
  const byRole: IntervalContext['byRole'] = {};

  for (const role of frame.roles) {
    const group = getIntervalGroupField(mark, role);
    const scale = frame.roleScales?.[role];
    if (scale === undefined) {
      if (group !== undefined) {
        throw new RetikzPlotError(
          `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build grouped band cells`,
        );
      }
      continue;
    }

    byRole[role] = buildBandContext(scale.bandwidth, group, rows);
  }

  return Object.keys(byRole).length === 0 ? undefined : { byRole };
};

/** 取某行的 group 子带序号（值不在 rank 表或非标量时回退为 0，与 lowering 兜底一致） */
const subBandIndexOf = (ctx: IntervalRoleContext, row: DataRecord | undefined): number => {
  if (ctx.group === undefined || row === undefined) return 0;
  const series = readFieldPath(row, ctx.group);
  return (typeof series === 'string' || typeof series === 'number' ? ctx.seriesRank.get(series) : undefined) ?? 0;
};

type RoleOutputIntervalOptions = Readonly<{
  frame: CoordinateFrame;
  ctx?: IntervalContext;
  requireGroupedContext?: boolean;
}>;

/** 将单轴区间编码与比例尺解析为输出空间区间 `[lo, hi]`；非有限时返回 `null` */
const resolveRoleOutputInterval = (
  role: DimensionRole,
  scale: PositionScale,
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  { frame, ctx, requireGroupedContext = false }: RoleOutputIntervalOptions,
): NumericRange | null => {
  const extent = getIntervalExtentBound(mark, role);
  if (extent !== undefined) {
    const lo = mapPositionInput(extent.from, scale, row);
    const hi = mapPositionInput(extent.to, scale, row);
    return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
  }

  const group = getIntervalGroupField(mark, role);
  if (group !== undefined || isDiscretePositionScale(scale)) {
    const center = mapRoleValue(mark, role, row, scale);
    if (!Number.isFinite(center)) return null;
    if (group !== undefined) {
      const bandCtx = ctx?.byRole[role];
      if (bandCtx === undefined) {
        if (requireGroupedContext) {
          throw new RetikzPlotError(
            `plot: interval mark under the ${frame.type} coordinate system requires grouped band context for bounds.${role}.group`,
          );
        }
        return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
      }
      const index = subBandIndexOf(bandCtx, row);
      const start = center - bandCtx.bandwidth / 2 + index * bandCtx.subWidth;
      return [start, start + bandCtx.subWidth];
    }

    return [center - scale.bandwidth / 2, center + scale.bandwidth / 2];
  }

  const base = scale.coordinate(0);
  const value = mapRoleValue(mark, role, row, scale);
  return Number.isFinite(base) && Number.isFinite(value) ? [base, value] : null;
};

/** 按当前坐标帧为区间图元单行构造逻辑正交单元；非区间图元、坐标帧不支持或行无效时返回 `null` */
export const buildMarkCell = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx?: IntervalContext,
): CoordinateCell | null => {
  if (mark.type !== PlotMark.Interval || !canProjectCell(frame)) return null;

  const cell: CoordinateCell = {};
  const roleOptions: RoleOutputIntervalOptions = { frame, ctx, requireGroupedContext: true };
  for (const role of frame.roles) {
    const scale = frame.roleScales?.[role];
    if (scale === undefined) {
      throw new RetikzPlotError(
        `plot: interval mark under the ${frame.type} coordinate system requires roleScales.${role} to build cells`,
      );
    }

    const interval = resolveRoleOutputInterval(role, scale, mark, row, roleOptions);
    if (interval === null) return null;
    cell[role] = interval;
  }

  return cell;
};

/** 读取区间图元当前行的 series 字段值，供 datum meta 与系列拆分使用 */
const readCellSeriesValue = (mark: IRPlotMark, row: DataRecord | undefined): unknown =>
  row !== undefined && mark.type === PlotMark.Interval && mark.encodings?.series !== undefined
    ? readFieldPath(row, mark.encodings.series)
    : undefined;

/** 单条伴生单元投影通道的 `[投影参数键, 行取值函数]` 解析条目 */
export type CellProjectionResolverEntry = readonly [string, (row: DataRecord) => JsonValue | undefined];

/** 预解析当前区间图元在目标坐标帧上生效的伴生单元投影通道解析器列表 */
export const collectCellProjectionResolvers = (
  mark: IRPlotIntervalMark,
  frame: CoordinateFrame,
  channels: MarkChannels | undefined,
): Array<CellProjectionResolverEntry> => {
  const projectionResolvers: Array<CellProjectionResolverEntry> = [];
  const channelMap = frame.cellProjectionChannels;
  const customChannels = mark.encodings?.channels;
  if (channelMap === undefined || customChannels === undefined || channels === undefined) return projectionResolvers;

  for (const channelName in channelMap) {
    if (!Object.hasOwn(channelMap, channelName) || !Object.hasOwn(customChannels, channelName)) continue;
    const resolver = getChannelValueResolver(channels, channelName);
    if (resolver !== undefined) projectionResolvers.push([channelMap[channelName], resolver]);
  }
  return projectionResolvers;
};

const mergeRowCellProjection = (
  staticProjection: JsonObject | undefined,
  projectionResolvers: ReadonlyArray<CellProjectionResolverEntry>,
  row: DataRecord | undefined,
): JsonObject | undefined => {
  if (row === undefined || projectionResolvers.length === 0) return staticProjection;

  let dynamic: JsonObject | undefined;
  for (const [optionKey, resolver] of projectionResolvers) {
    const value = resolver(row);
    if (value === undefined) continue;
    if (dynamic === undefined) dynamic = staticProjection === undefined ? {} : { ...staticProjection };
    dynamic[optionKey] = value;
  }
  return dynamic ?? staticProjection;
};

const resolveFallbackCellProjection = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  staticProjection: JsonObject | undefined,
): JsonObject | undefined => {
  const channelMap = frame.cellProjectionChannels;
  const customChannels = mark.encodings?.channels;
  if (channelMap === undefined || customChannels === undefined || row === undefined) return staticProjection;

  let merged: JsonObject | undefined;
  const parseProjection = frame.parseCellProjection;
  for (const channelName in channelMap) {
    if (!Object.hasOwn(channelMap, channelName) || !Object.hasOwn(customChannels, channelName)) continue;
    const optionKey = channelMap[channelName];
    const binding = customChannels[channelName];
    const raw = readFieldPath(row, getChannelField(binding));
    if (raw === undefined || raw === null) continue;
    const candidate: JsonObject = { ...(merged ?? staticProjection ?? {}), [optionKey]: raw as JsonValue };
    if (parseProjection !== undefined) {
      try {
        merged = parseProjection(candidate);
      } catch {
        continue;
      }
    } else {
      merged = candidate;
    }
  }

  return merged ?? staticProjection;
};

/** 构造单元投影选项对象；三项均省略时返回 undefined 避免空对象分配 */
const buildCellProjectionOptions = (
  connection: CellProjectionOptions['connection'],
  projection: JsonObject | undefined,
  cornerRadius: number | undefined,
): CellProjectionOptions | undefined => {
  if (connection === undefined && projection === undefined && cornerRadius === undefined) return undefined;
  const options: {
    connection?: CellProjectionOptions['connection'];
    projection?: JsonObject;
    cornerRadius?: number;
  } = {};
  if (connection !== undefined) options.connection = connection;
  if (projection !== undefined) options.projection = projection;
  if (cornerRadius !== undefined) options.cornerRadius = cornerRadius;
  return options;
};

/** `projectIntervalCellGeometry` 的可选预解析上下文（避免循环内重复校验 `properties.projection` 或绕过通道比例尺） */
export type IntervalCellGeometryOptions = Readonly<{
  /** 已通过当前坐标系校验的静态投影覆盖，传入后跳过重复校验 */
  validatedStaticProjection?: JsonObject | null;
  /** 已解析的图元通道；提供时优先按比例尺与自定义解析器读取伴生投影通道 */
  channels?: MarkChannels;
  /** 已预解析的伴生单元投影通道解析器列表（传入后跳过按行重复收集） */
  projectionResolvers?: ReadonlyArray<CellProjectionResolverEntry>;
  /** 显式覆盖整行投影参数 */
  projectionOverride?: JsonObject;
}>;

/** 解析单行区间图元在当前坐标帧中投影得到的单元几何形态；`properties.projection` 不被当前坐标系支持或校验失败时抛出 `RetikzPlotError` */
export const projectIntervalCellGeometry = (
  mark: IRPlotIntervalMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
  ctx: IntervalContext | undefined,
  options?: IntervalCellGeometryOptions,
): CellGeometry | null => {
  if (!canProjectCell(frame)) return null;
  const staticProjection =
    options?.projectionOverride !== undefined
      ? undefined
      : options?.validatedStaticProjection !== undefined
        ? (options.validatedStaticProjection ?? undefined)
        : parseCoordinateProjection(mark.properties?.projection, frame, 'cell');
  const cell = buildMarkCell(mark, row, frame, ctx);
  if (!cell) return null;
  const projection =
    options?.projectionOverride ??
    (options?.projectionResolvers !== undefined
      ? mergeRowCellProjection(staticProjection, options.projectionResolvers, row)
      : options?.channels !== undefined
        ? mergeRowCellProjection(staticProjection, collectCellProjectionResolvers(mark, frame, options.channels), row)
        : resolveFallbackCellProjection(mark, row, frame, staticProjection));
  const connection = mark.properties?.connection;
  const cornerRadius = mark.properties?.cornerRadius;
  return projectCoordinateCell(frame, cell, buildCellProjectionOptions(connection, projection, cornerRadius));
};

/** 经统一单元投影契约将区间实例下沉为 Core 节点层；无可绘制图元时返回 null */
const lowerCells = (
  mark: IRPlotIntervalMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext: MarkLoweringContext | undefined,
): IRScope | null => {
  if (!canProjectCell(frame)) return null;
  const staticProjection = parseCoordinateProjection(mark.properties?.projection, frame, 'cell');
  assertFixedRolesMapped(mark, frame);
  const intervalContext = buildIntervalContext(mark, frame, instances.kind === 'rows' ? instances.rows : []);
  const colorOf = getChannelValueResolver(channels, 'color');
  const authoredColor = mark.properties?.color;
  const authoredFill = mark.properties?.fill;
  const authoredStroke = mark.properties?.stroke;
  const authoredCornerRadius = mark.properties?.cornerRadius;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const labelOf = channels.labelTexts?.[0];
  const placed: Array<PlacedCellItem> = [];
  let sharedShape: string | null | undefined;
  const fillOf = mark.encodings?.fill !== undefined && !colorOf ? getChannelValueResolver(channels, 'fill') : undefined;
  const strokeOf = mark.encodings?.stroke !== undefined ? getChannelValueResolver(channels, 'stroke') : undefined;
  const staticCellApplier = createStaticNodeApplier(mark);
  const projectionResolvers = collectCellProjectionResolvers(mark, frame, channels);

  const connection = mark.properties?.connection;
  const staticCellOptions = buildCellProjectionOptions(connection, staticProjection, authoredCornerRadius);
  const diagnostics = markContext?.diagnostics;
  const rowOffset = markContext?.rowIndexOffset ?? 0;

  for (const instance of expandMarkInstances(instances)) {
    const row = instance.kind === 'row' ? instance.row : undefined;
    const transformedIndex = instance.kind === 'row' ? instance.transformedIndex : undefined;
    const occurrenceIndex = transformedIndex === undefined ? undefined : rowOffset + transformedIndex;

    const reportSkippedDatum = (): void => {
      if (row !== undefined && diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
        diagnostics.report({
          code: PlotWarningCode.SkippedPositionDatum,
          channel: 'position',
          row,
          rowIndex: occurrenceIndex,
          message: 'Interval position or bound field value is missing or unmappable; datum skipped',
        });
      }
    };

    const lowerRow = (): void => {
      const cell = buildMarkCell(mark, row, frame, intervalContext);
      if (!cell) {
        reportSkippedDatum();
        return;
      }

      const rowProjection = mergeRowCellProjection(staticProjection, projectionResolvers, row);
      const geometry = projectCoordinateCell(
        frame,
        cell,
        rowProjection === staticProjection
          ? staticCellOptions
          : buildCellProjectionOptions(connection, rowProjection, authoredCornerRadius),
      );
      if (geometry === null) {
        reportSkippedDatum();
        return;
      }

      const deferredStringShape = typeof geometry.shape === 'string' ? geometry.shape : undefined;
      const cellNode = buildCellGeometryNode(geometry, { omitStringShape: true });

      const fill = row === undefined ? undefined : (fillOf?.(row) ?? (fillOf !== undefined ? authoredFill : undefined));
      if (fill !== undefined) cellNode.style = { ...cellNode.style, fill };
      const stroke =
        row === undefined ? undefined : (strokeOf?.(row) ?? (strokeOf !== undefined ? authoredStroke : undefined));
      if (stroke !== undefined) cellNode.style = { ...cellNode.style, stroke };
      if (row !== undefined) applyNodeChannelDeliveries(cellNode, mark, row, channels, staticCellApplier);
      else {
        staticCellApplier?.applyBase(cellNode);
        staticCellApplier?.applyDeferredShape?.(cellNode);
      }
      if (geometry.cornerRadius !== undefined) cellNode.cornerRadius = geometry.cornerRadius;
      else if (cellNode.cornerRadius !== undefined) delete cellNode.cornerRadius;

      const candidateShape = cellNode.shape !== undefined ? null : (deferredStringShape ?? null);
      if (sharedShape === undefined) sharedShape = candidateShape;
      else if (sharedShape !== candidateShape) sharedShape = null;

      const fixedLabels = row === undefined ? buildNodeMarkLabels(mark.properties?.label) : undefined;
      const node =
        row === undefined || transformedIndex === undefined
          ? attachMarkAnchor(
              { ...cellNode, ...(fixedLabels === undefined ? {} : { label: fixedLabels }) },
              mark,
              instance,
              markContext,
            )
          : attachDatumLabel(
              attachMarkAnchor(
                decorateDatum(
                  cellNode,
                  { row, transformedIndex, markType: mark.type, seriesValue: readCellSeriesValue(mark, row) },
                  markContext?.provenance,
                ),
                mark,
                instance,
                markContext,
              ),
              mark,
              row,
              labelOf,
              channels,
            );
      placed.push({
        color: row === undefined ? undefined : (colorOf?.(row) ?? (colorOf ? authoredColor : undefined)),
        node,
        ...(deferredStringShape !== undefined ? { deferredStringShape } : {}),
      });
    };

    if (occurrenceIndex !== undefined && diagnostics !== undefined) {
      runWithDiagnosticRowIndex(diagnostics, occurrenceIndex, lowerRow);
    } else {
      lowerRow();
    }
  }

  const defaultFill = getUnencodedMarkProperty<IRPaintValue>(mark, 'fill') ?? defaultColor ?? undefined;
  const defaultStroke = getUnencodedMarkProperty<IRPaintValue>(mark, 'stroke');

  return placed.length === 0
    ? null
    : buildCellLayer(placed, mark, {
        sharedShape: typeof sharedShape === 'string' ? sharedShape : undefined,
        colorOf,
        defaultFill,
        defaultStroke,
      });
};

/** 将区间图元下沉为 Core IR 图层 Scope；非区间图元或无可绘制图元时返回 null，坐标帧不支持单元投影时抛出错误 */
export const lowerIntervalLayer = (
  mark: IRPlotMark,
  instances: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  if (mark.type !== PlotMark.Interval) return null;

  if (!canProjectCell(frame)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const layer = lowerCells(mark, instances, frame, channels, ctx);

  return layer === null ? null : attachMarkLayer(layer, mark, ctx);
};

/** 收集 interval mark 独有字段：series、分组/显式 bounds，以及被显式 bounds 覆盖但用于居中刻度标签的 position 字段 */
const collectIntervalChannelFields = (mark: IRPlotIntervalMark, fields: PlotFieldCollector): void => {
  fields.addField(mark.encodings?.series);
  for (const input of Object.values<IRPlotPositionBinding | undefined>(mark.encodings?.position ?? {})) {
    if (input !== undefined && 'field' in input) fields.addField(input.field);
  }
  const bounds = mark.encodings?.bounds;
  if (bounds !== undefined) {
    for (const role of ['x', 'y'] as const) {
      const bound = bounds[role];
      if (bound === undefined) continue;
      if ('group' in bound) fields.addField(bound.group);
      else {
        if ('field' in bound.from) fields.addField(bound.from.field);
        if ('field' in bound.to) fields.addField(bound.to.field);
      }
    }
  }
};

/** 内置 interval mark definition */
export const intervalMarkDefinition: MarkDefinition<IRPlotIntervalMark> = {
  schema: IntervalMarkSchema,
  host: 'node',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectIntervalChannelFields(mark, fields);
  },
  buildCell: (mark, instance, frame, ctx) =>
    buildMarkCell(mark, instance.kind === 'row' ? instance.row : undefined, frame, ctx),
  lower: lowerIntervalLayer,
};
