import type { CssColorValue } from '@retikz/core';
import { categoricalColorAt } from '@retikz/core';
import type { IRDataTransform } from '@retikz/data';
import { BuiltinDataTransform } from '@retikz/data';
import type { JsonObject, NonEmptyReadonlyArray } from '@retikz/foundation';
import type { IRPlotMark } from '@retikz/plot';
import { PlotMark } from '@retikz/plot';

import type { ChartMarkDefinition } from '../../_chart/contract';
import { defineChartMark } from '../../_chart/contract';
import { chartRecipeId } from '../../_chart/resolve';
import { mergeMarkProperties, requireChartField, resolvePointMark } from '../_shared';
import { PointChartType } from '../constants';
import type { IRRegressionChartProperties, IRRegressionMark } from './schema';
import { RegressionChartMarkSchema, RegressionTrendCurveSchema } from './schema';

const DEFAULT_SHOW_POINTS = RegressionChartMarkSchema.shape.showPoints.unwrap().parse(undefined);

const DEFAULT_TREND_CURVE = RegressionTrendCurveSchema.parse(undefined);

const trendXField = chartRecipeId(PointChartType.Regression, 'trend.x');

const trendYField = chartRecipeId(PointChartType.Regression, 'trend.y');

type RegressionSeriesMapping = Readonly<{
  field: string;
  scale: string;
}>;

const seriesMappingOf = (encodings: JsonObject): RegressionSeriesMapping | undefined => {
  if (!Object.hasOwn(encodings, 'series')) return undefined;

  const value = encodings.series;
  const fallbackScale = chartRecipeId(PointChartType.Regression, 'scale.series');
  if (typeof value === 'string') return { field: value, scale: fallbackScale };

  const mapping = value as JsonObject;

  return {
    field: mapping.field as string,
    scale: typeof mapping.scale === 'string' ? mapping.scale : fallbackScale,
  };
};

const regressionPropertiesOf = (
  inherited: IRRegressionChartProperties,
  explicit: IRRegressionChartProperties = {},
): IRRegressionChartProperties => {
  const properties: IRRegressionChartProperties = { ...inherited, ...explicit };
  if (inherited.point !== undefined || explicit.point !== undefined) {
    properties.point = mergeMarkProperties(inherited.point, explicit.point);
  }

  if (inherited.trend !== undefined || explicit.trend !== undefined) {
    properties.trend = mergeMarkProperties(inherited.trend, explicit.trend);
  }

  return properties;
};

const constantPathPropertiesOf = (trend: NonNullable<IRRegressionChartProperties['trend']>): JsonObject => {
  const result: JsonObject = {};

  for (const name of [
    'strokeWidth',
    'opacity',
    'lineCap',
    'lineJoin',
    'zIndex',
    'dashPattern',
    'dashOffset',
    'shadow',
    'blendMode',
  ] as const) {
    if (trend[name] !== undefined) result[name] = trend[name];
  }

  return result;
};

/** 将回归图语义图元展开为可选观测点、主拟合趋势线与额外拟合趋势线 Plot mark 序列 */
export const resolveRegressionMarkGroup = (
  encodings: JsonObject,
  properties: IRRegressionChartProperties,
  options?: Readonly<{
    showPoints?: boolean;
    palette?: NonEmptyReadonlyArray<CssColorValue>;
  }>,
): readonly [IRPlotMark, ...Array<IRPlotMark>] => {
  const showPoints = options?.showPoints;
  const palette = options?.palette;
  const x = requireChartField(encodings, 'x', ['recipe', 'encodings', 'x']);
  const y = requireChartField(encodings, 'y', ['recipe', 'encodings', 'y']);
  const series = seriesMappingOf(encodings);
  const pointProperties: JsonObject = {
    ...(properties.autoPadding === undefined ? {} : { autoPadding: properties.autoPadding }),
    ...(properties.point ?? {}),
  };
  const pointEncodings: JsonObject = { x, y };

  if (series !== undefined) {
    delete pointProperties.color;
    delete pointProperties.fill;
    pointEncodings.color = { field: series.field, scale: series.scale };
  }

  // 在共享数据上创建一条 mark 局部趋势线，仅额外趋势显式指定 stroke 时覆盖系列颜色
  const createTrend = (settings: IRRegressionChartProperties, explicitStroke = false): IRPlotMark => {
    const smooth: IRDataTransform = {
      kind: BuiltinDataTransform.Smooth,
      params: {
        x,
        y,
        ...(series === undefined ? {} : { groupBy: [series.field] }),
        ...(settings.method === undefined ? {} : { method: settings.method }),
        ...(settings.sampleCount === undefined ? {} : { sampleCount: settings.sampleCount }),
        ...(settings.extent === undefined ? {} : { extent: settings.extent }),
        xAs: trendXField,
        yAs: trendYField,
      },
    };
    const trend = settings.trend ?? {};
    const trendStroke =
      trend.stroke !== undefined
        ? trend.stroke
        : series === undefined && palette !== undefined && palette.length > 0
          ? categoricalColorAt(palette, 1)
          : undefined;
    const path: IRPlotMark = {
      type: PlotMark.Path,
      transforms: [{ operation: smooth }],
      encodings: {
        position: { x: { field: trendXField }, y: { field: trendYField } },
        order: trendXField,
        ...(series === undefined ? {} : { series: series.field }),
        ...(series === undefined || explicitStroke ? {} : { stroke: { field: series.field, scale: series.scale } }),
      },
      properties: {
        closed: false,
        curve: trend.curve ?? DEFAULT_TREND_CURVE,
        ...constantPathPropertiesOf(trend),
        ...(trendStroke === undefined ? {} : { stroke: trendStroke }),
      },
    };

    return path;
  };

  const point = showPoints ? resolvePointMark(pointEncodings, pointProperties) : undefined;
  const trends: [IRPlotMark, ...Array<IRPlotMark>] = [
    createTrend(properties),
    ...(properties.extraMethods ?? []).map(extra =>
      createTrend(
        {
          ...properties,
          ...extra,
          trend: mergeMarkProperties(properties.trend, extra.trend),
        },
        extra.trend?.stroke !== undefined,
      ),
    ),
  ];

  return point === undefined ? trends : [point, ...trends];
};

/** 回归标记的作者定义 */
export const regressionMarkDefinition: ChartMarkDefinition = defineChartMark({
  kind: PointChartType.Regression,
  schema: RegressionChartMarkSchema,
  resolve: context => {
    const source = context.source as IRRegressionMark;
    const encodings: JsonObject = { ...context.inherited.encodings, ...(source.encodings ?? {}) };
    return {
      marks: resolveRegressionMarkGroup(
        encodings,
        regressionPropertiesOf(context.inherited.properties, source.properties),
        {
          showPoints: source.showPoints ?? DEFAULT_SHOW_POINTS,
          ...(context.palette === undefined ? {} : { palette: context.palette }),
        },
      ),
    };
  },
});
