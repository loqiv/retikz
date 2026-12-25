import type { IRChild, IRCoordinate, IRPaintValue, IRPath, IRScope, IRStep } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type { MarkChannels } from '../../../contract';
import { getChannelValueEvaluator } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotPathMark } from '../../../schemas';
import { DEFAULT_CONNECT_NULLS_DASH_PATTERN } from '../../../schemas';
import type { CompiledPathCurve, CompiledPathMark, CompiledPathSegment, SmoothPathCurve } from '../../compile';
import { evaluateMarkPaint } from '../../compile';
import { runWithDiagnosticRowIndex } from '../../diagnostics';
import { buildSeriesPathMeta, formatIdentifierSlug } from '../../provenance';
import { appendReturnPathSteps, pathCommandsToSteps } from '../path-commands';
import type { CoreMarkLoweringContext, PlotLocationCollector } from '../types';
import {
  applyPathChannelDeliveries,
  attachMarkLayer,
  buildGeometryMarkLabels,
  buildMarkInheritedMeta,
  createStaticPathApplier,
  DEFAULT_FILL,
  LINE_STROKE_WIDTH,
  mergeDatumEffectiveMeta,
} from './shared';

const DEFAULT_NULL_CONNECTION_STYLE = { dashPattern: [...DEFAULT_CONNECT_NULLS_DASH_PATTERN] };
const ZERO_OFFSET: Vector2 = [0, 0];

const buildPathMarkOptions = (mark: IRPlotPathMark): Partial<Pick<IRPath, 'marks' | 'arrow'>> => ({
  ...(mark.properties?.marks === undefined ? {} : { marks: mark.properties.marks }),
  ...(mark.properties?.arrow === undefined ? {} : { arrow: mark.properties.arrow }),
});

const smoothCurveToSteps = (curve: SmoothPathCurve): Array<IRStep> => {
  const steps: Array<IRStep> = [
    { type: 'step', kind: 'move', to: [curve.start[0], curve.start[1]] },
    {
      type: 'step',
      kind: 'smooth',
      points: curve.points.map((pt): Position => [pt[0], pt[1]]),
      tension: curve.tension,
    },
  ];
  if (curve.closed) steps.push({ type: 'step', kind: 'cycle' });
  return steps;
};

/** 将纯领域 `CompiledPathCurve` 忠实下沉为 Core `IRStep[]`（保留 `catmullRom` 原生 `smooth` 步骤结构） */
export const compiledPathCurveToSteps = (curve: CompiledPathCurve): Array<IRStep> | null => {
  switch (curve.kind) {
    case 'commands':
      return pathCommandsToSteps(
        curve.commands,
        curve.standaloneFullArc === undefined ? undefined : { standaloneFullArc: curve.standaloneFullArc },
      );
    case 'smooth':
      return smoothCurveToSteps(curve);
    case 'smoothClosure': {
      const topSteps = smoothCurveToSteps(curve.top);
      if (curve.bottom.kind === 'point') {
        return [
          ...topSteps,
          { type: 'step', kind: 'line', to: [curve.bottom.position[0], curve.bottom.position[1]] },
          { type: 'step', kind: 'cycle' },
        ];
      }
      const bottomSteps =
        curve.bottom.kind === 'smooth'
          ? smoothCurveToSteps(curve.bottom)
          : pathCommandsToSteps(curve.bottom.commands, { standaloneFullArc: false });
      return bottomSteps === null ? null : appendReturnPathSteps(topSteps, bottomSteps);
    }
  }
};

/** 通道描边生效后，仅覆盖跨缺值连接段 */
const applyNullConnectionStyle = (path: IRPath, segment: CompiledPathSegment, mark: IRPlotPathMark): IRPath => {
  if (!segment.bridgesNulls) return path;
  const connectNulls = mark.properties?.connectNulls;
  const overrides = typeof connectNulls === 'object' ? connectNulls : DEFAULT_NULL_CONNECTION_STYLE;
  return {
    ...path,
    style: mergeGraphicStyle(path.style, DEFAULT_NULL_CONNECTION_STYLE, overrides),
  };
};

