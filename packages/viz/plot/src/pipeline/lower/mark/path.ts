import type { IRPaintValue, IRPath, IRStep } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import type { Position } from '@retikz/math';

import { RetikzPlotError } from '../../../error';
import type { IRPlotPathMark } from '../../../schemas';
import { DEFAULT_CONNECT_NULLS_DASH_PATTERN, PlotMark } from '../../../schemas';
import type { CompiledPathCurve, SmoothPathCurve } from '../../compile';
import { appendReturnPathSteps, pathCommandsToSteps } from '../path-commands';
import { applyBuiltinPathChannels, selectActiveBuiltinPathWriters } from './builtin-channels';
import type { MarkLowerEmittedEntry, ReplaceMarkLowerDefinition } from './contract';
import { defineMarkLower } from './contract';
import { buildGeometryMarkLabels, DEFAULT_FILL, LINE_STROKE_WIDTH, makeStaticPathApplier } from './shared';

const DEFAULT_NULL_CONNECTION_STYLE = { dashPattern: [...DEFAULT_CONNECT_NULLS_DASH_PATTERN] };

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
    case 'smoothBaseline': {
      const topSteps = smoothCurveToSteps(curve.top);
      if (Array.isArray(curve.bottom)) {
        return [...topSteps, { type: 'step', kind: 'line', to: curve.bottom }, { type: 'step', kind: 'cycle' }];
      }
      const bottomSteps = smoothCurveToSteps(curve.bottom);
      return appendReturnPathSteps(topSteps, bottomSteps);
    }
  }
};

/** 通道描边生效后，仅覆盖跨缺值连接段 */
const applyNullConnectionStyle = (
  path: IRPath,
  bridgesNulls: boolean | undefined,
  connectNulls: NonNullable<IRPlotPathMark['properties']>['connectNulls'],
): IRPath => {
  if (!bridgesNulls) return path;
  const overrides = typeof connectNulls === 'object' ? connectNulls : DEFAULT_NULL_CONNECTION_STYLE;
  return {
    ...path,
    style: mergeGraphicStyle(path.style, DEFAULT_NULL_CONNECTION_STYLE, overrides),
  };
};

/** 内置路径图元（`'path'`）一等公民下沉定义（与外部 `replace` 定义共用同一结构化输出协议） */
export const pathMarkLowerDefinition: ReplaceMarkLowerDefinition<typeof PlotMark.Path> = defineMarkLower({
  name: PlotMark.Path,
  mode: 'replace',
  mark: PlotMark.Path,
  lower: ctx => {
    const { mark, compiled } = ctx;
    const { hasConnectNullsStyle, mode, segments } = compiled;
    if (segments.length === 0) return null;

    const authoredColor = mark.properties?.color;
    const defaultColor = authoredColor ?? ctx.defaultColor;
    const staticStroke = mark.properties?.stroke ?? defaultColor ?? DEFAULT_FILL;
    const staticFill = mark.properties?.fill;
    const staticPathApplier = makeStaticPathApplier(mark);
    const activePathWriters = selectActiveBuiltinPathWriters(mark);
    const readSegmentPaint = ctx.readSegmentPaint;
    const isSeriesMode = mode === 'series';

    const assertConnectNullsUnfilled = (fill: IRPaintValue | undefined): void => {
      if (hasConnectNullsStyle && fill !== undefined && fill !== 'none') {
        throw new RetikzPlotError(
          'plot: connectNulls stroke configuration requires an open unfilled path (not closed, encodings.baseline, or filled); use boolean connectNulls instead',
        );
      }
    };

    const buildSegmentEntry = (
      segmentIndex: number,
      strokeFallback: () => IRPaintValue | undefined,
    ): MarkLowerEmittedEntry => {
      const segment = segments[segmentIndex];
      const fill = readSegmentPaint?.(segmentIndex, 'fill');
      assertConnectNullsUnfilled(fill);

      const builtLabels = buildGeometryMarkLabels(mark.properties?.label, segmentIndex, ctx);
      const evaluatedStroke = readSegmentPaint?.(segmentIndex, 'stroke', strokeFallback);
      const stroke = isSeriesMode ? (evaluatedStroke ?? DEFAULT_FILL) : evaluatedStroke;
      const path: IRPath = {
        type: 'path',
        ...(mark.properties?.marks === undefined ? {} : { marks: mark.properties.marks }),
        ...(mark.properties?.arrow === undefined ? {} : { arrow: mark.properties.arrow }),
        style: { ...(fill === undefined ? {} : { fill }), stroke },
        ...(builtLabels !== undefined ? { label: builtLabels.value } : {}),
        children: [...segment.steps],
      };
      staticPathApplier?.(path);
      applyBuiltinPathChannels(path, segmentIndex, ctx, activePathWriters);
      const finalPath = applyNullConnectionStyle(path, segment.bridgesNulls, mark.properties?.connectNulls);

      return {
        itemIndex: segmentIndex,
        children: finalPath,
        ...(builtLabels === undefined ? {} : { labels: builtLabels.labels }),
        ...(segment.series === undefined ? {} : { series: segment.series }),
      };
    };

    if (isSeriesMode) {
      const grouped = new Map<string | number, Array<MarkLowerEmittedEntry>>();
      for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
        const series = segments[segmentIndex].series;
        if (series === undefined) continue;
        const entry = buildSegmentEntry(
          segmentIndex,
          () =>
            (ctx.readItemChannel(segmentIndex, 'color') as IRPaintValue | undefined) ?? authoredColor ?? DEFAULT_FILL,
        );
        const bucket = grouped.get(series);
        if (bucket) bucket.push(entry);
        else grouped.set(series, [entry]);
      }

      if (grouped.size === 0) return null;

      return {
        defaults: { path: { style: { strokeWidth: LINE_STROKE_WIDTH } } },
        groups: [...grouped].map(([series, entries]) => ({ series, entries })),
      };
    }

    const entries: Array<MarkLowerEmittedEntry> = [];
    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
      entries.push(
        buildSegmentEntry(
          segmentIndex,
          () =>
            (ctx.readItemChannel(segmentIndex, 'color') as IRPaintValue | undefined) ?? defaultColor ?? DEFAULT_FILL,
        ),
      );
    }

    if (entries.length === 0) return null;

    return {
      defaults: {
        path: {
          style: {
            ...(staticFill !== undefined ? { fill: staticFill } : {}),
            stroke: staticStroke,
            strokeWidth: LINE_STROKE_WIDTH,
          },
        },
      },
      entries,
    };
  },
});
