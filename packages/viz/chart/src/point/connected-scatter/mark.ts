import type { CssColorValue } from '@retikz/core';
import { categoricalColorAt } from '@retikz/core';
import type { JsonObject, NonEmptyReadonlyArray } from '@retikz/foundation';
import type { IRPlotMark, IRPlotPathMark } from '@retikz/plot';
import { PlotMark } from '@retikz/plot';

import type { ChartMarkDefinition } from '../../_chart/contract';
import { defineChartMark } from '../../_chart/contract';
import { chartRecipeId } from '../../_chart/resolve';
import { mergeMarkProperties, requireChartField, resolvePointMark } from '../_shared';
import { PointChartType } from '../constants';
import type { IRConnectedScatterChartProperties, IRConnectedScatterMark } from './schema';
import { ConnectedScatterChartMarkSchema, ConnectedScatterChartPropertiesSchema } from './schema';

const DEFAULT_COLOR_MODE = ConnectedScatterChartPropertiesSchema.shape.colorMode.unwrap().parse(undefined);

/** 按连接散点图属性契约确定序列与图元的配色分组 */
export const getConnectedScatterColorMode = (properties: IRConnectedScatterChartProperties | undefined) =>
  properties?.colorMode ?? DEFAULT_COLOR_MODE;

const seriesScaleName = chartRecipeId(PointChartType.ConnectedScatter, 'scale.series');

const seriesOf = (
  encodings: JsonObject,
): Readonly<{ field: string; scale: string; pointScale: string; pathScale: string }> | undefined => {
  if (!Object.hasOwn(encodings, 'series')) return undefined;

  const value = encodings.series;
  if (typeof value === 'string') {
    return {
      field: value,
      scale: seriesScaleName,
      pointScale: `${seriesScaleName}.point`,
      pathScale: `${seriesScaleName}.path`,
    };
  }

  const mapping = value as JsonObject;
  const scale = typeof mapping.scale === 'string' ? mapping.scale : seriesScaleName;

  return {
    field: mapping.field as string,
    scale,
    pointScale: typeof mapping.pointScale === 'string' ? mapping.pointScale : `${scale}.point`,
    pathScale: typeof mapping.pathScale === 'string' ? mapping.pathScale : `${scale}.path`,
  };
};

const pathPropertiesOf = (properties: IRConnectedScatterChartProperties): JsonObject => {
  const source = properties.path ?? {};
  const result: JsonObject = {};

  for (const name of [
    'strokeWidth',
    'lineCap',
    'lineJoin',
    'dashPattern',
    'dashOffset',
    'shadow',
    'blendMode',
  ] as const) {
    if (source[name] !== undefined) result[name] = source[name];
  }

  const mergedOpacity =
    getConnectedScatterColorMode(properties) === 'muted'
      ? mergeMarkProperties({ opacity: { stroke: 0.6 } }, source).opacity
      : source.opacity;
  if (mergedOpacity !== undefined) result.opacity = mergedOpacity;

  if (source.connectNulls !== undefined) result.connectNulls = source.connectNulls;
  if (source.curve !== undefined) result.curve = source.curve;

  return result;
};

/** 将连接散点图语义图元展开为开放路径与观测点两个 Plot mark */
export const resolveConnectedScatterMarkGroup = (
  encodings: JsonObject,
  properties: IRConnectedScatterChartProperties,
  palette?: NonEmptyReadonlyArray<CssColorValue>,
): readonly [IRPlotMark, IRPlotMark] => {
  const x = requireChartField(encodings, 'x', ['recipe', 'encodings', 'x']);
  const y = requireChartField(encodings, 'y', ['recipe', 'encodings', 'y']);
  const order = requireChartField(encodings, 'order', ['recipe', 'encodings', 'order']);
  const series = seriesOf(encodings);

  const pointEncodings: JsonObject = { x, y };
  const pointProperties: JsonObject = {
    ...(properties.autoPadding === undefined ? {} : { autoPadding: properties.autoPadding }),
    ...(properties.point ?? {}),
  };
  const separateColors = getConnectedScatterColorMode(properties) === 'mark';
  const pathBindings: IRPlotPathMark['encodings'] = {
    position: { x: { field: x }, y: { field: y } },
    order,
    ...(series === undefined ? {} : { series: series.field }),
  };
  const pathProperties: JsonObject = { closed: false, ...pathPropertiesOf(properties) };
  const path: IRPlotMark = {
    type: PlotMark.Path,
    encodings: pathBindings,
    properties: pathProperties,
  };
  if (series === undefined) {
    if (properties.path?.stroke !== undefined) pathProperties.stroke = properties.path.stroke;
    else if (separateColors && palette !== undefined && palette.length > 0)
      pathProperties.stroke = categoricalColorAt(palette, 1);
  } else {
    if (separateColors) {
      pointEncodings.color = { field: series.field, scale: series.pointScale };
      if (!Object.hasOwn(pointProperties, 'fill') && Object.hasOwn(pointProperties, 'color'))
        pointProperties.fill = pointProperties.color;
    } else if (!Object.hasOwn(pointProperties, 'color') && !Object.hasOwn(pointProperties, 'fill')) {
      pointEncodings.color = { field: series.field, scale: series.scale };
    }

    if (properties.path?.stroke === undefined)
      pathBindings.stroke = { field: series.field, scale: separateColors ? series.pathScale : series.scale };
    else pathProperties.stroke = properties.path.stroke;
  }

  const point = resolvePointMark(pointEncodings, pointProperties);

  return [path, point];
};

const mergedPropertiesOf = (
  inherited: IRConnectedScatterChartProperties,
  explicit: IRConnectedScatterChartProperties = {},
): IRConnectedScatterChartProperties => ({
  ...inherited,
  ...explicit,
  ...(inherited.point !== undefined || explicit.point !== undefined
    ? { point: mergeMarkProperties(inherited.point, explicit.point) }
    : {}),
  ...(inherited.path !== undefined || explicit.path !== undefined
    ? { path: mergeMarkProperties(inherited.path, explicit.path) }
    : {}),
});

/** 连接散点标记的作者定义 */
export const connectedScatterMarkDefinition: ChartMarkDefinition = defineChartMark({
  kind: PointChartType.ConnectedScatter,
  schema: ConnectedScatterChartMarkSchema,
  resolve: context => {
    const source = context.source as IRConnectedScatterMark;
    return {
      marks: resolveConnectedScatterMarkGroup(
        { ...context.inherited.encodings, ...(source.encodings ?? {}) },
        mergedPropertiesOf(context.inherited.properties, source.properties),
        context.palette,
      ),
    };
  },
});