const recordPathSeriesEndpoints = (
  collector: PlotLocationCollector,
  path: IRPath,
  pathMeta: JsonObject,
  offset: Vector2,
): void => {
  const markIndex = pathMeta.markIndex;
  const series = pathMeta.series;
  if (typeof markIndex !== 'number' || !Number.isInteger(markIndex)) return;
  if (typeof series !== 'string' && typeof series !== 'number') return;

  for (const step of path.children) {
    if (!('to' in step) || !Array.isArray(step.to)) continue;
    const [x, y] = step.to;
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) continue;
    collector.recordPathSeriesEndpoint({
      position: [x + offset[0], y + offset[1]],
      meta: pathMeta,
      markIndex,
    });
  }
};

const registerPathAnchorCoordinates = (
  compiled: CompiledPathMark,
  ctx: CoreMarkLoweringContext | undefined,
): Array<IRCoordinate> => {
  const { mark, anchorPoints } = compiled;
  if (mark.anchorId === undefined || ctx?.anchors === undefined || anchorPoints.length === 0) return [];

  const coordinates: Array<IRCoordinate> = [];
  for (const pointEntry of anchorPoints) {
    const owner = {
      kind: 'row' as const,
      markType: mark.type,
      markId: mark.id,
      markIndex: ctx.markIndex,
      transformedIndex: pointEntry.transformedIndex,
    };
    const identity = ctx.anchors.identify(
      mark.anchorId,
      { kind: 'row', row: pointEntry.row, transformedIndex: pointEntry.transformedIndex },
      owner,
    );
    coordinates.push(ctx.anchors.coordinate(identity.id, [pointEntry.position[0], pointEntry.position[1]], owner));
    ctx.targets?.register(identity, owner, 'coordinate');
  }
  return coordinates;
};

