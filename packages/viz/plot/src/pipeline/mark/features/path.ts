import type { IRChild, IRCoordinate, IRPaintValue, IRPath, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { inferCategoryDomain, readFieldPath } from '@retikz/data';

import type { CoordinateFrame, InputMarkInstance, MarkChannels, PlotWarningReporter } from '../../../contract';
import { getChannelField, getChannelValueEvaluator, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { assertFixedRolesMapped, projectRoleAnchor } from '../../../providers';
import { parseCoordinateProjection, resolvePathClosure } from '../../../resolve';
import type { IRPlotMark, IRPlotPathMark } from '../../../schemas';
import { PlotMark } from '../../../schemas';
import { runWithDiagnosticRowIndex, runWithDiagnosticsMuted } from '../../diagnostics';
import type { MarkProvenance } from '../../provenance';
import { buildSeriesPathMeta, formatIdentifierSlug } from '../../provenance';
import {
  applyPathChannelDeliveries,
  attachMarkLayer,
  buildGeometryMarkLabels,
  createStaticPathApplier,
  DEFAULT_FILL,
  formatUnsupportedMarkMessage,
  LINE_STROKE_WIDTH,
} from '../_shared';
import type { MarkChannelDeliveries } from '../delivery';
import type { MarkLoweringContext } from '../types';
import type { PathStepSegment } from './path-segments';
import {
  applyNullConnectionStyle,
  buildClosureStepSegments,
  buildLineStepSegments,
  buildPathRowSegments,
  buildPathSteps,
  canUseCoordinatePolyline,
  resolvePathCurve,
} from './path-segments';

/** 多系列 series 拆分通用：每条 series 一个 Scope，内部承载一个或多个 Path segment */
type SeriesPathBuilder = (seriesRows: Array<DataRecord>) => Array<PathStepSegment>;

const buildPathMarkOptions = (mark: IRPlotPathMark): Partial<Pick<IRPath, 'marks' | 'arrow'>> => ({
  ...(mark.properties?.marks === undefined ? {} : { marks: mark.properties.marks }),
  ...(mark.properties?.arrow === undefined ? {} : { arrow: mark.properties.arrow }),
});

/** 以分段首行作为代表行解析路径图元的填充或描边 paint，未绑定且无静态属性时按需计算回退值 */
const resolveMarkPaint = (
  mark: IRPlotMark,
  channels: MarkChannels,
  channel: 'fill' | 'stroke',
  rows: Array<DataRecord>,
  fallback?: IRPaintValue | (() => IRPaintValue | undefined),
): IRPaintValue | undefined => {
  const resolver = getChannelValueEvaluator(channels, channel);
  if (resolver !== undefined) return resolver(rows[0] ?? {}) ?? mark.properties?.[channel];
  const staticPaint = mark.properties?.[channel];
  if (staticPaint !== undefined) return staticPaint;
  return typeof fallback === 'function' ? fallback() : fallback;
};

/** 显式 series + color 字段并存时，校验 color 在每个 series 组内恒定（否则 fail-loud） */
const assertColorConstantWithinSeries = (rows: Array<DataRecord>, seriesField: string, colorField: string): void => {
  const colorsBySeries = new Map<unknown, Set<unknown>>();

  for (const row of rows) {
    const seriesValue = readFieldPath(row, seriesField);
    const colorValue = readFieldPath(row, colorField);
    if (colorValue === null || colorValue === undefined) continue;
    const set = colorsBySeries.get(seriesValue) ?? new Set<unknown>();
    set.add(colorValue);
    colorsBySeries.set(seriesValue, set);
  }

  for (const [seriesValue, colors] of colorsBySeries) {
    if (colors.size > 1) {
      throw new RetikzPlotError(
        `plot: color field "${colorField}" is not constant within series "${String(seriesValue)}"; color must be constant per series, or split by color instead of setting series`,
      );
    }
  }
};

/** 折线（path mark）：单线（常量 color → stroke）或多系列（series 拆多线、各取系列色）（坐标系无关） */
const lowerPath = (
  mark: IRPlotMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  channels: MarkChannels,
  markContext?: Pick<
    MarkLoweringContext,
    'provenance' | 'diagnostics' | 'rowIndexOffset' | 'deliveries' | 'coordinateProjection'
  >,
): IRScope | null => {
  if (mark.type !== PlotMark.Path) return null;
  const projection = parseCoordinateProjection(
    mark.properties?.projection,
    markContext?.coordinateProjection,
    frame.type,
    'segment',
  );
  if (projection !== undefined) {
    const effectiveCurve = resolvePathCurve(mark.properties?.curve, frame);
    if (!canUseCoordinatePolyline(frame, effectiveCurve)) {
      throw new RetikzPlotError(
        `plot: path projection override is not supported with effective curve "${effectiveCurve}" on coordinate "${frame.type}"`,
      );
    }
  }

  const markProvenance = markContext?.provenance;
  const deliveries = markContext?.deliveries;
  const diagnostics = markContext?.diagnostics;
  const rowOffset = markContext?.rowIndexOffset ?? 0;

  let occurrenceQueues: Map<DataRecord, Array<number>> | undefined;
  let occurrenceFirst: Map<DataRecord, number> | undefined;
  if (diagnostics !== undefined) {
    occurrenceQueues = new Map();
    occurrenceFirst = new Map();
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const occurrenceIndex = rowOffset + index;
      const existing = occurrenceQueues.get(row);
      if (existing === undefined) {
        occurrenceQueues.set(row, [occurrenceIndex]);
        occurrenceFirst.set(row, occurrenceIndex);
      } else {
        existing.push(occurrenceIndex);
      }
    }
  }
  const consumeRowIndex = (row: DataRecord): number | undefined => {
    const queue = occurrenceQueues?.get(row);
    if (queue === undefined || queue.length === 0) return occurrenceFirst?.get(row);
    return queue.shift();
  };
  const peekRowIndex = (row: DataRecord): number | undefined => {
    const queue = occurrenceQueues?.get(row);
    return queue !== undefined && queue.length > 0 ? queue[0] : occurrenceFirst?.get(row);
  };

  const onSkippedRow = (row: DataRecord): void => {
    assertFixedRolesMapped(mark, frame);
    if (diagnostics?.isEnabled(PlotWarningCode.SkippedPositionDatum)) {
      diagnostics.report({
        code: PlotWarningCode.SkippedPositionDatum,
        channel: 'position',
        row,
        rowIndex: consumeRowIndex(row),
        message: 'Path position field value is missing or unmappable; datum skipped',
      });
    }
  };
  const colorOf = getChannelValueEvaluator(channels, 'color');
  const authoredColor = mark.properties?.color;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const closure = resolvePathClosure(mark);
  const closed = mark.properties?.closed ?? frame.defaultPathClosed ?? false;
  const seriesField = resolvePathSeriesField(mark, rows);
  const staticStroke = mark.properties?.stroke ?? defaultColor ?? DEFAULT_FILL;
  const staticFill = mark.properties?.fill;
  const hasStaticFill = staticFill !== undefined && staticFill !== 'none';
  const hasConnectNullsStyle = typeof mark.properties?.connectNulls === 'object';
  if (hasConnectNullsStyle && (closed || closure !== undefined || hasStaticFill)) {
    throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
  }

  const assertConnectNullsUnfilled = (fill: IRPaintValue | undefined): void => {
    if (hasConnectNullsStyle && fill !== undefined && fill !== 'none') {
      throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
    }
  };

  const isOpenSegmentFilled = (segmentRows: Array<DataRecord>): boolean => {
    if (hasStaticFill) return true;
    if (mark.encodings.fill === undefined) return false;
    // 仅探测首条有效分段代表行，且在静默诊断下读取，避免对被跳过行或非代表行误报 paint 告警
    const firstValid = buildPathRowSegments(mark, segmentRows, frame, undefined).at(0);
    if (firstValid === undefined || firstValid.length === 0) return false;
    const probeFill = runWithDiagnosticsMuted(diagnostics, () => resolveMarkPaint(mark, channels, 'fill', firstValid));
    return probeFill !== undefined && probeFill !== 'none';
  };

  const lineSegments = (segmentRows: Array<DataRecord>): Array<PathStepSegment> =>
    !closed && !closure && isOpenSegmentFilled(segmentRows)
      ? buildPathRowSegments(mark, segmentRows, frame, undefined, onSkippedRow).flatMap(run => {
          const steps = buildPathSteps(mark, run, frame, false, projection);
          return steps === null ? [] : [{ rows: run, steps }];
        })
      : buildLineStepSegments(mark, segmentRows, frame, { closed, projection, onSkippedRow });
  if (seriesField) {
    const seriesScopes = buildSeriesPathScopes(
      mark,
      rows,
      seriesField,
      {
        buildSteps: seriesRows =>
          closure
            ? buildClosureStepSegments(mark, seriesRows, frame, { closure, closed, projection, onSkippedRow })
            : lineSegments(seriesRows),
        paintOf: seriesRows => {
          const fill = resolveMarkPaint(mark, channels, 'fill', seriesRows, undefined);
          assertConnectNullsUnfilled(fill);
          return {
            stroke:
              resolveMarkPaint(
                mark,
                channels,
                'stroke',
                seriesRows,
                () => colorOf?.(seriesRows[0]) ?? authoredColor ?? DEFAULT_FILL,
              ) ?? DEFAULT_FILL,
            ...(fill !== undefined ? { fill } : {}),
          };
        },
      },
      { channels, deliveries, markProvenance, diagnostics, rowIndexOf: peekRowIndex },
    );
    return seriesScopes.length === 0
      ? null
      : {
          type: 'scope',
          children: seriesScopes,
          defaults: {
            path: {
              style: { strokeWidth: LINE_STROKE_WIDTH },
            },
          },
        };
  }

  const segments = closure
    ? buildClosureStepSegments(mark, rows, frame, { closure, closed, projection, onSkippedRow })
    : lineSegments(rows);
  if (segments.length === 0) return null;

  const staticPathApplier = createStaticPathApplier(mark);
  const deliveredPaths = segments.flatMap(segment => {
    const row = segment.rows[0] ?? {};
    const rowIndex = peekRowIndex(row);
    const buildDelivered = (): IRPath => {
      const fill = resolveMarkPaint(mark, channels, 'fill', segment.rows);
      assertConnectNullsUnfilled(fill);
      const label = buildGeometryMarkLabels(mark.properties?.label, {
        mark,
        row,
        labelResolver: channels.labelTexts?.[0],
        encodings: mark.encodings.label,
        channels,
        deliveries,
      });

      const path: IRPath = {
        type: 'path',
        ...buildPathMarkOptions(mark),
        style: {
          ...(fill === undefined ? {} : { fill }),
          stroke: resolveMarkPaint(
            mark,
            channels,
            'stroke',
            segment.rows,
            () => colorOf?.(row) ?? defaultColor ?? DEFAULT_FILL,
          ),
        },
        ...(label !== undefined ? { label } : {}),
        children: segment.steps,
      };
      staticPathApplier?.(path);
      applyPathChannelDeliveries(path, mark, row, deliveries);
      return path;
    };
    const delivered =
      rowIndex !== undefined && diagnostics !== undefined
        ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildDelivered)
        : buildDelivered();
    return [applyNullConnectionStyle(delivered, segment, mark)];
  });
  if (deliveredPaths.length === 0) return null;

  return {
    type: 'scope',
    children: deliveredPaths,
    defaults: {
      path: {
        style: {
          ...(staticFill !== undefined ? { fill: staticFill } : {}),
          stroke: staticStroke,
          strokeWidth: LINE_STROKE_WIDTH,
        },
      },
    },
  };
};

