import { BuiltinDataScale } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { IRPlotGuide } from '@retikz/plot';
import { PlotGuide } from '@retikz/plot';

import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type { ChartRecipeDefinition, ChartRecipeResolveContext } from '../../_chart/contract';
import type { ChartEncodingFieldConsumer } from '../../_chart/resolve';
import {
  chartAxisGuidesOf,
  chartCartesian2DOf,
  chartRecipeId,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import { pointPositionFieldConsumersOf, resolvePointScaleDefaults } from '../_shared';
import { PointChartType } from '../constants';
import { rangedDotMarkDefinition, resolveRangedDotMarkGroup } from './mark';
import type { IRRangedDotChart } from './schema';
import { RangedDotChartSchema } from './schema';

/** Ranged Dot exact schema、调度与消费检查共用的 encoding 顺序 */
const rangedDotChartEncodingSlots = ['category', 'start', 'end', 'color', 'row', 'column', 'facet'] as const;

const markPropertySlots = ['point', 'startPoint', 'endPoint', 'range'] as const;

const propertySlots = [...markPropertySlots, 'domainPadding', 'autoPadding'] as const;

const xScaleName = chartRecipeId(PointChartType.RangedDot, 'scale.x');

const yScaleName = chartRecipeId(PointChartType.RangedDot, 'scale.y');

const colorScaleName = chartRecipeId(PointChartType.RangedDot, 'scale.color');

const [xConsumer, yConsumer] = pointPositionFieldConsumersOf(PointChartType.RangedDot);

type RangedDotEncodingSlot = (typeof rangedDotChartEncodingSlots)[number];

const fieldConsumers: ReadonlyArray<ChartEncodingFieldConsumer<RangedDotEncodingSlot>> = [
  {
    ...yConsumer,
    slot: 'category',
    scale: {
      family: 'position',
      positionRole: 'y',
      recipeFallback: { name: yScaleName, type: BuiltinDataScale.Point },
    },
  },
  {
    ...xConsumer,
    slot: 'start',
    scale: {
      family: 'position',
      positionRole: 'x',
      recipeFallback: { name: xScaleName, type: BuiltinDataScale.Linear },
    },
  },
  {
    ...xConsumer,
    slot: 'end',
    scale: {
      family: 'position',
      positionRole: 'x',
      recipeFallback: { name: xScaleName, type: BuiltinDataScale.Linear },
    },
  },
  {
    slot: 'color',
    scale: {
      family: 'channel',
      type: BuiltinDataScale.Ordinal,
      recipeFallback: { name: colorScaleName, type: BuiltinDataScale.Ordinal },
    },
  },
];

const withColorFallback = (encodings: JsonObject): JsonObject => {
  if (!Object.hasOwn(encodings, 'color')) return encodings;

  const value = encodings.color;
  if (typeof value === 'string') return { ...encodings, color: { field: value, scale: colorScaleName } };

  const mapping = value as JsonObject;

  return typeof mapping.scale === 'string' ? encodings : { ...encodings, color: { ...mapping, scale: colorScaleName } };
};

/** Ranged Dot Chart 内建 recipe Definition */
export const rangedDotChartDefinition: ChartRecipeDefinition<IRRangedDotChart> = defineChartRecipe({
  family: ChartType.Point,
  chartType: PointChartType.RangedDot,
  encodingSlots: rangedDotChartEncodingSlots,
  schema: RangedDotChartSchema,
  consumes: { encodings: rangedDotChartEncodingSlots, properties: propertySlots },
  marks: [
    {
      definition: rangedDotMarkDefinition,
      inherit: { encodings: ['category', 'start', 'end', 'color'], properties: [...markPropertySlots, 'autoPadding'] },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(context, rangedDotChartEncodingSlots, fieldConsumers);
    const encodings = withColorFallback(resolution.encodings);
    const spatial = chartSpatialResolutionOf(PointChartType.RangedDot, {
      row: context.encodings.row,
      column: context.encodings.column,
      facet: context.encodings.facet,
    });

    return { ...resolution, encodings, ...(spatial === undefined ? {} : { spatial }) };
  },
  resolve: (context: ChartRecipeResolveContext) => {
    const slots = chartSlotsOf(context);
    const hasColor = Object.hasOwn(slots.encodings, 'color');
    const cartesian = chartCartesian2DOf(PointChartType.RangedDot);
    const scales = [
      { value: cartesian.scales[0], replaceable: true },
      { value: { type: BuiltinDataScale.Point, name: yScaleName }, replaceable: true },
      ...(hasColor ? [{ value: { type: BuiltinDataScale.Ordinal, name: colorScaleName }, replaceable: true }] : []),
    ];
    const guides: Array<IRPlotGuide> = [
      ...chartAxisGuidesOf(),
      ...(hasColor ? [{ type: PlotGuide.Legend, channel: 'color' } as const] : []),
    ];

    return {
      scaffold: {
        scales,
        spatial: { coordinate: cartesian.coordinate, replaceable: true },
        guides: { value: guides, replaceable: true },
      },
      semanticMarks: [
        { kind: PointChartType.RangedDot, plotMarks: resolveRangedDotMarkGroup(slots.encodings, slots.properties) },
      ],
    };
  },
  resolveScaleDefaults: resolvePointScaleDefaults,
  resolveGuideDefaults: resolveChartGuideDefaults,
});