/** 将已编译的路径图元下沉为 Core IR 图层 Scope，注册坐标锚点并正向推送系列端点与非空路径作用域事实 */
export const lowerCompiledPathMark = (
  compiled: CompiledPathMark,
  channels: MarkChannels,
  ctx: CoreMarkLoweringContext | undefined,
): IRChild | null => {
  const { mark, hasConnectNullsStyle } = compiled;
  const markProvenance = ctx?.provenance;
  const deliveries = ctx?.deliveries;
  const diagnostics = ctx?.diagnostics;
  const locationCollector = ctx?.locationCollector;
  const offset = ctx?.offset ?? ZERO_OFFSET;
  const markLayerMeta = locationCollector !== undefined ? buildMarkInheritedMeta(mark, ctx) : undefined;

  const colorOf = getChannelValueEvaluator(channels, 'color');
  const authoredColor = mark.properties?.color;
  const defaultColor = authoredColor ?? channels.defaultColor;
  const staticStroke = mark.properties?.stroke ?? defaultColor ?? DEFAULT_FILL;
  const staticFill = mark.properties?.fill;
  const staticPathApplier = createStaticPathApplier(mark);

  const assertConnectNullsUnfilled = (fill: IRPaintValue | undefined): void => {
    if (hasConnectNullsStyle && fill !== undefined && fill !== 'none') {
      throw new RetikzPlotError('plot: connectNulls stroke configuration requires an open unfilled path');
    }
  };

  let layer: IRScope | null = null;
  const renderedSeries = new Set<string | number>();

  if (compiled.mode === 'series') {
    const plotId = markProvenance?.context.plotId;
    const scopes: Array<IRScope> = [];

    for (const group of compiled.seriesGroups) {
      const baseId = plotId === undefined ? undefined : `${plotId}.series.${formatIdentifierSlug(group.series)}`;
      const seriesMeta =
        markProvenance !== undefined
          ? buildSeriesPathMeta(mark.type, markProvenance.markIndex, group.series)
          : undefined;
      const inheritedSeriesMeta =
        markLayerMeta !== undefined ? mergeDatumEffectiveMeta(markLayerMeta, seriesMeta, ctx?.scopeContext) : undefined;

      const paths: Array<IRPath> = [];
      for (let index = 0; index < group.segments.length; index += 1) {
        const segment = group.segments[index];
        const steps = compiledPathCurveToSteps(segment.curve);
        if (steps === null) continue;
        const row = segment.rows[0] ?? {};
        const rowIndex = segment.representativeRowIndex;

        const buildSegmentPath = (): IRPath => {
          const label = buildGeometryMarkLabels(mark.properties?.label, {
            mark,
            row,
            labelResolver: channels.labelTexts?.[0],
            encodings: mark.encodings.label,
            channels,
            deliveries,
          });
          const fill = evaluateMarkPaint(mark, channels, 'fill', segment.rows, undefined);
          assertConnectNullsUnfilled(fill);
          const stroke =
            evaluateMarkPaint(
              mark,
              channels,
              'stroke',
              segment.rows,
              () => colorOf?.(segment.rows[0]) ?? authoredColor ?? DEFAULT_FILL,
            ) ?? DEFAULT_FILL;
          const path: IRPath = {
            type: 'path',
            ...buildPathMarkOptions(mark),
            style: { stroke, ...(fill !== undefined ? { fill } : {}) },
            ...(label !== undefined ? { label } : {}),
            children: steps,
          };
          staticPathApplier?.(path);
          applyPathChannelDeliveries(path, mark, row, deliveries);
          return path;
        };

        const delivered =
          rowIndex !== undefined && diagnostics !== undefined
            ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildSegmentPath)
            : buildSegmentPath();
        if (baseId !== undefined && group.segments.length > 1) {
          delivered.id = `${baseId}.segment.${index + 1}`;
        }
        const finalPath = applyNullConnectionStyle(delivered, segment, mark);
        paths.push(finalPath);

        if (locationCollector !== undefined && inheritedSeriesMeta !== undefined) {
          recordPathSeriesEndpoints(
            locationCollector,
            finalPath,
            mergeDatumEffectiveMeta(inheritedSeriesMeta, finalPath.meta, ctx?.scopeContext),
            offset,
          );
        }
      }

      if (paths.length === 0) continue;
      if (markProvenance !== undefined) renderedSeries.add(group.series);

      scopes.push({
        type: 'scope',
        ...(baseId !== undefined ? { id: baseId } : {}),
        ...(seriesMeta !== undefined ? { meta: seriesMeta } : {}),
        children: paths,
      });
    }

    if (scopes.length > 0) {
      layer = {
        type: 'scope',
        children: scopes,
        defaults: {
          path: {
            style: { strokeWidth: LINE_STROKE_WIDTH },
          },
        },
      };
    }
  } else {
    const deliveredPaths: Array<IRPath> = [];
    for (const segment of compiled.segments) {
      const steps = compiledPathCurveToSteps(segment.curve);
      if (steps === null) continue;
      const row = segment.rows[0] ?? {};
      const rowIndex = segment.representativeRowIndex;

      const buildDelivered = (): IRPath => {
        const fill = evaluateMarkPaint(mark, channels, 'fill', segment.rows);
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
            stroke: evaluateMarkPaint(
              mark,
              channels,
              'stroke',
              segment.rows,
              () => colorOf?.(row) ?? defaultColor ?? DEFAULT_FILL,
            ),
          },
          ...(label !== undefined ? { label } : {}),
          children: steps,
        };
        staticPathApplier?.(path);
        applyPathChannelDeliveries(path, mark, row, deliveries);
        return path;
      };

      const delivered =
        rowIndex !== undefined && diagnostics !== undefined
          ? runWithDiagnosticRowIndex(diagnostics, rowIndex, buildDelivered)
          : buildDelivered();
      const finalPath = applyNullConnectionStyle(delivered, segment, mark);
      deliveredPaths.push(finalPath);

      if (locationCollector !== undefined && markLayerMeta !== undefined) {
        recordPathSeriesEndpoints(
          locationCollector,
          finalPath,
          mergeDatumEffectiveMeta(markLayerMeta, finalPath.meta, ctx?.scopeContext),
          offset,
        );
      }
    }

    if (deliveredPaths.length > 0) {
      layer = {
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
    }
  }

  if (layer === null) return null;

  if (locationCollector !== undefined && ctx?.markDataView !== undefined && ctx.frame !== undefined) {
    locationCollector.recordPathScope({
      markDataView: ctx.markDataView,
      frame: ctx.frame,
      ...(ctx.coordinateProjection !== undefined ? { projection: ctx.coordinateProjection } : {}),
      offset,
      ...(ctx.scopeContext !== undefined ? { scopeContext: ctx.scopeContext } : {}),
      // 仅显式声明 `encodings.series` 时启用 renderedSeries 过滤，不误伤仅按 color 分组的路径
      ...(markProvenance !== undefined && mark.encodings.series !== undefined ? { renderedSeries } : {}),
    });
  }

  const coordinates = registerPathAnchorCoordinates(compiled, ctx);
  const anchoredLayer = coordinates.length === 0 ? layer : { ...layer, children: [...coordinates, ...layer.children] };

  return attachMarkLayer(anchoredLayer, mark, ctx);
};