/** 为 Path datum anchor 按当前 coordinate roles 投影稳定坐标 */
const registerPathAnchorCoordinates = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  ctx: MarkLoweringContext | undefined,
): Array<IRCoordinate> => {
  if (mark.anchorId === undefined || ctx?.anchors === undefined) return [];

  const coordinates: Array<IRCoordinate> = [];
  for (const [transformedIndex, row] of rows.entries()) {
    const position = projectRoleAnchor(mark, row, frame);
    if (position === null) continue;

    const owner = {
      kind: 'row' as const,
      markType: mark.type,
      markId: mark.id,
      markIndex: ctx.markIndex,
      transformedIndex,
    };
    const identity = ctx.anchors.identify(mark.anchorId, { kind: 'row', row, transformedIndex }, owner);
    coordinates.push(ctx.anchors.coordinate(identity.id, position, owner));
    ctx.targets?.register(identity, owner, 'coordinate');
  }

  return coordinates;
};

/** 按系列字段拆分数据行并为每个非空系列构造独立 Core Scope；不同系列值规整后碰撞同一系列锚点 id 时抛出错误 */
const buildSeriesPathScopes = (
  mark: IRPlotPathMark,
  rows: Array<DataRecord>,
  seriesField: string,
  {
    buildSteps,
    paintOf,
  }: {
    buildSteps: SeriesPathBuilder;
    paintOf: (seriesRows: Array<DataRecord>) => Partial<Pick<NonNullable<IRPath['style']>, 'fill' | 'stroke'>>;
  },
  {
    channels,
    deliveries,
    markProvenance,
    diagnostics,
    rowIndexOf,
  }: {
    channels: MarkChannels;
    deliveries?: MarkChannelDeliveries;
    markProvenance: MarkProvenance | undefined;
    diagnostics?: PlotWarningReporter;
    rowIndexOf?: (row: DataRecord) => number | undefined;
  },
): Array<IRScope> => {
  const rowsBySeries = new Map<unknown, Array<DataRecord>>();
  const rawSeriesValues = new Array<unknown>(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const value = readFieldPath(row, seriesField);
    rawSeriesValues[i] = value;
    let bucket = rowsBySeries.get(value);
    if (bucket === undefined) {
      bucket = [];
      rowsBySeries.set(value, bucket);
    }
    bucket.push(row);
  }
  const seriesValues = inferCategoryDomain(rawSeriesValues);
  const plotId = markProvenance?.context.plotId;
  const seenIds = markProvenance && plotId !== undefined ? new Map<string, unknown>() : undefined;
  const scopes: Array<IRScope> = [];
  const staticPathApplier = createStaticPathApplier(mark);

  for (const series of seriesValues) {
    const seriesRows = rowsBySeries.get(series) ?? [];
    const segments = buildSteps(seriesRows);
    const baseId = plotId === undefined ? undefined : `${plotId}.series.${formatIdentifierSlug(series)}`;
    if (baseId !== undefined && seenIds) {
      const prior = seenIds.get(baseId);
      if (prior !== undefined && prior !== series) {
        throw new RetikzPlotError(
          `plot: series values "${String(prior)}" and "${String(series)}" collide to the same series id "${baseId}"; series anchors must be unique`,
        );
      }

      seenIds.set(baseId, series);
    }

    const paths: Array<IRPath> = [];

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      const row = segment.rows[0] ?? {};
      const rowIndex = rowIndexOf?.(row);
      const buildSegmentPath = (): IRPath => {
        const label = buildGeometryMarkLabels(mark.properties?.label, {
          mark,
          row,
          labelResolver: channels.labelTexts?.[0],
          encodings: mark.encodings.label,
          channels,
          deliveries,
        });
        const path: IRPath = {
          type: 'path',
          ...buildPathMarkOptions(mark),
          style: paintOf(segment.rows),
          ...(label !== undefined ? { label } : {}),
          children: segment.steps,
        };
        staticPathApplier?.(path);
        applyPathChannelDeliveries(path, mark, row, deliveries);
        return path;
      };
      const path =
        rowIndex !== undefined && diagnostics !== undefined
          ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildSegmentPath)
          : buildSegmentPath();
      if (baseId !== undefined && segments.length > 1) {
        path.id = `${baseId}.segment.${index + 1}`;
      }

      paths.push(applyNullConnectionStyle(path, segment, mark));
    }

    if (paths.length === 0) continue;

    scopes.push({
      type: 'scope',
      ...(baseId !== undefined ? { id: baseId } : {}),
      ...(markProvenance ? { meta: buildSeriesPathMeta(mark.type, markProvenance.markIndex, series) } : {}),
      children: paths,
    });
  }

  return scopes;
};

/** 解析路径图元的有效系列分组字段（显式 series 优先，否则隐式按 color 分组）；显式 series 与 color 并存且组内颜色不恒定时抛出错误 */
const resolvePathSeriesField = (mark: IRPlotMark, rows: Array<DataRecord>): string | undefined => {
  if (mark.type !== PlotMark.Path) return undefined;

  const colorField = mark.encodings.color === undefined ? undefined : getChannelField(mark.encodings.color);
  if (mark.encodings.series) {
    if (colorField && colorField !== mark.encodings.series)
      assertColorConstantWithinSeries(rows, mark.encodings.series, colorField);
    return mark.encodings.series;
  }

  return colorField;
};

/** 将路径图元与数据行下沉为 Core IR 图层 Scope；无可绘制路径时返回 null，坐标系不支持当前路径配置时抛出错误 */
const lowerPathLayer = (
  mark: IRPlotMark,
  rows: Array<DataRecord>,
  frame: CoordinateFrame,
  channels: MarkChannels,
  ctx: MarkLoweringContext | undefined,
): IRChild | null => {
  const closure = mark.type === PlotMark.Path ? resolvePathClosure(mark) : undefined;
  const effectiveClosed =
    mark.type === PlotMark.Path ? (mark.properties?.closed ?? frame.defaultPathClosed ?? false) : false;
  const needsClosedSupport = mark.type === PlotMark.Path && (closure !== undefined || effectiveClosed);
  if (frame.supportsPlotArea === false || (needsClosedSupport && frame.supportsClosedPath !== true)) {
    throw new RetikzPlotError(formatUnsupportedMarkMessage(mark.type, frame.type));
  }

  const layer = lowerPath(mark, rows, frame, channels, ctx);
  if (layer === null || mark.type !== PlotMark.Path) return layer;

  const coordinates = registerPathAnchorCoordinates(mark, rows, frame, ctx);
  const anchoredLayer = coordinates.length === 0 ? layer : { ...layer, children: [...coordinates, ...layer.children] };

  return attachMarkLayer(anchoredLayer, mark, ctx);
};

/** 路径图元下沉入口：校验独立实例投影参数并将行实例下沉为 Core 路径图层 */
export const lowerPathMark = (
  mark: IRPlotPathMark,
  input: InputMarkInstance,
  frame: CoordinateFrame,
  channels: MarkChannels,
  context?: MarkLoweringContext,
): IRChild | null => {
  if (input.kind === 'single') {
    parseCoordinateProjection(mark.properties?.projection, context?.coordinateProjection, frame.type, 'segment');
    return null;
  }
  return lowerPathLayer(mark, input.rows, frame, channels, context);
};
