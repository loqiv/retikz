import {
  ChartPresentationSchema,
  ChartDefaultsSchema,
  ChartLayoutSchema,
  ChartPlotExtensionSchema,
} from '@retikz/chart';
import {
  LineChartSchema,
  SlopeChartSchema,
  SlopeChartRecipeSchema,
  SlopeChartEncodingsSchema,
  SlopeChartPropertiesSchema,
  SlopeChartMarkSchema,
  SlopeMarkEncodingsSchema,
  SlopePointPropertiesSchema,
  SlopePathPropertiesSchema,
  SlopeLabelPropertiesSchema,
  LineChartRecipeSchema,
  LineChartEncodingsSchema,
  LineChartPropertiesSchema,
  LineChartMarkSchema,
  LinePointPropertiesSchema,
  LinePathPropertiesSchema,
  LineMarkEncodingsSchema,
} from '@retikz/chart/line';
import {
  ScatterPositionScaleBindingSchema,
  ScatterColorScaleBindingSchema,
  BubbleChartSchema,
  BubbleChartRecipeSchema,
  BubbleChartEncodingsSchema,
  BubbleChartPropertiesSchema,
  BubbleChartMarkSchema,
  BubblePositionScaleBindingSchema,
  BubbleColorScaleBindingSchema,
  BubbleXEncodingSchema,
  BubbleYEncodingSchema,
  BubbleColorEncodingSchema,
  BubbleSizeEncodingSchema,
  BubbleOpacityEncodingSchema,
  BubbleShapeEncodingSchema,
  ConnectedScatterChartSchema,
  ConnectedScatterChartRecipeSchema,
  ConnectedScatterChartEncodingsSchema,
  ConnectedScatterChartPropertiesSchema,
  ConnectedScatterChartMarkSchema,
  ConnectedScatterPointPropertiesSchema,
  ConnectedScatterPathPropertiesSchema,
  ConnectedScatterMarkEncodingsSchema,
  RangedDotChartSchema,
  RangedDotChartRecipeSchema,
  RangedDotChartEncodingsSchema,
  RangedDotChartPropertiesSchema,
  RangedDotChartMarkSchema,
  RangedDotPointPropertiesSchema,
  RangedDotRangePropertiesSchema,
  RangedDotMarkEncodingsSchema,
  RangedDotCategoryEncodingSchema,
  RangedDotStartEncodingSchema,
  RangedDotEndEncodingSchema,
  RangedDotColorEncodingSchema,
  RegressionChartSchema,
  RegressionChartRecipeSchema,
  RegressionChartEncodingsSchema,
  RegressionChartPropertiesSchema,
  RegressionChartMarkSchema,
  RegressionPointPropertiesSchema,
  RegressionTrendPropertiesSchema,
  RegressionExtraMethodSchema,
  RegressionMarkEncodingsSchema,
  RegressionSeriesScaleBindingSchema,
  RegressionXEncodingSchema,
  RegressionYEncodingSchema,
  RegressionSeriesEncodingSchema,
  StripChartSchema,
  StripChartRecipeSchema,
  StripChartEncodingsSchema,
  StripChartPropertiesSchema,
  StripChartMarkSchema,
  StripChartJitterSchema,
  StripChartMarkPropertiesSchema,
  StripPositionScaleBindingSchema,
  StripColorScaleBindingSchema,
  StripXEncodingSchema,
  StripYEncodingSchema,
  StripColorEncodingSchema,
  StripSizeEncodingSchema,
  StripOpacityEncodingSchema,
  StripShapeEncodingSchema,
} from '@retikz/chart/point';
import {
  ScatterXEncodingSchema,
  ScatterYEncodingSchema,
  ScatterColorEncodingSchema,
  ScatterSizeEncodingSchema,
  ScatterOpacityEncodingSchema,
  ScatterShapeEncodingSchema,
} from '@retikz/chart/point';
import {
  ScatterChartSchema,
  ScatterChartRecipeSchema,
  ScatterChartEncodingsSchema,
  ScatterChartPropertiesSchema,
  ScatterChartMarkSchema,
} from '@retikz/chart/point';
import { BoundaryLabelSchema } from '@retikz/core';
import * as IR from '@retikz/core';
import * as DataIR from '@retikz/data';
import {
  CircleClipSchema,
  CompoundClipSchema,
  contourShapeDefinition,
  crossShapeDefinition,
  cylinderShapeDefinition,
  EllipseClipSchema,
  PathClipCommandSchema,
  PathClipSchema,
  PolygonClipSchema,
  hexagonShapeDefinition,
  parallelogramShapeDefinition,
  FixedRibbonWidthSchema,
  TaperRibbonWidthSchema,
  RibbonWidthSchema,
  RibbonWidthStopSchema,
  RibbonWidthProfileNameSchema,
  CenterlineRibbonPathOptionsSchema,
  RibbonLabelSchema,
  BoundaryRibbonPathOptionsSchema,
  RibbonAdaptiveSamplingSchema,
  RibbonArcCapSchema,
  RibbonCapSchema,
  RibbonEndpointSchema,
  RibbonDirectionSchema,
  RibbonFixedSamplingSchema,
  RibbonSamplingSchema,
  RibbonPathOptionsSchema,
  RibbonPathSchema,
  ProfileRibbonWidthSchema,
  StopsRibbonWidthSchema,
  sectorShapeDefinition,
  starShapeDefinition,
  trapezoidShapeDefinition,
} from '@retikz/extension';
import {
  JsonObjectSchema,
  JsonValueSchema,
  NonBlankStringSchema,
  NonNegativeIntegerSchema,
  NonNegativeNumberSchema,
  NormalizedFractionSchema,
  PositiveIntegerSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import * as BranchIR from '@retikz/lane/branch';
import * as LayoutIR from '@retikz/layout';
import * as FlowIR from '@retikz/link/flow';
import * as IRPlot from '@retikz/plot';
import * as StandardBlock from '@retikz/standard/block';
import * as StandardCollectionIR from '@retikz/standard/collection';
import * as StandardPresentationIR from '@retikz/standard/presentation';
import {
  CircleSchema,
  EllipseSchema,
  RectangleSchema,
  PolygonSchema,
  StarSchema,
  ArcSchema,
  SectorSchema,
} from '@retikz/standard/shape';
import * as IRTable from '@retikz/table';
import type { core, z } from 'zod';

import { LegendSchemaZhLocalization } from './legend-schema-localizations';
import { GridSchemaZhLocalization, GridLineSchemaZhLocalization } from './standard-presentation-localizations';
import { standardSchemaLocalizations } from './standard-schema-localizations';

/** schema 注册项按语言提供的本地化描述 */
export type SchemaRegistryLocalization = {
  /** schema 顶层描述 */
  description?: string;
  /** canonical path 到本地化字段描述的完整映射 */
  descriptions: Readonly<Partial<Record<string, string>>>;
};

export type SchemaRegistryEntry = {
  schema: z.ZodType;
  /** 渲染类型签名时使用的名称 */
  label: string;
  /** Reference / contract 页面 URL（含可选 #anchor） */
  url?: string;
  /** docs runtime 使用的可选本地化描述 */
  localizations?: Partial<Record<'zh' | 'en', SchemaRegistryLocalization>>;
};

const ThemeSchema = IR.ThemeSchema;
const ViewBoxSchema = IR.SceneSchema.shape.viewBox.unwrap();
const CompositeNodeSchema = (
  IR.ChildSchema as unknown as { unwrap: () => { options: readonly [z.ZodType, z.ZodType] } }
).unwrap().options[1];
const TransformSchema = IR.ScopePropertiesSchema.shape.transforms.unwrap().element;
const ScopePositionSchema = IR.ScopePropertiesSchema.shape.position.unwrap();
const ScopeAnchorPositionSchema = ScopePositionSchema.options[1];
const ScopeSelfPointSchema = ScopeAnchorPositionSchema.shape.selfAnchor.unwrap();
const ScopeDefaultsSchema = IR.ScopeDefaultsSchema;
const RectClipSchema = IR.ClipSchema.options[0];
const NodeStyleSchema = IR.NodeSchema.shape.style.unwrap();
const NodePositionSchema = IR.NodeSchema.shape.position.unwrap();
const AtPositionSchema = NodePositionSchema.options[2];
const OffsetPositionSchema = NodePositionSchema.options[3];
const BetweenPositionSchema = NodePositionSchema.options[4];
const AnchorPositionSchema = NodePositionSchema.options[5];
const LineSchema = IR.TextBlockSchema.options[1].element;
const TextLineSchema = LineSchema.options[1];
const SegmentedLineSchema = LineSchema.options[2];
const TextSegmentSchema = SegmentedLineSchema.shape.segments.element.options[0];
const MathSegmentSchema = SegmentedLineSchema.shape.segments.element.options[1];
const ShapeRefSchema = IR.ShapeValueSchema.options[1];
const BoundaryRefSchema = IR.BoundarySchema.options[1];
const PathMarkPlacementSchema = IR.PathDecorationSchema.shape.marks.unwrap().element;
const MarkStyleSchema = PathMarkPlacementSchema.omit({
  positionMode: true,
  positionGeometry: true,
  position: true,
  rotate: true,
});
const PathArrowSchema = IR.PathDecorationSchema.shape.arrow.unwrap();
const LinearGradientPaintSchema = IR.PaintSchema.options[0];
const RadialGradientPaintSchema = IR.PaintSchema.options[1];
const ConicGradientPaintSchema = IR.PaintSchema.options[2];
const PatternPaintSchema = IR.PatternPaintSchema;
const ImagePaintSchema = IR.PaintSchema.options[4];
const PatternLineStyleSchema = IR.PatternLineStyleSchema;
const PatternLineStyleCycleSchema = IR.PatternLineStyleCycleSchema;
const PatternLineStyleOverrideSchema = IR.PatternLineStyleOverrideSchema;
const [
  MoveStepSchema,
  LineStepSchema,
  AxisLineStepSchema,
  ,
  CycleStepSchema,
  CurveStepSchema,
  CubicStepSchema,
  ,
  ArcStepSchema,
  CirclePathStepSchema,
  EllipsePathStepSchema,
  RectangleStepSchema,
] = IR.StepSchema.options;

const [
  SortTransformSchema,
  SummarizeTransformSchema,
  SelectTransformSchema,
  AnnotateTransformSchema,
  StackTransformSchema,
  BinTransformSchema,
  NormalizeTransformSchema,
  DeriveIntervalTransformSchema,
  RelateTransformSchema,
  JitterTransformSchema,
  DensityTransformSchema,
  SmoothTransformSchema,
] = DataIR.DataTransformSchema.options[0].options;
const QuantileBandReducerOperationSchema = DataIR.ReducerOperationSchema.options[0].options[8];
const QuantileBandOutputsSchema = QuantileBandReducerOperationSchema.shape.outputs;
const QuantileBandPointOutputSchema = QuantileBandOutputsSchema.shape.points.unwrap().element;
const QuantileBandWhiskerSchema = QuantileBandReducerOperationSchema.shape.whisker.unwrap();
const OutsideQuantileBandSelectorOperationSchema = DataIR.SelectorOperationSchema.options[0].options[7];
const OutsideQuantileBandBoundarySchema = OutsideQuantileBandSelectorOperationSchema.shape.boundary.unwrap();
const AnnotateSelectorSchema = AnnotateTransformSchema.shape.params.shape.selectors.unwrap().element;
const EndpointProjectionSchema = RelateTransformSchema.shape.params.shape.source;
const PairMeasureOperationSchema = RelateTransformSchema.shape.params.shape.measures.unwrap().element;
const DensityBandwidthSchema = DensityTransformSchema.shape.params.shape.bandwidth.unwrap();
const [
  LinearRegressionMethodSchema,
  QuadraticRegressionMethodSchema,
  PolynomialRegressionMethodSchema,
  LogarithmicRegressionMethodSchema,
  ExponentialRegressionMethodSchema,
  PowerRegressionMethodSchema,
] = DataIR.DataRegressionMethodSchema.options[0].options;

export const SCHEMA_REGISTRY: Record<string, SchemaRegistryEntry> = {
  LineChartSchema: { schema: LineChartSchema, label: 'LineChartSchema' },
  SlopeChartSchema: { schema: SlopeChartSchema, label: 'SlopeChartSchema' },
  SlopeChartRecipeSchema: { schema: SlopeChartRecipeSchema, label: 'SlopeChartRecipeSchema' },
  SlopeChartEncodingsSchema: { schema: SlopeChartEncodingsSchema, label: 'SlopeChartEncodingsSchema' },
  SlopeChartPropertiesSchema: { schema: SlopeChartPropertiesSchema, label: 'SlopeChartPropertiesSchema' },
  SlopeChartMarkSchema: { schema: SlopeChartMarkSchema, label: 'SlopeChartMarkSchema' },
  SlopeMarkEncodingsSchema: { schema: SlopeMarkEncodingsSchema, label: 'SlopeMarkEncodingsSchema' },
  SlopePointPropertiesSchema: { schema: SlopePointPropertiesSchema, label: 'SlopePointPropertiesSchema' },
  SlopePathPropertiesSchema: { schema: SlopePathPropertiesSchema, label: 'SlopePathPropertiesSchema' },
  SlopeLabelPropertiesSchema: { schema: SlopeLabelPropertiesSchema, label: 'SlopeLabelPropertiesSchema' },

  LineChartRecipeSchema: { schema: LineChartRecipeSchema, label: 'LineChartRecipeSchema' },
  LineChartEncodingsSchema: { schema: LineChartEncodingsSchema, label: 'LineChartEncodingsSchema' },
  LineChartPropertiesSchema: { schema: LineChartPropertiesSchema, label: 'LineChartPropertiesSchema' },
  LineChartMarkSchema: { schema: LineChartMarkSchema, label: 'LineChartMarkSchema' },
  LinePointPropertiesSchema: { schema: LinePointPropertiesSchema, label: 'LinePointPropertiesSchema' },
  LinePathPropertiesSchema: { schema: LinePathPropertiesSchema, label: 'LinePathPropertiesSchema' },
  LineMarkEncodingsSchema: { schema: LineMarkEncodingsSchema, label: 'LineMarkEncodingsSchema' },

  ScatterPositionScaleBindingSchema: {
    schema: ScatterPositionScaleBindingSchema,
    label: 'ScatterPositionScaleBindingSchema',
  },
  ScatterColorScaleBindingSchema: { schema: ScatterColorScaleBindingSchema, label: 'ScatterColorScaleBindingSchema' },
  BubbleChartSchema: {
    schema: BubbleChartSchema,
    label: 'BubbleChartSchema',
    url: '/viz/chart/points/bubble#irbubblechart--bubblechartschema',
  },
  BubbleChartRecipeSchema: {
    schema: BubbleChartRecipeSchema,
    label: 'BubbleChartRecipeSchema',
    url: '/viz/chart/points/bubble#irbubblechartrecipe--bubblechartrecipeschema',
  },
  BubbleChartEncodingsSchema: {
    schema: BubbleChartEncodingsSchema,
    label: 'BubbleChartEncodingsSchema',
    url: '/viz/chart/points/bubble#bubbleencodings--irbubblechartencodings--bubblechartencodingsschema',
  },
  BubbleChartPropertiesSchema: {
    schema: BubbleChartPropertiesSchema,
    label: 'BubbleChartPropertiesSchema',
    url: '/viz/chart/points/bubble#bubbleproperties--irbubblechartproperties--bubblechartpropertiesschema',
  },
  BubbleChartMarkSchema: {
    schema: BubbleChartMarkSchema,
    label: 'BubbleChartMarkSchema',
    url: '/viz/chart/points/bubble#bubblemark--bubblechartmarkschema',
  },
  BubblePositionScaleBindingSchema: {
    schema: BubblePositionScaleBindingSchema,
    label: 'BubblePositionScaleBindingSchema',
  },
  BubbleColorScaleBindingSchema: { schema: BubbleColorScaleBindingSchema, label: 'BubbleColorScaleBindingSchema' },
  BubbleXEncodingSchema: { schema: BubbleXEncodingSchema, label: 'BubbleXEncodingSchema' },
  BubbleYEncodingSchema: { schema: BubbleYEncodingSchema, label: 'BubbleYEncodingSchema' },
  BubbleColorEncodingSchema: { schema: BubbleColorEncodingSchema, label: 'BubbleColorEncodingSchema' },
  BubbleSizeEncodingSchema: { schema: BubbleSizeEncodingSchema, label: 'BubbleSizeEncodingSchema' },
  BubbleOpacityEncodingSchema: { schema: BubbleOpacityEncodingSchema, label: 'BubbleOpacityEncodingSchema' },
  BubbleShapeEncodingSchema: { schema: BubbleShapeEncodingSchema, label: 'BubbleShapeEncodingSchema' },
  ConnectedScatterChartSchema: {
    schema: ConnectedScatterChartSchema,
    label: 'ConnectedScatterChartSchema',
    url: '/viz/chart/points/connected-scatter#irconnectedscatterchart--connectedscatterchartschema',
  },
  ConnectedScatterChartRecipeSchema: {
    schema: ConnectedScatterChartRecipeSchema,
    label: 'ConnectedScatterChartRecipeSchema',
    url: '/viz/chart/points/connected-scatter#connectedscatterchartrecipeschema',
  },
  ConnectedScatterChartEncodingsSchema: {
    schema: ConnectedScatterChartEncodingsSchema,
    label: 'ConnectedScatterChartEncodingsSchema',
    url: '/viz/chart/points/connected-scatter#connectedscatterencodings--irconnectedscatterchartencodings--connectedscatterchartencodingsschema',
  },
  'ConnectedScatterChartEncodingsSchema.shape.x': {
    schema: ConnectedScatterChartEncodingsSchema.shape.x,
    label: 'ConnectedScatterChartEncodingsSchema.shape.x',
  },
  'ConnectedScatterChartEncodingsSchema.shape.y': {
    schema: ConnectedScatterChartEncodingsSchema.shape.y,
    label: 'ConnectedScatterChartEncodingsSchema.shape.y',
  },
  'ConnectedScatterChartEncodingsSchema.shape.order': {
    schema: ConnectedScatterChartEncodingsSchema.shape.order,
    label: 'ConnectedScatterChartEncodingsSchema.shape.order',
  },
  'ConnectedScatterChartEncodingsSchema.shape.series': {
    schema: ConnectedScatterChartEncodingsSchema.shape.series.unwrap(),
    label: 'ConnectedScatterChartEncodingsSchema.shape.series',
  },
  ConnectedScatterChartPropertiesSchema: {
    schema: ConnectedScatterChartPropertiesSchema,
    label: 'ConnectedScatterChartPropertiesSchema',
    url: '/viz/chart/points/connected-scatter#connectedscatterproperties--irconnectedscatterchartproperties--connectedscatterchartpropertiesschema',
  },
  ConnectedScatterChartMarkSchema: {
    schema: ConnectedScatterChartMarkSchema,
    label: 'ConnectedScatterChartMarkSchema',
    url: '/viz/chart/points/connected-scatter#connectedscattermark--irconnectedscattermark--connectedscatterchartmarkschema',
  },
  ConnectedScatterPointPropertiesSchema: {
    schema: ConnectedScatterPointPropertiesSchema,
    label: 'ConnectedScatterPointPropertiesSchema',
  },
  ConnectedScatterPathPropertiesSchema: {
    schema: ConnectedScatterPathPropertiesSchema,
    label: 'ConnectedScatterPathPropertiesSchema',
  },
  ConnectedScatterMarkEncodingsSchema: {
    schema: ConnectedScatterMarkEncodingsSchema,
    label: 'ConnectedScatterMarkEncodingsSchema',
  },
  RangedDotChartSchema: {
    schema: RangedDotChartSchema,
    label: 'RangedDotChartSchema',
    url: '/viz/chart/points/ranged-dot#irrangeddotchart--rangeddotchartschema',
  },
  RangedDotChartRecipeSchema: {
    schema: RangedDotChartRecipeSchema,
    label: 'RangedDotChartRecipeSchema',
    url: '/viz/chart/points/ranged-dot#irrangeddotchartrecipe--rangeddotchartrecipeschema',
  },
  RangedDotChartEncodingsSchema: {
    schema: RangedDotChartEncodingsSchema,
    label: 'RangedDotChartEncodingsSchema',
    url: '/viz/chart/points/ranged-dot#rangeddotencodings--irrangeddotchartencodings--rangeddotchartencodingsschema',
  },
  RangedDotChartPropertiesSchema: {
    schema: RangedDotChartPropertiesSchema,
    label: 'RangedDotChartPropertiesSchema',
    url: '/viz/chart/points/ranged-dot#rangeddotproperties--irrangeddotchartproperties--rangeddotchartpropertiesschema',
  },
  RangedDotChartMarkSchema: {
    schema: RangedDotChartMarkSchema,
    label: 'RangedDotChartMarkSchema',
    url: '/viz/chart/points/ranged-dot#rangeddotmark--irrangeddotmark--rangeddotchartmarkschema',
  },
  RangedDotPointPropertiesSchema: { schema: RangedDotPointPropertiesSchema, label: 'RangedDotPointPropertiesSchema' },
  RangedDotRangePropertiesSchema: { schema: RangedDotRangePropertiesSchema, label: 'RangedDotRangePropertiesSchema' },
  RangedDotMarkEncodingsSchema: { schema: RangedDotMarkEncodingsSchema, label: 'RangedDotMarkEncodingsSchema' },
  RangedDotCategoryEncodingSchema: {
    schema: RangedDotCategoryEncodingSchema,
    label: 'RangedDotCategoryEncodingSchema',
  },
  RangedDotStartEncodingSchema: { schema: RangedDotStartEncodingSchema, label: 'RangedDotStartEncodingSchema' },
  RangedDotEndEncodingSchema: { schema: RangedDotEndEncodingSchema, label: 'RangedDotEndEncodingSchema' },
  RangedDotColorEncodingSchema: { schema: RangedDotColorEncodingSchema, label: 'RangedDotColorEncodingSchema' },
  RegressionChartSchema: {
    schema: RegressionChartSchema,
    label: 'RegressionChartSchema',
    url: '/viz/chart/points/regression#irregressionchart--regressionchartschema',
  },
  RegressionChartRecipeSchema: {
    schema: RegressionChartRecipeSchema,
    label: 'RegressionChartRecipeSchema',
    url: '/viz/chart/points/regression#irregressionchartrecipe--regressionchartrecipeschema',
  },
  RegressionChartEncodingsSchema: {
    schema: RegressionChartEncodingsSchema,
    label: 'RegressionChartEncodingsSchema',
    url: '/viz/chart/points/regression#regressionencodings--irregressionchartencodings--regressionchartencodingsschema',
  },
  RegressionExtraMethodSchema: { schema: RegressionExtraMethodSchema, label: 'RegressionExtraMethodSchema' },
  RegressionChartPropertiesSchema: {
    schema: RegressionChartPropertiesSchema,
    label: 'RegressionChartPropertiesSchema',
    url: '/viz/chart/points/regression#regressionproperties--irregressionchartproperties--regressionchartpropertiesschema',
  },
  RegressionChartMarkSchema: {
    schema: RegressionChartMarkSchema,
    label: 'RegressionChartMarkSchema',
    url: '/viz/chart/points/regression#regressionmark--irregressionmark--regressionchartmarkschema',
  },
  RegressionPointPropertiesSchema: {
    schema: RegressionPointPropertiesSchema,
    label: 'RegressionPointPropertiesSchema',
  },
  RegressionTrendPropertiesSchema: {
    schema: RegressionTrendPropertiesSchema,
    label: 'RegressionTrendPropertiesSchema',
  },
  RegressionMarkEncodingsSchema: { schema: RegressionMarkEncodingsSchema, label: 'RegressionMarkEncodingsSchema' },
  RegressionSeriesScaleBindingSchema: {
    schema: RegressionSeriesScaleBindingSchema,
    label: 'RegressionSeriesScaleBindingSchema',
  },
  RegressionXEncodingSchema: { schema: RegressionXEncodingSchema, label: 'RegressionXEncodingSchema' },
  RegressionYEncodingSchema: { schema: RegressionYEncodingSchema, label: 'RegressionYEncodingSchema' },
  RegressionSeriesEncodingSchema: { schema: RegressionSeriesEncodingSchema, label: 'RegressionSeriesEncodingSchema' },
  StripChartSchema: {
    schema: StripChartSchema,
    label: 'StripChartSchema',
    url: '/viz/chart/points/strip#irstripchart--stripchartschema',
  },
  StripChartRecipeSchema: {
    schema: StripChartRecipeSchema,
    label: 'StripChartRecipeSchema',
    url: '/viz/chart/points/strip#irstripchartrecipe--stripchartrecipeschema',
  },
  StripChartEncodingsSchema: {
    schema: StripChartEncodingsSchema,
    label: 'StripChartEncodingsSchema',
    url: '/viz/chart/points/strip#stripencodings--irstripchartencodings--stripchartencodingsschema',
  },
  StripChartPropertiesSchema: {
    schema: StripChartPropertiesSchema,
    label: 'StripChartPropertiesSchema',
    url: '/viz/chart/points/strip#stripproperties--irstripchartproperties--stripchartpropertiesschema',
  },
  StripChartMarkSchema: {
    schema: StripChartMarkSchema,
    label: 'StripChartMarkSchema',
    url: '/viz/chart/points/strip#stripmark--stripchartmarkschema',
  },
  StripChartJitterSchema: { schema: StripChartJitterSchema, label: 'StripChartJitterSchema' },
  StripChartMarkPropertiesSchema: { schema: StripChartMarkPropertiesSchema, label: 'StripChartMarkPropertiesSchema' },
  StripPositionScaleBindingSchema: {
    schema: StripPositionScaleBindingSchema,
    label: 'StripPositionScaleBindingSchema',
  },
  StripColorScaleBindingSchema: { schema: StripColorScaleBindingSchema, label: 'StripColorScaleBindingSchema' },
  StripXEncodingSchema: { schema: StripXEncodingSchema, label: 'StripXEncodingSchema' },
  StripYEncodingSchema: { schema: StripYEncodingSchema, label: 'StripYEncodingSchema' },
  StripColorEncodingSchema: { schema: StripColorEncodingSchema, label: 'StripColorEncodingSchema' },
  StripSizeEncodingSchema: { schema: StripSizeEncodingSchema, label: 'StripSizeEncodingSchema' },
  StripOpacityEncodingSchema: { schema: StripOpacityEncodingSchema, label: 'StripOpacityEncodingSchema' },
  StripShapeEncodingSchema: { schema: StripShapeEncodingSchema, label: 'StripShapeEncodingSchema' },
  PlotPartitionDimensionsSchema: {
    schema: IRPlot.PlotPartitionDimensionsSchema,
    label: 'PlotPartitionDimensionsSchema',
  },
  SurfaceBackgroundSchema: { schema: ScatterChartSchema.shape.background.unwrap(), label: 'SurfaceBackgroundSchema' },
  PointRecipeGuidesSchema: { schema: ScatterChartRecipeSchema.shape.guides.unwrap(), label: 'PointRecipeGuidesSchema' },
  PointMarkEncodingSchema: {
    schema: ScatterChartMarkSchema.shape.encodings.unwrap(),
    label: 'PointMarkEncodingSchema',
  },
  PointPropertiesSchema: { schema: ScatterChartMarkSchema.shape.properties.unwrap(), label: 'PointPropertiesSchema' },
  PointMarkEncodingWithoutSizeSchema: {
    schema: BubbleChartMarkSchema.shape.encodings.unwrap(),
    label: 'PointMarkEncodingWithoutSizeSchema',
  },
  PointPropertiesWithoutSizeSchema: {
    schema: BubbleChartMarkSchema.shape.properties.unwrap(),
    label: 'PointPropertiesWithoutSizeSchema',
  },
  PointAutoPaddingSchema: {
    schema: ScatterChartPropertiesSchema.shape.autoPadding.unwrap(),
    label: 'PointAutoPaddingSchema',
  },
  PointPositionDomainPaddingSchema: {
    schema: ScatterChartPropertiesSchema.shape.domainPadding.unwrap(),
    label: 'PointPositionDomainPaddingSchema',
  },
  ConnectedScatterMarkPropertiesSchema: {
    schema: ConnectedScatterChartMarkSchema.shape.properties.unwrap(),
    label: 'ConnectedScatterMarkPropertiesSchema',
  },
  RangedDotMarkPropertiesSchema: {
    schema: RangedDotChartMarkSchema.shape.properties.unwrap(),
    label: 'RangedDotMarkPropertiesSchema',
  },
  RegressionMarkPropertiesSchema: {
    schema: RegressionChartMarkSchema.shape.properties.unwrap(),
    label: 'RegressionMarkPropertiesSchema',
  },
  'ScatterChartSchema.shape.data': { schema: ScatterChartSchema.shape.data, label: 'ScatterChartSchema.shape.data' },
  'BubbleChartSchema.shape.data': { schema: BubbleChartSchema.shape.data, label: 'BubbleChartSchema.shape.data' },
  'ConnectedScatterChartSchema.shape.data': {
    schema: ConnectedScatterChartSchema.shape.data,
    label: 'ConnectedScatterChartSchema.shape.data',
  },
  'RangedDotChartSchema.shape.data': {
    schema: RangedDotChartSchema.shape.data,
    label: 'RangedDotChartSchema.shape.data',
  },
  'RegressionChartSchema.shape.data': {
    schema: RegressionChartSchema.shape.data,
    label: 'RegressionChartSchema.shape.data',
  },
  'StripChartSchema.shape.data': { schema: StripChartSchema.shape.data, label: 'StripChartSchema.shape.data' },
  ChartPresentationSchema: { schema: ChartPresentationSchema, label: 'ChartPresentationSchema' },
  ChartDefaultsSchema: { schema: ChartDefaultsSchema, label: 'ChartDefaultsSchema' },
  ChartLayoutSchema: { schema: ChartLayoutSchema, label: 'ChartLayoutSchema' },
  ChartPlotExtensionSchema: { schema: ChartPlotExtensionSchema, label: 'ChartPlotExtensionSchema' },
  ScatterXEncodingSchema: { schema: ScatterXEncodingSchema, label: 'ScatterXEncodingSchema' },
  ScatterYEncodingSchema: { schema: ScatterYEncodingSchema, label: 'ScatterYEncodingSchema' },
  ScatterColorEncodingSchema: { schema: ScatterColorEncodingSchema, label: 'ScatterColorEncodingSchema' },
  ScatterSizeEncodingSchema: { schema: ScatterSizeEncodingSchema, label: 'ScatterSizeEncodingSchema' },
  ScatterOpacityEncodingSchema: { schema: ScatterOpacityEncodingSchema, label: 'ScatterOpacityEncodingSchema' },
  ScatterShapeEncodingSchema: { schema: ScatterShapeEncodingSchema, label: 'ScatterShapeEncodingSchema' },
  PlotFacetOptionsSchema: { schema: IRPlot.PlotFacetOptionsSchema, label: 'PlotFacetOptionsSchema' },
  ScatterChartSchema: {
    schema: ScatterChartSchema,
    label: 'ScatterChartSchema',
    url: '/viz/chart/points/scatter#irscatterchart--scatterchartschema',
  },
  ScatterChartRecipeSchema: {
    schema: ScatterChartRecipeSchema,
    label: 'ScatterChartRecipeSchema',
    url: '/viz/chart/points/scatter#irscatterchartrecipe--scatterchartrecipeschema',
  },
  ScatterChartEncodingsSchema: {
    schema: ScatterChartEncodingsSchema,
    label: 'ScatterChartEncodingsSchema',
    url: '/viz/chart/points/scatter#scatterencodings--irscatterchartencodings--scatterchartencodingsschema',
  },
  ScatterChartPropertiesSchema: {
    schema: ScatterChartPropertiesSchema,
    label: 'ScatterChartPropertiesSchema',
    url: '/viz/chart/points/scatter#scatterproperties--irscatterchartproperties--scatterchartpropertiesschema',
  },
  ScatterChartMarkSchema: {
    schema: ScatterChartMarkSchema,
    label: 'ScatterChartMarkSchema',
    url: '/viz/chart/points/scatter#scattermark--scatterchartmarkschema',
  },
  AxisScaleSchema: { schema: IR.AxisScaleSchema, label: 'AxisScaleSchema' },
  BoxSizeSchema: { schema: IR.BoxSizeSchema, label: 'BoxSizeSchema' },
  BoxSpacingSchema: { schema: IR.BoxSpacingSchema, label: 'BoxSpacingSchema' },
  SceneSchema: {
    schema: IR.SceneSchema,
    label: 'Scene',
    url: '/kernel/components/layout/reference#irscene--sceneschema',
  },
  ThemeSchema: {
    schema: ThemeSchema,
    label: 'Theme',

    localizations: {
      zh: {
        description: 'Scene 全局 Theme 配置，包含外部主题名、明暗模式、内联 Token、全图默认样式与具名类表',
        descriptions: {
          name: '引用的外部主题定义名称；省略时使用默认内置基线',
          mode: '明暗模式：light 或 dark；省略时默认为 light',
          tokens: '内联默认态（浅色）抽象视觉 Token 稀疏覆盖',
          dark: '暗色模式（mode: "dark"）下叠加的抽象视觉 Token 稀疏覆盖',
          defaults: '全图图元默认样式通道与可选 namespace:type 复合组件默认通道（不允许 reset）',
          classes: '全图具名样式类表（键为合法类名，值为共享 StyleDefaults 结构），供元素与 Scope 按名称复用',
        },
      },
    },
  },
  ClassNameSchema: {
    schema: IR.ClassNameSchema,
    label: 'ClassName',
  },
  ClassValueSchema: {
    schema: IR.ClassValueSchema,
    label: 'ClassValue',
  },
  CompositeDefaultKeySchema: {
    schema: IR.CompositeDefaultKeySchema,
    label: 'CompositeDefaultKey',
  },
  ThemeClassesSchema: {
    schema: IR.ThemeClassesSchema,
    label: 'ThemeClasses',
  },
  ScopeResetSchema: {
    schema: IR.ScopeResetSchema,
    label: 'ScopeReset',
  },
  ChildSchema: { schema: IR.ChildSchema, label: 'Child' },
  ViewBoxSchema: {
    schema: ViewBoxSchema,
    label: 'ViewBox',
    url: '/kernel/components/layout/reference#irviewbox--viewboxschema',
  },
  CompositeNodeSchema: {
    schema: CompositeNodeSchema,
    label: 'CompositeNode',
  },
  JsonObjectSchema: {
    schema: JsonObjectSchema,
    label: 'JsonObject',
    url: '/kernel/packages/foundation/reference#jsonobject--jsonobjectschema',
  },
  JsonValueSchema: {
    schema: JsonValueSchema,
    label: 'JsonValue',
    url: '/kernel/packages/foundation/reference#jsonvalueschema',
  },
  NonBlankStringSchema: {
    schema: NonBlankStringSchema,
    label: 'NonBlankString',
    url: '/kernel/packages/foundation/reference#nonblankstringschema',
  },
  PositiveNumberSchema: {
    schema: PositiveNumberSchema,
    label: 'PositiveNumber',
    url: '/kernel/packages/foundation/reference#positivenumberschema',
  },
  NonNegativeNumberSchema: {
    schema: NonNegativeNumberSchema,
    label: 'NonNegativeNumber',
    url: '/kernel/packages/foundation/reference#nonnegativenumberschema',
  },
  PositiveIntegerSchema: {
    schema: PositiveIntegerSchema,
    label: 'PositiveInteger',
    url: '/kernel/packages/foundation/reference#positiveintegerschema',
  },
  NonNegativeIntegerSchema: {
    schema: NonNegativeIntegerSchema,
    label: 'NonNegativeInteger',
    url: '/kernel/packages/foundation/reference#nonnegativeintegerschema',
  },
  NormalizedFractionSchema: {
    schema: NormalizedFractionSchema,
    label: 'NormalizedFraction',
    url: '/kernel/packages/foundation/reference#normalizedfractionschema',
  },

  ScopeSchema: { schema: IR.ScopeSchema, label: 'Scope', url: '/kernel/components/scope/reference#scopeschema' },
  AnchorRefSchema: {
    schema: IR.AnchorRefSchema,
    label: 'AnchorRefSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  BoundaryAnchorRefSchema: {
    schema: IR.AnchorRefSchema.options[2],
    label: 'BoundaryAnchorRefSchema',
  },
  ScopePositionTargetSchema: {
    schema: ScopeAnchorPositionSchema.shape.target,
    label: 'ScopePositionTargetSchema',
  },
  TranslateSchema: {
    schema: TransformSchema.options[0],
    label: 'TranslateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  PolarTranslateSchema: {
    schema: TransformSchema.options[1],
    label: 'PolarTranslateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  AtTranslateSchema: {
    schema: TransformSchema.options[2],
    label: 'AtTranslateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  OffsetTranslateSchema: {
    schema: TransformSchema.options[3],
    label: 'OffsetTranslateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  BetweenTranslateSchema: {
    schema: TransformSchema.options[4],
    label: 'BetweenTranslateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  RotateSchema: {
    schema: TransformSchema.options[5],
    label: 'RotateSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  'core.ScaleSchema': {
    schema: TransformSchema.options[6],
    label: 'ScaleSchema',
    url: '/kernel/components/scope/reference#scopeschema',
  },
  ScopePositionSchema: { schema: ScopePositionSchema, label: 'ScopePosition' },
  ScopeAnchorPositionSchema: {
    schema: ScopeAnchorPositionSchema,
    label: 'ScopeAnchorPosition',
    url: '/kernel/components/scope/reference#scopeanchorpositionschema',
  },
  ScopeSelfPointSchema: {
    schema: ScopeSelfPointSchema,
    label: 'ScopeSelfPoint',
    url: '/kernel/components/scope/reference#scopeselfpointschema',
  },
  PositionDefaultSchema: {
    schema: IR.PositionDefaultSchema,
    label: 'PositionDefault',
  },
  NodeDefaultSchema: {
    schema: IR.NodeDefaultSchema,
    label: 'NodeDefault',
  },
  ScopeDefaultsSchema: {
    // 独立定义视图不改变其他页面按原实例展开 defaults 的行为
    schema: ScopeDefaultsSchema.clone(),
    label: 'ScopeDefaultsSchema',
    url: '/kernel/components/scope/reference#scopedefaultsschema',
  },
  PathDefaultSchema: {
    schema: IR.PathDefaultSchema,
    label: 'PathDefault',
  },
  PathMarkDefaultSchema: {
    schema: IR.PathMarkDefaultSchema,
    label: 'PathMarkDefault',
  },
  StyleDefaultsSchema: {
    schema: IR.StyleDefaultsSchema,
    label: 'StyleDefaults',
  },
  NodeLabelDefaultSchema: {
    schema: IR.NodeLabelDefaultSchema,
    label: 'NodeLabelDefault',
  },
  PathLabelDefaultSchema: {
    schema: IR.PathLabelDefaultSchema,
    label: 'PathLabelDefault',
  },
  TransformSchema: {
    schema: TransformSchema,
    label: 'Transform',
  },
  ClipSchema: { schema: IR.ClipSchema, label: 'Clip', url: '/kernel/components/scope/reference#clipschema' },
  RectClipSchema: {
    schema: RectClipSchema,
    label: 'RectClip',
    url: '/kernel/components/scope/reference#rectclipschema',
  },
  CircleClipSchema: {
    schema: CircleClipSchema,
    label: 'CircleClip',
  },
  EllipseClipSchema: {
    schema: EllipseClipSchema,
    label: 'EllipseClip',
  },
  PolygonClipSchema: {
    schema: PolygonClipSchema,
    label: 'PolygonClip',
  },
  PathClipSchema: {
    schema: PathClipSchema,
    label: 'PathClip',
  },
  PathClipCommandSchema: {
    schema: PathClipCommandSchema,
    label: 'PathClipCommand',
  },
  CompoundClipSchema: {
    schema: CompoundClipSchema,
    label: 'CompoundClip',
  },
  NodeStyleSchema: {
    schema: NodeStyleSchema,
    label: 'NodeStyleSchema',
    url: '/kernel/components/node/reference#irnodestyle--nodestyleschema',
  },
  NodeLayoutSchema: {
    schema: IR.NodeLayoutSchema,
    label: 'NodeLayoutSchema',
    url: '/kernel/components/node/reference#irnodelayout--nodelayoutschema',
  },
  NodeLabelSidePositionSchema: {
    schema: IR.NodeLabelSchema.shape.position.unwrap().options[2],
    label: 'NodeLabelSidePositionSchema',
  },
  NodeLabelPinSchema: {
    schema: IR.NodeLabelSchema.shape.pin.unwrap().options[1],
    label: 'NodeLabelPinSchema',
  },
  NodeSchema: {
    schema: IR.NodeSchema,
    label: 'NodeSchema',
    url: '/kernel/components/node/reference#irnode--nodeschema',
  },
  NodeLabelSchema: {
    schema: IR.NodeLabelSchema,
    label: 'NodeLabelSchema',
    url: '/kernel/components/node/reference#irnodelabel--nodelabelschema',
  },
  CoordinateSchema: {
    schema: IR.CoordinateSchema,
    label: 'CoordinateSchema',
    url: '/kernel/components/node/reference#ircoordinate--coordinateschema',
  },
  FontSchema: { schema: IR.FontSchema, label: 'Font' },
  FontFamilySchema: {
    schema: IR.FontSchema.shape.family.unwrap(),
    label: 'FontFamily',
  },
  FontWeightSchema: {
    schema: IR.FontSchema.shape.weight.unwrap(),
    label: 'FontWeight',
  },
  FontStyleSchema: {
    schema: IR.FontSchema.shape.style.unwrap(),
    label: 'FontStyle',
  },
  TextAlignSchema: {
    schema: IR.TextLayoutSchema.shape.textAlign.unwrap(),
    label: 'TextAlign',
  },
  LineHeightSchema: {
    schema: IR.TextLayoutSchema.shape.lineHeight.unwrap(),
    label: 'LineHeight',
  },
  TextBlockSchema: { schema: IR.TextBlockSchema, label: 'TextBlock' },
  LineSchema: { schema: LineSchema, label: 'Line' },
  TextLineSchema: {
    schema: TextLineSchema,
    label: 'TextLine',
  },
  SegmentedLineSchema: {
    schema: SegmentedLineSchema,
    label: 'SegmentedLine',
  },
  TextSegmentSchema: { schema: TextSegmentSchema, label: 'TextSegment' },
  MathSegmentSchema: { schema: MathSegmentSchema, label: 'MathSegment' },
  ShapeRefSchema: { schema: ShapeRefSchema, label: 'ShapeRef' },
  BoundaryRefSchema: { schema: BoundaryRefSchema, label: 'BoundaryRef' },
  BoundarySchema: {
    schema: IR.BoundarySchema,
    label: 'BoundarySchema',
    url: '/kernel/components/node/reference#boundaryschema',
  },

  PathFillSchema: {
    schema: IR.PathFillSchema,
    label: 'PathFill',
  },
  PathGeometrySchema: {
    schema: IR.PathGeometrySchema,
    label: 'PathGeometry',
  },
  PathDecorationSchema: {
    schema: IR.PathDecorationSchema,
    label: 'PathDecoration',
  },

  PathBaseSchema: { schema: IR.PathBaseSchema, label: 'PathBase' },
  StrokePathSchema: { schema: IR.StrokePathSchema, label: 'StrokePath' },
  CustomPathSchema: { schema: IR.CustomPathSchema, label: 'CustomPath' },
  PathSchema: { schema: IR.PathSchema, label: 'Path', url: '/kernel/components/path/reference#pathschema' },
  DrawableInstanceSchema: {
    schema: IR.DrawableInstanceSchema,
    label: 'DrawableInstance',
  },
  RibbonPathSchema: {
    schema: RibbonPathSchema,
    label: 'RibbonPath',
    url: '/library/extension/ribbon/reference#ribbonpathschema',
  },
  FixedRibbonWidthSchema: {
    schema: FixedRibbonWidthSchema,
    label: 'FixedRibbonWidth',
    url: '/library/extension/ribbon/reference#fixedribbonwidthschema',
  },
  TaperRibbonWidthSchema: {
    schema: TaperRibbonWidthSchema,
    label: 'TaperRibbonWidth',
    url: '/library/extension/ribbon/reference#taperribbonwidthschema',
  },
  RibbonWidthSchema: {
    schema: RibbonWidthSchema,
    label: 'RibbonWidth',
    url: '/library/extension/ribbon/reference#ribbonwidthschema',
  },
  CenterlineRibbonPathOptionsSchema: {
    schema: CenterlineRibbonPathOptionsSchema,
    label: 'CenterlineRibbonPathOptions',
    url: '/library/extension/ribbon/reference#centerlineribbonpathoptionsschema',
  },
  RibbonLabelSchema: {
    schema: RibbonLabelSchema,
    label: 'RibbonLabel',
    url: '/library/extension/ribbon/reference#ribbonlabelschema',
  },
  BoundaryRibbonPathOptionsSchema: {
    schema: BoundaryRibbonPathOptionsSchema,
    label: 'BoundaryRibbonPathOptions',
    url: '/library/extension/ribbon/reference#boundaryribbonpathoptionsschema',
  },
  RibbonPathOptionsSchema: {
    schema: RibbonPathOptionsSchema,
    label: 'RibbonPathOptions',
    url: '/library/extension/ribbon/reference#ribbonpathoptionsschema',
  },
  BoundaryLabelSchema: {
    schema: BoundaryLabelSchema,
    label: 'BoundaryLabel',
    url: '/kernel/components/node/reference#boundarylabelschema',
  },
  RibbonDirectionSchema: {
    schema: RibbonDirectionSchema,
    label: 'RibbonDirection',
  },
  RibbonEndpointSchema: {
    schema: RibbonEndpointSchema,
    label: 'RibbonEndpoint',
    url: '/library/extension/ribbon/reference#ribbonendpointschema',
  },
  StopsRibbonWidthSchema: {
    schema: StopsRibbonWidthSchema,
    label: 'StopsRibbonWidth',
    url: '/library/extension/ribbon/reference#stopsribbonwidthschema',
  },
  ProfileRibbonWidthSchema: {
    schema: ProfileRibbonWidthSchema,
    label: 'ProfileRibbonWidth',
    url: '/library/extension/ribbon/reference#profileribbonwidthschema',
  },
  RibbonArcCapSchema: {
    schema: RibbonArcCapSchema,
    label: 'RibbonArcCap',
    url: '/library/extension/ribbon/reference#ribbonarccapschema',
  },
  RibbonCapSchema: {
    schema: RibbonCapSchema,
    label: 'RibbonCap',
    url: '/library/extension/ribbon/reference#ribboncapschema',
  },
  RibbonWidthStopSchema: {
    schema: RibbonWidthStopSchema,
    label: 'RibbonWidthStop',
    url: '/library/extension/ribbon/reference#ribbonwidthstopschema',
  },
  RibbonWidthProfileNameSchema: {
    schema: RibbonWidthProfileNameSchema,
    label: 'RibbonWidthProfileName',
    url: '/library/extension/ribbon/reference#ribbonwidthprofilenameschema',
  },
  RibbonSamplingSchema: {
    schema: RibbonSamplingSchema,
    label: 'RibbonSampling',
    url: '/library/extension/ribbon/reference#ribbonsamplingschema',
  },
  RibbonFixedSamplingSchema: {
    schema: RibbonFixedSamplingSchema,
    label: 'RibbonFixedSampling',
    url: '/library/extension/ribbon/reference#ribbonfixedsamplingschema',
  },
  RibbonAdaptiveSamplingSchema: {
    schema: RibbonAdaptiveSamplingSchema,
    label: 'RibbonAdaptiveSampling',
    url: '/library/extension/ribbon/reference#ribbonadaptivesamplingschema',
  },
  CrossShapeParamsSchema: {
    schema: crossShapeDefinition.paramsSchema,
    label: 'CrossShapeParamsSchema',
    url: '/library/extension/shape',
  },
  TrapezoidShapeParamsSchema: {
    schema: trapezoidShapeDefinition.paramsSchema,
    label: 'TrapezoidShapeParamsSchema',
    url: '/library/extension/shape',
  },
  ParallelogramShapeParamsSchema: {
    schema: parallelogramShapeDefinition.paramsSchema,
    label: 'ParallelogramShapeParamsSchema',
    url: '/library/extension/shape',
  },
  HexagonShapeParamsSchema: {
    schema: hexagonShapeDefinition.paramsSchema,
    label: 'HexagonShapeParamsSchema',
    url: '/library/extension/shape',
  },
  EllipticCapShapeParamsSchema: {
    schema: cylinderShapeDefinition.paramsSchema,
    label: 'EllipticCapShapeParamsSchema',
    url: '/library/extension/shape',
  },
  SectorShapeParamsSchema: {
    schema: sectorShapeDefinition.paramsSchema,
    label: 'SectorShapeParamsSchema',
    url: '/library/extension/shape',
  },
  StarShapeParamsSchema: {
    schema: starShapeDefinition.paramsSchema,
    label: 'StarShapeParamsSchema',
    url: '/library/extension/shape',
  },
  ContourShapeParamsSchema: {
    schema: contourShapeDefinition.paramsSchema,
    label: 'ContourShapeParamsSchema',
    url: '/library/extension/shape',
  },
  PathMarkPlacementSchema: {
    schema: PathMarkPlacementSchema,
    label: 'PathMarkPlacement',
    url: '/kernel/components/path/reference#pathmarkplacementschema',
  },
  PathArrowSchema: {
    schema: PathArrowSchema,
    label: 'PathArrow',
    url: '/kernel/components/path/reference#patharrowschema',
  },
  PathArrowEndSchema: {
    schema: PathArrowSchema.shape.start.unwrap(),
    label: 'PathArrowEnd',
  },
  StepSchema: { schema: IR.StepSchema, label: 'Step', url: '/kernel/components/path/reference#stepschema' },
  PathLabelSchema: {
    schema: IR.PathLabelSchema,
    label: 'PathLabel',
    url: '/kernel/components/path/reference#pathlabelschema',
  },
  TargetSchema: { schema: IR.TargetSchema, label: 'Target' },
  PositionSchema: { schema: IR.PositionSchema, label: 'Position' },
  PolarPositionSchema: {
    schema: IR.PolarPositionSchema,
    label: 'PolarPosition',
  },
  AtPositionSchema: {
    schema: AtPositionSchema,
    label: 'AtPosition',
  },
  OffsetPositionSchema: {
    schema: OffsetPositionSchema,
    label: 'OffsetPosition',
  },
  BetweenPositionSchema: {
    schema: BetweenPositionSchema,
    label: 'BetweenPosition',
  },
  AnchorPositionSchema: {
    schema: AnchorPositionSchema,
    label: 'AnchorPosition',
  },
  AbsoluteTargetSchema: {
    schema: BetweenPositionSchema.shape.between._zod.def.items[0],
    label: 'AbsoluteTarget',
  },
  NodeTargetSchema: {
    schema: IR.NodeTargetSchema,
    label: 'NodeTarget',
  },

  GraphicColorSchema: { schema: IR.GraphicColorSchema, label: 'GraphicColor' },
  GraphicElementOpacitySchema: { schema: IR.GraphicElementOpacitySchema, label: 'GraphicElementOpacity' },
  GraphicFillSchema: { schema: IR.GraphicFillSchema, label: 'GraphicFill' },
  GraphicStrokeSchema: { schema: IR.GraphicStrokeSchema, label: 'GraphicStroke' },

  TextVisualSchema: { schema: IR.TextVisualSchema, label: 'TextVisual' },
  TextLayoutSchema: { schema: IR.TextLayoutSchema, label: 'TextLayout' },
  PathTransformSchema: { schema: IR.PathTransformSchema, label: 'PathTransform' },

  GraphicOpacitySchema: {
    schema: IR.GraphicOpacitySchema,
    label: 'GraphicOpacity',
  },
  GraphicEffectsSchema: {
    schema: IR.GraphicEffectsSchema,
    label: 'GraphicEffects',
  },
  StrokeWidthSchema: {
    schema: IR.StrokeWidthSchema,
    label: 'StrokeWidth',
  },
  ContextualColorSchema: {
    schema: IR.ContextualColorSchema,
    label: 'ContextualColor',
  },
  PaintValueSchema: {
    schema: IR.PaintValueSchema,
    label: 'PaintValue',
  },
  GraphicStyleSchema: {
    schema: IR.CascadingGraphicStyleSchema.clone(),
    label: 'GraphicStyle',
  },
  CascadingGraphicStyleSchema: {
    schema: IR.CascadingGraphicStyleSchema,
    label: 'CascadingGraphicStyle',
  },
  DropShadowSchema: {
    schema: IR.DropShadowSchema,
    label: 'DropShadow',
    url: '/kernel/visual/style/reference#irdropshadow--dropshadowschema',
  },
  GradientStopSchema: {
    schema: LinearGradientPaintSchema.shape.stops.element,
    label: 'GradientStop',
  },
  PaintSchema: { schema: IR.PaintSchema, label: 'Paint' },
  LinearGradientPaintSchema: {
    schema: LinearGradientPaintSchema,
    label: 'LinearGradientPaint',
  },
  RadialGradientPaintSchema: {
    schema: RadialGradientPaintSchema,
    label: 'RadialGradientPaint',
  },
  ConicGradientPaintSchema: {
    schema: ConicGradientPaintSchema,
    label: 'ConicGradientPaint',
  },
  PatternLineStyleSchema: {
    schema: PatternLineStyleSchema,
    label: 'PatternLineStyleSchema',
    url: '/kernel/visual/style/reference#patternlinestyleschema',
  },
  PatternLineStyleOverrideSchema: {
    schema: PatternLineStyleOverrideSchema,
    label: 'PatternLineStyleOverrideSchema',
    url: '/kernel/visual/style/reference#patternlinestyleoverrideschema',
  },
  PatternLineStyleCycleSchema: {
    schema: PatternLineStyleCycleSchema,
    label: 'PatternLineStyleCycleSchema',
    url: '/kernel/visual/style/reference#patternlinestylecycleschema',
  },
  PatternPaintSchema: {
    schema: PatternPaintSchema,
    label: 'PatternPaint',
    url: '/kernel/visual/style/reference#patternpaintschema',
  },
  ImagePaintSchema: {
    schema: ImagePaintSchema,
    label: 'ImagePaint',
  },

  ElementAnimationTrackSchema: {
    schema: IR.ElementAnimationTrackSchema,
    label: 'ElementAnimationTrack',
    url: '/kernel/visual/animation/reference#elementanimationtrackschema',
  },
  SceneAnimationTrackSchema: {
    schema: IR.SceneAnimationTrackSchema,
    label: 'SceneAnimationTrack',
    url: '/kernel/visual/animation/reference#sceneanimationtrackschema',
  },
  AnimationTrackSchema: {
    schema: IR.AnimationTrackSchema,
    label: 'AnimationTrack',
    url: '/kernel/visual/animation/reference#iranimationtrack--animationtrackschema',
  },

  EasingSchema: {
    schema: IR.AnimationTrackSchema.options[0].shape.easing.unwrap(),
    label: 'Easing',
  },
  TriggerSchema: {
    schema: IR.AnimationTrackSchema.options[0].shape.trigger.unwrap(),
    label: 'Trigger',
  },
  EventTriggerSchema: {
    schema: IR.AnimationTrackSchema.options[0].shape.trigger.unwrap().options[1],
    label: 'EventTrigger',
  },
  OriginSchema: {
    schema: IR.AnimationTrackSchema.options[0].shape.origin.unwrap(),
    label: 'Origin',
  },

  MoveStepSchema: {
    schema: MoveStepSchema,
    label: 'MoveStep',
    url: '/kernel/components/path/reference#movestepschema',
  },
  LineStepSchema: {
    schema: LineStepSchema,
    label: 'LineStep',
    url: '/kernel/components/path/reference#linestepschema',
  },
  AxisLineStepSchema: {
    schema: AxisLineStepSchema,
    label: 'AxisLineStep',
    url: '/kernel/components/path/reference#axislinestepschema',
  },
  FoldStepSchema: {
    schema: IR.FoldStepSchema,
    label: 'FoldStep',
    url: '/kernel/components/path/reference#foldstepschema',
  },
  CycleStepSchema: {
    schema: CycleStepSchema,
    label: 'CycleStep',
    url: '/kernel/components/path/reference#cyclestepschema',
  },
  CurveStepSchema: {
    schema: CurveStepSchema,
    label: 'CurveStep',
    url: '/kernel/components/path/reference#curvestepschema',
  },
  CubicStepSchema: {
    schema: CubicStepSchema,
    label: 'CubicStep',
    url: '/kernel/components/path/reference#cubicstepschema',
  },
  BendStepSchema: {
    schema: IR.BendStepSchema,
    label: 'BendStep',
    url: '/kernel/components/path/reference#bendstepschema',
  },
  ArcStepSchema: {
    schema: ArcStepSchema,
    label: 'ArcStep',
    url: '/kernel/components/path/reference#arcstepschema',
  },
  CircleSchema: { schema: CircleSchema, label: 'Circle', url: '/library/standard/shape/circle-ellipse#circleschema' },
  EllipseSchema: {
    schema: EllipseSchema,
    label: 'Ellipse',
    url: '/library/standard/shape/circle-ellipse#ellipseschema',
  },
  RectangleSchema: {
    schema: RectangleSchema,
    label: 'Rectangle',
    url: '/library/standard/shape/rectangle#rectangleschema',
  },
  PolygonSchema: {
    schema: PolygonSchema,
    label: 'Polygon',
    url: '/library/standard/shape/polygon#polygonschema',
  },
  StarSchema: { schema: StarSchema, label: 'Star', url: '/library/standard/shape/star#starschema' },
  ArcSchema: { schema: ArcSchema, label: 'Arc', url: '/library/standard/shape/arc-sector#irarc--arcschema' },
  SectorSchema: { schema: SectorSchema, label: 'Sector', url: '/library/standard/shape/arc-sector#sectorschema' },
  CirclePathStepSchema: {
    schema: CirclePathStepSchema,
    label: 'CirclePathStep',
    url: '/kernel/components/path/reference#circlepathstepschema',
  },
  EllipsePathStepSchema: {
    schema: EllipsePathStepSchema,
    label: 'EllipsePathStep',
    url: '/kernel/components/path/reference#ellipsepathstepschema',
  },
  RectangleStepSchema: {
    schema: RectangleStepSchema,
    label: 'RectangleStep',
    url: '/kernel/components/path/reference#rectanglestepschema',
  },
  SmoothStepSchema: {
    schema: IR.SmoothStepSchema,
    label: 'SmoothStep',
    url: '/kernel/components/path/reference#smoothstepschema',
  },

  RelativeTargetSchema: {
    schema: IR.TargetSchema.options[3],
    label: 'RelativeTarget',
  },
  RelativeAccumulateTargetSchema: {
    schema: IR.TargetSchema.options[4],
    label: 'RelativeAccumulateTarget',
  },

  MarkStyleSchema: {
    schema: MarkStyleSchema,
    label: 'MarkStyle',
    url: '/kernel/components/path/reference#markstyleschema',
  },
  ArrowDetailSchema: {
    schema: IR.ArrowDetailSchema,
    label: 'ArrowDetail',
    url: '/kernel/components/path/reference#arrowdetailschema',
  },
  ArrowStyleSchema: {
    schema: IR.ArrowStyleSchema,
    label: 'ArrowStyle',
    url: '/kernel/components/path/reference#arrowstyleschema',
  },

  FlexLayoutSchema: {
    schema: LayoutIR.FlexLayoutSchema,
    label: 'FlexLayout',
    url: '/library/layout/flex-layout/reference#irflexlayout--flexlayoutschema',
  },
  GridLayoutSchema: {
    schema: LayoutIR.GridLayoutSchema,
    label: 'GridLayout',
    url: '/library/layout/grid-layout/reference#irgridlayout--gridlayoutschema',
  },
  OverlayLayoutSchema: {
    schema: LayoutIR.OverlayLayoutSchema,
    label: 'OverlayLayout',
    url: '/library/layout/overlay-layout/reference#iroverlaylayout--overlaylayoutschema',
  },
  TrackLayoutSchema: {
    schema: LayoutIR.TrackLayoutSchema,
    label: 'TrackLayout',
    url: '/library/layout/track-layout/reference#irtracklayout--tracklayoutschema',
  },
  LayoutContainerBoxSchema: {
    schema: LayoutIR.LayoutContainerBoxSchema,
    label: 'LayoutContainerBox',
    url: '/library/layout/mechanics/reference#irlayoutcontainerbox--layoutcontainerboxschema',
  },
  LayoutSizeSchema: {
    schema: LayoutIR.LayoutSizeSchema,
    label: 'LayoutSize',
    url: '/library/layout/mechanics/reference#irlayoutsize--layoutsizeschema',
  },
  LayoutAxisSizeSchema: {
    schema: LayoutIR.LayoutAxisSizeSchema,
    label: 'LayoutAxisSize',
    url: '/library/layout/mechanics/reference#irlayoutaxissize--layoutaxissizeschema',
  },
  LayoutSelfPointSchema: {
    schema: LayoutIR.LayoutSelfPointSchema,
    label: 'LayoutSelfPoint',
    url: '/library/layout/mechanics/reference#irlayoutselfpoint--layoutselfpointschema',
  },
  LayoutTrackBreadthSchema: {
    schema: LayoutIR.LayoutTrackBreadthSchema,
    label: 'LayoutTrackBreadth',
    url: '/library/layout/mechanics/reference#irlayouttrackbreadth--layouttrackbreadthschema',
  },
  LayoutTrackSizeSchema: {
    schema: LayoutIR.LayoutTrackSizeSchema,
    label: 'LayoutTrackSize',
    url: '/library/layout/mechanics/reference#irlayouttracksize--layouttracksizeschema',
  },
  LayoutItemBaseSchema: {
    schema: LayoutIR.LayoutItemBaseSchema,
    label: 'LayoutItemBase',
    url: '/library/layout/mechanics/reference#irlayoutitembase--layoutitembaseschema',
  },
  LayoutItemSchema: {
    schema: LayoutIR.LayoutItemSchema,
    label: 'LayoutItem',
    url: '/library/layout/mechanics/reference#layoutitemschema',
  },
  LayoutArtifactSchema: {
    schema: LayoutIR.LayoutArtifactSchema,
    label: 'LayoutArtifact',
    url: '/library/layout/mechanics/reference#layoutartifact--layoutartifactschema',
  },
  LayoutArtifactContainerSchema: {
    schema: LayoutIR.LayoutArtifactContainerSchema,
    label: 'LayoutArtifactContainer',
    url: '/library/layout/mechanics/reference#layoutartifactcontainer--layoutartifactcontainerschema',
  },
  LayoutArtifactItemBaseSchema: {
    schema: LayoutIR.LayoutArtifactItemBaseSchema,
    label: 'LayoutArtifactItemBase',
    url: '/library/layout/mechanics/reference#layoutartifactitembase--layoutartifactitembaseschema',
  },
  LayoutArtifactRectSchema: {
    schema: LayoutIR.LayoutArtifactRectSchema,
    label: 'LayoutArtifactRect',
    url: '/library/layout/mechanics/reference#layoutartifactrect--layoutartifactrectschema',
  },
  LayoutSpacingArtifactSchema: {
    schema: LayoutIR.LayoutSpacingArtifactSchema,
    label: 'LayoutSpacingArtifact',
    url: '/library/layout/mechanics/reference#layoutspacingartifact--layoutspacingartifactschema',
  },
  LayoutTrackArtifactSchema: {
    schema: LayoutIR.LayoutTrackArtifactSchema,
    label: 'LayoutTrackArtifact',
    url: '/library/layout/mechanics/reference#layouttrackartifact--layouttrackartifactschema',
  },
  FlexLayoutArtifactSchema: {
    schema: LayoutIR.FlexLayoutArtifactSchema,
    label: 'FlexLayoutArtifact',
    url: '/library/layout/flex-layout/reference#flexlayoutartifact',
  },
  GridLayoutArtifactSchema: {
    schema: LayoutIR.GridLayoutArtifactSchema,
    label: 'GridLayoutArtifact',
    url: '/library/layout/grid-layout/reference#gridlayoutartifact',
  },
  OverlayLayoutArtifactSchema: {
    schema: LayoutIR.OverlayLayoutArtifactSchema,
    label: 'OverlayLayoutArtifact',
    url: '/library/layout/overlay-layout/reference#overlaylayoutartifact',
  },
  TrackLayoutArtifactSchema: {
    schema: LayoutIR.TrackLayoutArtifactSchema,
    label: 'TrackLayoutArtifact',
    url: '/library/layout/track-layout/reference#tracklayoutartifact',
  },
  AxesSchema: {
    schema: StandardPresentationIR.AxesSchema,
    label: 'Axes',
    url: '/library/standard/presentation/axes#axesschema',
  },
  GridSchema: {
    schema: StandardPresentationIR.GridSchema,
    label: 'Grid',
    url: '/library/standard/presentation/grid#gridschema',
    localizations: { zh: GridSchemaZhLocalization },
  },
  GridLineDirectionSchema: {
    schema: StandardPresentationIR.GridLineDirectionSchema,
    label: 'IRGridLine',
    url: '/library/standard/presentation/grid#irgridline--gridlinedirectionschema',
    localizations: { zh: GridLineSchemaZhLocalization },
  },
  LegendSchema: {
    schema: StandardPresentationIR.LegendSchema,
    label: 'Legend',
    url: '/library/standard/presentation/legend#legendschema',
    localizations: { zh: LegendSchemaZhLocalization },
  },
  TreeSchema: {
    schema: StandardCollectionIR.TreeSchema,
    label: 'Tree',
    url: '/library/standard/collection/tree#treeschema',
  },
  QueueSchema: {
    schema: StandardCollectionIR.QueueSchema,
    label: 'Queue',
    url: '/library/standard/collection/queue#queueschema',
  },
  StackSchema: {
    schema: StandardCollectionIR.StackSchema,
    label: 'Stack',
    url: '/library/standard/collection/stack#stackschema',
  },
  ChainSchema: {
    schema: StandardCollectionIR.ChainSchema,
    label: 'Chain',
    url: '/library/standard/collection/chain#chainschema',
  },
  MatrixSchema: {
    schema: StandardCollectionIR.MatrixSchema,
    label: 'Matrix',
    url: '/library/standard/collection/matrix#matrixschema',
  },
  ArraySchema: {
    schema: StandardCollectionIR.ArraySchema,
    label: 'Array',
    url: '/library/standard/collection/array#arrayschema',
  },
  MapSchema: {
    schema: StandardCollectionIR.MapSchema,
    label: 'Map',
    url: '/library/standard/collection/map#mapschema',
  },
  SurfaceSchema: {
    schema: StandardPresentationIR.SurfaceSchema,
    label: 'Surface',
    url: '/library/standard/presentation/surface#surfaceschema',
  },

  BranchDiagramSchema: {
    schema: BranchIR.BranchDiagramSchema,
    label: 'BranchDiagram',
    url: '/diagram/lane/branch/reference#branchdiagramschema',
  },
  BranchNodeSchema: {
    schema: BranchIR.BranchNodeSchema,
    label: 'BranchNode',
    url: '/diagram/lane/branch/reference#irbranchnode--branchnodeschema',
  },
  BranchSchema: {
    schema: BranchIR.BranchSchema,
    label: 'Branch',
    url: '/diagram/lane/branch/reference#irbranch--branchschema',
  },
  BranchLayoutIntentSchema: {
    schema: BranchIR.BranchLayoutIntentSchema,
    label: 'BranchLayoutIntent',
    url: '/diagram/lane/branch/reference#irbranchlayoutintent--branchlayoutintentschema',
  },
  BranchDiagramArtifactSchema: {
    schema: BranchIR.BranchDiagramArtifactSchema,
    label: 'BranchDiagramArtifact',
    url: '/diagram/lane/branch/reference',
  },
  BranchNodeLayoutSchema: {
    schema: BranchIR.BranchNodeLayoutSchema,
    label: 'BranchNodeLayout',
    url: '/diagram/lane/branch/reference#branchnodelayoutschema',
  },
  FlowDiagramSchema: {
    schema: FlowIR.FlowDiagramSchema,
    label: 'FlowDiagram',
    url: '/diagram/link/flow/reference#flowdiagramschema',
  },
  FlowNodeSchema: {
    schema: FlowIR.FlowNodeSchema,
    label: 'FlowNode',
    url: '/diagram/link/flow/reference#flownodeschema',
  },
  FlowGroupSchema: {
    schema: FlowIR.FlowGroupSchema,
    label: 'FlowGroup',
    url: '/diagram/link/flow/reference#flowgroupschema',
  },
  FlowLayoutSchema: {
    schema: FlowIR.FlowLayoutSchema,
    label: 'FlowLayout',
    url: '/diagram/link/flow/reference#flowlayoutschema',
  },
  FlowEndpointSchema: {
    schema: FlowIR.FlowEndpointSchema,
    label: 'FlowEndpoint',
    url: '/diagram/link/flow/reference#irflowendpoint--flowendpointschema',
  },
  FlowEndpointTargetSchema: {
    schema: FlowIR.FlowEndpointTargetSchema,
    label: 'FlowEndpointTarget',
    url: '/diagram/link/flow/reference#flowendpointtarget--flowendpointtargetschema',
  },
  FlowEdgeSchema: {
    schema: FlowIR.FlowEdgeSchema,
    label: 'FlowEdge',
    url: '/diagram/link/flow/reference#flowedgeschema',
  },
  FlowRoutingSchema: {
    schema: FlowIR.FlowRoutingSchema,
    label: 'FlowRouting',
    url: '/diagram/link/flow/reference#flowroutingschema',
  },
  FlowDefaultsSchema: {
    schema: FlowIR.FlowDefaultsSchema,
    label: 'FlowDefaults',
    url: '/diagram/link/flow/reference#flowdefaultsschema',
  },
  FlowDiagramArtifactSchema: {
    schema: FlowIR.FlowDiagramArtifactSchema,
    label: 'FlowDiagramArtifact',
    url: '/diagram/link/flow/reference#flowdiagramartifact',
  },
  CodeBlockFieldsSchema: {
    schema: StandardBlock.CodeBlockFieldsSchema,
    label: 'CodeBlockProps',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodeBlockFieldsSchema },
  },
  CodeParameterSchema: {
    schema: StandardBlock.CodeParameterSchema,
    label: 'CodeParameter',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodeParameterSchema },
  },
  CodeSignatureSchema: {
    schema: StandardBlock.CodeSignatureSchema,
    label: 'CodeSignature',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodeSignatureSchema },
  },
  CodePropertySchema: {
    schema: StandardBlock.CodePropertySchema,
    label: 'CodeProperty',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodePropertySchema },
  },
  CodeMethodSchema: {
    schema: StandardBlock.CodeMethodSchema,
    label: 'CodeMethod',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodeMethodSchema },
  },
  CodeLogicSchema: {
    schema: StandardBlock.CodeLogicSchema,
    label: 'CodeLogic',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.CodeLogicSchema },
  },
  BlockSchema: {
    schema: StandardBlock.BlockSchema,
    label: 'Block',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.BlockSchema },
  },
  BlockHeaderSchema: {
    schema: StandardBlock.BlockHeaderSchema,
    label: 'BlockHeader',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.BlockHeaderSchema },
  },
  BlockSectionSchema: {
    schema: StandardBlock.BlockSectionSchema,
    label: 'BlockSection',
    url: '/library/standard/block/reference',
    localizations: { zh: standardSchemaLocalizations.BlockSectionSchema },
  },
  TableSchema: {
    schema: IRTable.TableSchema,
    label: 'Table',
    url: '/viz/table/reference/contract-table#tableschema',
  },
  DetailTableSchema: {
    schema: IRTable.DetailTableSchema,
    label: 'DetailTable',
    url: '/viz/table/reference/contract-detail#detailtableschema',
  },
  ManualTableSchema: {
    schema: IRTable.ManualTableSchema,
    label: 'ManualTable',
    url: '/viz/table/reference/contract-table#manualtableschema',
  },
  CustomTableSchema: {
    schema: IRTable.CustomTableSchema,
    label: 'CustomTable',
    url: '/viz/table/reference/contract-table#customtableschema',
  },
  ManualTableCellSchema: {
    schema: IRTable.ManualTableCellSchema,
    label: 'ManualTableCell',
    url: '/viz/table/reference/contract-table#manualtablecellschema',
  },
  TableCellPayloadSchema: {
    schema: IRTable.TableCellPayloadSchema,
    label: 'TableCellPayload',
    url: '/viz/table/reference/contract-table#tablecellpayloadschema',
  },
  TableCellValuePayloadSchema: {
    schema: IRTable.TableCellValuePayloadSchema,
    label: 'TableCellValuePayload',
    url: '/viz/table/reference/contract-table#tablecellvaluepayloadschema',
  },
  TableCellContentPayloadSchema: {
    schema: IRTable.TableCellContentPayloadSchema,
    label: 'TableCellContentPayload',
    url: '/viz/table/reference/contract-table#tablecellcontentpayloadschema',
  },
  TablePresentationReferenceSchema: {
    schema: IRTable.TablePresentationReferenceSchema,
    label: 'TablePresentationReference',
    url: '/viz/table/reference/contract-table#tablepresentationreferenceschema',
  },
  TableFormatterReferenceSchema: {
    schema: IRTable.TableFormatterReferenceSchema,
    label: 'TableFormatterReference',
    url: '/viz/table/reference/contract-table#tableformatterreferenceschema',
  },
  TableCellSelectorSchema: {
    schema: IRTable.TableCellSelectorSchema,
    label: 'TableCellSelector',
    url: '/viz/table/reference/contract-table#tablecellselectorschema',
  },
  TableCellRuleSchema: {
    schema: IRTable.TableCellRuleSchema,
    label: 'TableCellRule',
    url: '/viz/table/reference/contract-table#tablecellruleschema',
  },
  TableCellVisualEncodingSchema: {
    schema: IRTable.TableCellVisualEncodingSchema,
    label: 'TableCellVisualEncoding',
    url: '/viz/table/reference/contract-table#tablecellvisualencodingschema',
  },
  TableCellBackgroundDefaultsSchema: {
    schema: IRTable.TableCellBackgroundDefaultsSchema,
    label: 'TableCellBackgroundDefaults',
    url: '/viz/table/reference/contract-table#tablecellbackgrounddefaultsschema',
  },
  TableCellStyleDefaultsSchema: {
    schema: IRTable.TableCellStyleDefaultsSchema,
    label: 'TableCellStyleDefaults',
    url: '/viz/table/reference/contract-table#tablecellstyledefaultsschema',
  },
  TableStyleDefaultsSchema: {
    schema: IRTable.TableStyleDefaultsSchema,
    label: 'TableStyleDefaults',
    url: '/viz/table/reference/contract-table#tablestyledefaultsschema',
  },
  TableVisualDefaultsSchema: {
    schema: IRTable.TableVisualDefaultsSchema,
    label: 'TableVisualDefaults',
    url: '/viz/table/reference/contract-table#tablevisualdefaultsschema',
  },
  TableLayoutDefaultsSchema: {
    schema: IRTable.TableLayoutDefaultsSchema,
    label: 'TableLayoutDefaults',
    url: '/viz/table/reference/contract-table#tablelayoutdefaultsschema',
  },
  TableDefaultsSchema: {
    schema: IRTable.TableDefaultsSchema,
    label: 'TableDefaults',
    url: '/viz/table/reference/contract-table#tabledefaultsschema',
  },
  TableCellSpanSchema: {
    schema: IRTable.TableCellSpanSchema,
    label: 'TableCellSpan',
    url: '/viz/table/reference/contract-layout#tablecellspanschema',
  },
  TableCellLayoutSchema: {
    schema: IRTable.TableCellLayoutSchema,
    label: 'CompiledTableCellLayout',
    url: '/viz/table/reference/contract-layout#tablecelllayoutschema',
  },
  TableCellFitPolicySchema: {
    schema: IRTable.TableCellFitPolicySchema,
    label: 'TableCellFitPolicy',
    url: '/viz/table/reference/contract-layout#tablecellfitpolicyschema',
  },
  TableCellOverflowPolicySchema: {
    schema: IRTable.TableCellOverflowPolicySchema,
    label: 'TableCellOverflowPolicy',
    url: '/viz/table/reference/contract-layout#tablecelloverflowpolicyschema',
  },
  TableLayoutSchema: {
    schema: IRTable.TableLayoutSchema,
    label: 'CompiledTableLayout',
    url: '/viz/table/reference/contract-layout#tablelayoutschema',
  },
  TableFixedTrackSizeSchema: {
    schema: IRTable.TableFixedTrackSizeSchema,
    label: 'TableFixedTrackSize',
    url: '/viz/table/reference/contract-layout#tablefixedtracksizeschema',
  },
  TableAutoTrackSizeSchema: {
    schema: IRTable.TableAutoTrackSizeSchema,
    label: 'TableAutoTrackSize',
    url: '/viz/table/reference/contract-layout#tableautotracksizeschema',
  },
  TableFractionTrackSizeSchema: {
    schema: IRTable.TableFractionTrackSizeSchema,
    label: 'TableFractionTrackSize',
    url: '/viz/table/reference/contract-layout#tablefractiontracksizeschema',
  },
  TableMinmaxTrackSizeSchema: {
    schema: IRTable.TableMinmaxTrackSizeSchema,
    label: 'TableMinmaxTrackSize',
    url: '/viz/table/reference/contract-layout#tableminmaxtracksizeschema',
  },
  TableTrackSizeSchema: {
    schema: IRTable.TableTrackSizeSchema,
    label: 'TableTrackSize',
    url: '/viz/table/reference/contract-layout#tabletracksizeschema',
  },
  TableTrackOverrideSchema: {
    schema: IRTable.TableTrackOverrideSchema,
    label: 'TableTrackOverride',
    url: '/viz/table/reference/contract-layout#tabletrackoverrideschema',
  },
  TableTrackOverridesSchema: {
    schema: IRTable.TableTrackOverridesSchema,
    label: 'TableTrackOverrides',
    url: '/viz/table/reference/contract-layout#tabletrackoverridesschema',
  },
  TableNoBorderSchema: {
    schema: IRTable.TableNoBorderSchema,
    label: 'TableNoBorder',
    url: '/viz/table/reference/contract-layout#tablenoborderschema',
  },
  TableLineBorderSchema: {
    schema: IRTable.TableLineBorderSchema,
    label: 'TableLineBorder',
    url: '/viz/table/reference/contract-layout#tablelineborderschema',
  },
  TableBorderSchema: {
    schema: IRTable.TableBorderSchema,
    label: 'TableBorder',
    url: '/viz/table/reference/contract-layout#tableborderschema',
  },
  TableCellBordersSchema: {
    schema: IRTable.TableCellBordersSchema,
    label: 'TableCellBorders',
    url: '/viz/table/reference/contract-layout#tablecellbordersschema',
  },
  TableOuterBordersSchema: {
    schema: IRTable.TableOuterBordersSchema,
    label: 'TableOuterBorders',
    url: '/viz/table/reference/contract-layout#tableouterbordersschema',
  },
  TableBordersSchema: {
    schema: IRTable.TableBordersSchema,
    label: 'TableBorders',
    url: '/viz/table/reference/contract-layout#tablebordersschema',
  },
  TableLayoutManifestSchema: {
    schema: IRTable.TableLayoutManifestSchema,
    label: 'TableLayoutManifest',
    url: '/viz/table/reference/manifest#tablelayoutmanifestschema',
  },
  TableTrackManifestEntrySchema: {
    schema: IRTable.TableTrackManifestEntrySchema,
    label: 'TableTrackManifestEntry',
    url: '/viz/table/reference/manifest#tabletrackmanifestentryschema',
  },
  TableCellManifestEntrySchema: {
    schema: IRTable.TableCellManifestEntrySchema,
    label: 'TableCellManifestEntry',
    url: '/viz/table/reference/manifest#tablecellmanifestentryschema',
  },
  TableBorderLineSchema: {
    schema: IRTable.TableBorderLineSchema,
    label: 'TableBorderLine',
    url: '/viz/table/reference/manifest#tableborderlineschema',
  },
  TableBorderSourceSchema: {
    schema: IRTable.TableBorderSourceSchema,
    label: 'TableBorderSource',
    url: '/viz/table/reference/manifest#tablebordersourceschema',
  },
  TableNoBorderContributionSchema: {
    schema: IRTable.TableNoBorderContributionSchema,
    label: 'TableNoBorderContribution',
    url: '/viz/table/reference/manifest#tablenobordercontributionschema',
  },
  TableLineBorderContributionSchema: {
    schema: IRTable.TableLineBorderContributionSchema,
    label: 'TableLineBorderContribution',
    url: '/viz/table/reference/manifest#tablelinebordercontributionschema',
  },
  TableBorderContributionSchema: {
    schema: IRTable.TableBorderContributionSchema,
    label: 'TableBorderContribution',
    url: '/viz/table/reference/manifest#tablebordercontributionschema',
  },
  TableBorderManifestAtomSchema: {
    schema: IRTable.TableBorderManifestAtomSchema,
    label: 'TableBorderManifestAtom',
    url: '/viz/table/reference/manifest#tablebordermanifestatomschema',
  },
  TableBorderManifestEntrySchema: {
    schema: IRTable.TableBorderManifestEntrySchema,
    label: 'TableBorderManifestEntry',
    url: '/viz/table/reference/manifest#tablebordermanifestentryschema',
  },
  TableBorderPathMetaSchema: {
    schema: IRTable.TableBorderPathMetaSchema,
    label: 'TableBorderPathMeta',
    url: '/viz/table/reference/manifest#tableborderpathmetaschema',
  },
  TableBorderLocatorEntrySchema: {
    schema: IRTable.TableBorderLocatorEntrySchema,
    label: 'TableBorderLocatorEntry',
    url: '/viz/table/reference/manifest#tableborderlocatorentryschema',
  },
  DetailTableStructureSchema: {
    schema: IRTable.DetailTableStructureSchema,
    label: 'DetailTableStructure',
    url: '/viz/table/reference/contract-detail#detailtablestructureschema',
  },
  TableDetailColumnSchema: {
    schema: IRTable.TableDetailColumnSchema,
    label: 'TableDetailColumn',
    url: '/viz/table/reference/contract-detail#tabledetailcolumnschema',
  },

  DataReferenceSchema: {
    schema: DataIR.DataReferenceSchema,
    label: 'DataReference',
    url: '/viz/data/model/reference#irdatareference--datareferenceschema',
  },
  DataModelSchema: {
    schema: DataIR.DataModelSchema,
    label: 'DataModel',
    url: '/viz/data/model/reference#irdatamodel--datamodelschema',
  },
  FieldDefinitionSchema: {
    schema: DataIR.FieldDefinitionSchema,
    label: 'FieldDefinition',
    url: '/viz/data/model/reference#irdatafielddefinition--fielddefinitionschema',
  },
  CustomDataTransformSchema: {
    schema: DataIR.CustomDataTransformSchema,
    label: 'CustomDataTransform',
    url: '/viz/data/transform/reference#customdatatransformschema',
  },
  QuantileBandReducerOperationSchema: {
    schema: QuantileBandReducerOperationSchema,
    label: 'QuantileBandReducerOperation',
    url: '/viz/data/operators/reducer',
  },
  QuantileBandOutputsSchema: {
    schema: QuantileBandOutputsSchema,
    label: 'QuantileBandOutputs',
    url: '/viz/data/operators/reducer',
  },
  QuantileBandPointOutputSchema: {
    schema: QuantileBandPointOutputSchema,
    label: 'QuantileBandPointOutput',
    url: '/viz/data/operators/reducer',
  },
  QuantileBandWhiskerSchema: {
    schema: QuantileBandWhiskerSchema,
    label: 'QuantileBandWhisker',
    url: '/viz/data/operators/reducer',
  },
  OrderBySchema: {
    schema: DataIR.OrderBySchema,
    label: 'OrderBy',
    url: '/viz/data/operators/selector',
  },
  OutsideQuantileBandSelectorOperationSchema: {
    schema: OutsideQuantileBandSelectorOperationSchema,
    label: 'OutsideQuantileBandSelectorOperation',
    url: '/viz/data/operators/selector',
  },
  OutsideQuantileBandBoundarySchema: {
    schema: OutsideQuantileBandBoundarySchema,
    label: 'OutsideQuantileBandBoundary',
    url: '/viz/data/operators/selector',
  },
  DataExecutionSchema: {
    schema: DataIR.DataExecutionSchema,
    label: 'DataExecution',
    url: '/viz/data/transform/reference#irdataexecution--dataexecutionschema',
  },
  DataTransformDeclarationSchema: {
    schema: DataIR.DataTransformDeclarationSchema,
    label: 'DataTransformDeclaration',
    url: '/viz/data/transform/reference#irdatatransformdeclaration--datatransformdeclarationschema',
  },
  DataTransformSchema: {
    schema: DataIR.DataTransformSchema,
    label: 'DataTransform',
    url: '/viz/data/transform/reference#irdatatransform--datatransformschema',
  },
  SortParamsSchema: {
    schema: SortTransformSchema.shape.params,
    label: 'SortParams',
    url: '/viz/data/transforms/row',
  },
  SummarizeParamsSchema: {
    schema: SummarizeTransformSchema.shape.params,
    label: 'SummarizeParams',
    url: '/viz/data/transforms/aggregation',
  },
  SelectParamsSchema: {
    schema: SelectTransformSchema.shape.params,
    label: 'SelectParams',
    url: '/viz/data/transforms/row',
  },
  AnnotateParamsSchema: {
    schema: AnnotateTransformSchema.shape.params,
    label: 'AnnotateParams',
    url: '/viz/data/transforms/aggregation',
  },
  StackParamsSchema: {
    schema: StackTransformSchema.shape.params,
    label: 'StackParams',
    url: '/viz/data/transforms/derivation',
  },
  BinParamsSchema: {
    schema: BinTransformSchema.shape.params,
    label: 'BinParams',
    url: '/viz/data/transforms/distribution',
  },
  NormalizeParamsSchema: {
    schema: NormalizeTransformSchema.shape.params,
    label: 'NormalizeParams',
    url: '/viz/data/transforms/derivation',
  },
  DeriveIntervalParamsSchema: {
    schema: DeriveIntervalTransformSchema.shape.params,
    label: 'DeriveIntervalParams',
    url: '/viz/data/transforms/derivation',
  },
  RelateParamsSchema: {
    schema: RelateTransformSchema.shape.params,
    label: 'RelateParams',
    url: '/viz/data/transforms/relation',
  },
  JitterParamsSchema: {
    schema: JitterTransformSchema.shape.params,
    label: 'JitterParams',
    url: '/viz/data/transforms/derivation',
  },
  DensityParamsSchema: {
    schema: DensityTransformSchema.shape.params,
    label: 'DensityParams',
    url: '/viz/data/transforms/distribution',
  },
  SmoothParamsSchema: {
    schema: DataIR.SmoothParamsSchema,
    label: 'SmoothParams',
    url: '/viz/data/transforms/trend',
  },
  SortTransformSchema: {
    schema: SortTransformSchema,
    label: 'SortTransform',
    url: '/viz/data/transforms/row',
  },
  SummarizeTransformSchema: {
    schema: SummarizeTransformSchema,
    label: 'SummarizeTransform',
    url: '/viz/data/transforms/aggregation',
  },
  SelectTransformSchema: {
    schema: SelectTransformSchema,
    label: 'SelectTransform',
    url: '/viz/data/transforms/row',
  },
  AnnotateTransformSchema: {
    schema: AnnotateTransformSchema,
    label: 'AnnotateTransform',
    url: '/viz/data/transforms/aggregation',
  },
  ReducerMetricsSchema: {
    schema: DataIR.ReducerMetricsSchema,
    label: 'ReducerMetrics',
    url: '/viz/data/transform/reference#irdatareducermetrics--reducermetricsschema',
  },
  ReducerOperationSchema: {
    schema: DataIR.ReducerOperationSchema,
    label: 'ReducerOperation',
    url: '/viz/data/transform/reference#irdatareduceroperation--reduceroperationschema',
  },
  SelectorOperationSchema: {
    schema: DataIR.SelectorOperationSchema,
    label: 'SelectorOperation',
    url: '/viz/data/transform/reference#irdataselectoroperation--selectoroperationschema',
  },
  'SelectorOperationSchema.min': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'min')!,
    label: 'SelectorOperationSchema.min',
    url: '/viz/data/operators/selector#irdataselectoroperation--selectoroperationschemamin--selectoroperationschemamax',
  },
  'SelectorOperationSchema.max': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'max')!,
    label: 'SelectorOperationSchema.max',
    url: '/viz/data/operators/selector#irdataselectoroperation--selectoroperationschemamin--selectoroperationschemamax',
  },
  'SelectorOperationSchema.first': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'first')!,
    label: 'SelectorOperationSchema.first',
    url: '/viz/data/operators/selector#irdataselectoroperation--irdataorderby--selectoroperationschemafirst--selectoroperationschemalast--orderbyschema',
  },
  'SelectorOperationSchema.last': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'last')!,
    label: 'SelectorOperationSchema.last',
    url: '/viz/data/operators/selector#irdataselectoroperation--irdataorderby--selectoroperationschemafirst--selectoroperationschemalast--orderbyschema',
  },
  'SelectorOperationSchema.top': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'top')!,
    label: 'SelectorOperationSchema.top',
    url: '/viz/data/operators/selector#irdataselectoroperation--selectoroperationschematop--selectoroperationschemabottom',
  },
  'SelectorOperationSchema.bottom': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'bottom')!,
    label: 'SelectorOperationSchema.bottom',
    url: '/viz/data/operators/selector#irdataselectoroperation--selectoroperationschematop--selectoroperationschemabottom',
  },
  'SelectorOperationSchema.nth': {
    schema: DataIR.SelectorOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'nth')!,
    label: 'SelectorOperationSchema.nth',
    url: '/viz/data/operators/selector#irdataselectoroperation--irdataorderby--selectoroperationschemanth--orderbyschema',
  },
  'ReducerOperationSchema.count': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'count')!,
    label: 'ReducerOperationSchema.count',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemacount',
  },
  'ReducerOperationSchema.sum': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'sum')!,
    label: 'ReducerOperationSchema.sum',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemasum',
  },
  'ReducerOperationSchema.mean': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'mean')!,
    label: 'ReducerOperationSchema.mean',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemamean--reduceroperationschemamedian',
  },
  'ReducerOperationSchema.median': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'median')!,
    label: 'ReducerOperationSchema.median',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemamean--reduceroperationschemamedian',
  },
  'ReducerOperationSchema.min': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'min')!,
    label: 'ReducerOperationSchema.min',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemamin--reduceroperationschemamax',
  },
  'ReducerOperationSchema.max': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'max')!,
    label: 'ReducerOperationSchema.max',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemamin--reduceroperationschemamax',
  },
  'ReducerOperationSchema.extent': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'extent')!,
    label: 'ReducerOperationSchema.extent',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemaextent',
  },
  'ReducerOperationSchema.quantile': {
    schema: DataIR.ReducerOperationSchema.options[0].options.find(schema => schema.shape.kind.value === 'quantile')!,
    label: 'ReducerOperationSchema.quantile',
    url: '/viz/data/operators/reducer#irdatareduceroperation--reduceroperationschemaquantile',
  },
  'BuiltinRegression.linear': {
    schema: LinearRegressionMethodSchema,
    label: 'BuiltinRegression.linear',
    url: '/viz/data/operators/regression#builtin_regression_method_schemaslinear',
  },
  'BuiltinRegression.quadratic': {
    schema: QuadraticRegressionMethodSchema,
    label: 'BuiltinRegression.quadratic',
    url: '/viz/data/operators/regression#builtin_regression_method_schemasquadratic',
  },
  'BuiltinRegression.polynomial': {
    schema: PolynomialRegressionMethodSchema,
    label: 'BuiltinRegression.polynomial',
    url: '/viz/data/operators/regression#builtin_regression_method_schemaspolynomial',
  },
  'BuiltinRegression.logarithmic': {
    schema: LogarithmicRegressionMethodSchema,
    label: 'BuiltinRegression.logarithmic',
    url: '/viz/data/operators/regression#builtin_regression_method_schemaslogarithmic',
  },
  'BuiltinRegression.exponential': {
    schema: ExponentialRegressionMethodSchema,
    label: 'BuiltinRegression.exponential',
    url: '/viz/data/operators/regression#builtin_regression_method_schemasexponential',
  },
  'BuiltinRegression.power': {
    schema: PowerRegressionMethodSchema,
    label: 'BuiltinRegression.power',
    url: '/viz/data/operators/regression#builtin_regression_method_schemaspower',
  },
  AnnotateSelectorSchema: {
    schema: AnnotateSelectorSchema,
    label: 'AnnotateSelector',
    url: '/viz/data/transforms/aggregation',
  },

  PlotSchema: {
    schema: IRPlot.PlotSchema,
    label: 'Plot',
    url: '/viz/plot/runtime#plotschema',
  },
  PlotDataExecutionSchema: {
    schema: IRPlot.PlotDataExecutionSchema,
    label: 'PlotDataExecution',
    url: '/viz/plot/runtime#plotdataexecutionschema',
  },
  PlotScopedDataExecutionSchema: {
    schema: IRPlot.PlotScopedDataExecutionSchema,
    label: 'PlotScopedDataExecution',
    url: '/viz/plot/runtime#plotscopeddataexecutionschema',
  },
  PlotViewSchema: {
    schema: IRPlot.PlotViewSchema,
    label: 'PlotView',
    url: '/viz/plot/coordinate/reference#plotviewschema',
  },
  CoordinateViewSchema: {
    schema: IRPlot.CoordinateViewSchema,
    label: 'CoordinateView',
    url: '/viz/plot/coordinate/reference#coordinateviewschema',
  },
  PlotFacetConfigurationSchema: {
    schema: IRPlot.PlotFacetConfigurationSchema,
    label: 'PlotFacetConfiguration',
    url: '/viz/plot/coordinate/reference#plotfacetconfigurationschema',
  },
  FacetArrangementSchema: {
    schema: IRPlot.FacetArrangementSchema,
    label: 'FacetArrangement',
    url: '/viz/plot/coordinate/reference#facetarrangementschema',
  },
  TrackArrangementSchema: {
    schema: IRPlot.TrackArrangementSchema,
    label: 'TrackArrangement',
    url: '/viz/plot/coordinate/reference#trackarrangementschema',
  },
  ChannelSchema: {
    schema: IRPlot.ChannelSchema,
    label: 'Channel',
    url: '/viz/plot/channel/reference#channelschema',
  },
  CustomChannelBindingsSchema: {
    schema: IRPlot.CustomChannelBindingsSchema,
    label: 'CustomChannelBindings',
    url: '/viz/plot/channel/reference#customchannelbindingsschema',
  },
  Position1DEncodingSchema: {
    schema: IRPlot.Position1DEncodingSchema,
    label: 'Position1DEncoding',
    url: '/viz/plot/channel/reference#position1dencodingschema',
  },
  Position2DEncodingSchema: {
    schema: IRPlot.Position2DEncodingSchema,
    label: 'Position2DEncoding',
    url: '/viz/plot/channel/reference#position2dencodingschema',
  },
  Position3DEncodingSchema: {
    schema: IRPlot.Position3DEncodingSchema,
    label: 'Position3DEncoding',
    url: '/viz/plot/channel/reference#position3dencodingschema',
  },
  PositionEncodingSchema: {
    schema: IRPlot.PositionEncodingSchema,
    label: 'PositionEncoding',
    url: '/viz/plot/channel/reference#positionencodingschema',
  },
  VisualEncodingSchema: {
    schema: IRPlot.VisualEncodingSchema,
    label: 'VisualEncoding',
    url: '/viz/plot/channel/reference#visualencodingschema',
  },
  LabelFontEncodingSchema: {
    schema: IRPlot.LabelFontEncodingSchema,
    label: 'LabelFontEncoding',
    url: '/viz/plot/channel/reference#labelfontencodingschema',
  },
  NodeLabelEncodingSchema: {
    schema: IRPlot.NodeLabelEncodingSchema,
    label: 'NodeLabelEncoding',
    url: '/viz/plot/channel/reference#nodelabelencodingschema',
  },
  LabelEncodingSchema: {
    schema: IRPlot.LabelEncodingSchema,
    label: 'LabelEncoding',
    url: '/viz/plot/channel/reference#labelencodingschema',
  },
  OpacityEncodingSchema: {
    schema: IRPlot.OpacityEncodingSchema,
    label: 'OpacityEncoding',
    url: '/viz/plot/channel/reference#opacityencodingschema',
  },
  NodeEncodingSchema: {
    schema: IRPlot.NodeEncodingSchema,
    label: 'NodeEncoding',
    url: '/viz/plot/channel/reference#nodeencodingschema',
  },
  PathEncodingSchema: {
    schema: IRPlot.PathEncodingSchema,
    label: 'PathEncoding',
    url: '/viz/plot/channel/reference#pathencodingschema',
  },
  PathMarkEncodingSchema: {
    schema: IRPlot.PathMarkEncodingSchema,
    label: 'PathMarkEncoding',
    url: '/viz/plot/channel/reference#pathmarkencodingschema',
  },
  LinkMarkEncodingSchema: {
    schema: IRPlot.LinkMarkEncodingSchema,
    label: 'LinkMarkEncoding',
    url: '/viz/plot/channel/reference#linkmarkencodingschema',
  },
  IntervalMarkEncodingSchema: {
    schema: IRPlot.IntervalMarkEncodingSchema,
    label: 'IntervalMarkEncoding',
    url: '/viz/plot/channel/reference#intervalmarkencodingschema',
  },
  PlotPointMarkEncodingSchema: {
    schema: IRPlot.PointMarkEncodingSchema,
    label: 'PointMarkEncoding',
    url: '/viz/plot/channel/reference#pointmarkencodingschema',
  },
  MarkNodeLabelSchema: {
    schema: IRPlot.MarkNodeLabelSchema,
    label: 'MarkNodeLabel',
    url: '/viz/plot/mark/point#marknodelabelschema',
  },
  MarkPathLabelSchema: {
    schema: IRPlot.MarkPathLabelSchema,
    label: 'MarkPathLabel',
    url: '/viz/plot/mark/path#markpathlabelschema',
  },
  StackTransformSchema: {
    schema: StackTransformSchema,
    label: 'StackTransform',
    url: '/viz/data/transforms/derivation',
  },
  BinTransformSchema: {
    schema: BinTransformSchema,
    label: 'BinTransform',
    url: '/viz/data/transforms/distribution',
  },
  RelateTransformSchema: {
    schema: RelateTransformSchema,
    label: 'RelateTransform',
    url: '/viz/data/transforms/relation',
  },
  EndpointProjectionSchema: {
    schema: EndpointProjectionSchema,
    label: 'EndpointProjection',
    url: '/viz/data/transforms/relation',
  },
  PairMeasureOperationSchema: {
    schema: PairMeasureOperationSchema,
    label: 'PairMeasureOperation',
    url: '/viz/data/transforms/relation',
  },
  NormalizeTransformSchema: {
    schema: NormalizeTransformSchema,
    label: 'NormalizeTransform',
    url: '/viz/data/transforms/derivation',
  },
  DeriveIntervalTransformSchema: {
    schema: DeriveIntervalTransformSchema,
    label: 'DeriveIntervalTransform',
    url: '/viz/data/transforms/derivation',
  },
  JitterTransformSchema: {
    schema: JitterTransformSchema,
    label: 'JitterTransform',
    url: '/viz/data/transforms/derivation',
  },
  DensityTransformSchema: {
    schema: DensityTransformSchema,
    label: 'DensityTransform',
    url: '/viz/data/transforms/distribution',
  },
  DensityBandwidthSchema: {
    schema: DensityBandwidthSchema,
    label: 'DensityBandwidth',
    url: '/viz/data/transforms/distribution',
  },
  SmoothTransformSchema: {
    schema: SmoothTransformSchema,
    label: 'SmoothTransform',
    url: '/viz/data/transforms/trend',
  },
  DataRegressionMethodSchema: {
    schema: DataIR.DataRegressionMethodSchema,
    label: 'DataRegressionMethod',
    url: '/viz/data/transform/reference#irdataregressionmethod--dataregressionmethodschema',
  },
  MarkSchema: {
    schema: IRPlot.MarkSchema,
    label: 'Mark',
    url: '/viz/plot/mark#markschema',
  },
  MarkPlacementSchema: {
    schema: IRPlot.MarkPlacementSchema,
    label: 'MarkPlacement',
    url: '/viz/plot/mark#markplacementschema',
  },
  AdjustmentOperationSchema: {
    schema: IRPlot.AdjustmentOperationSchema,
    label: 'AdjustmentOperation',
    url: '/viz/plot/mark#adjustmentoperationschema',
  },
  JitterAdjustmentSchema: {
    schema: IRPlot.JitterAdjustmentSchema,
    label: 'JitterAdjustment',
    url: '/viz/plot/mark#jitteradjustmentschema',
  },
  PlotRandomDistributionSchema: {
    schema: IRPlot.PlotRandomDistributionSchema,
    label: 'PlotRandomDistribution',
    url: '/viz/plot/mark#plotrandomdistributionschema',
  },
  JitterRatioSpanSchema: {
    schema: IRPlot.JitterRatioSpanSchema,
    label: 'JitterRatioSpan',
    url: '/viz/plot/mark#jitterratiospanschema',
  },
  CustomAdjustmentSchema: {
    schema: IRPlot.CustomAdjustmentSchema,
    label: 'CustomAdjustment',
    url: '/viz/plot/mark#customadjustmentschema',
  },
  AnchorIdSchema: {
    schema: IRPlot.AnchorIdSchema,
    label: 'AnchorId',
    url: '/viz/plot/mark#anchoridschema',
  },
  PointMarkSchema: {
    schema: IRPlot.PointMarkSchema,
    label: 'PointMark',
    url: '/viz/plot/mark/point#irplotpointmark--pointmarkschema',
  },
  PathMarkSchema: {
    schema: IRPlot.PathMarkSchema,
    label: 'PathMark',
    url: '/viz/plot/mark/path#irplotpathmark--pathmarkschema',
  },
  PathPropertiesSchema: {
    schema: IRPlot.PathPropertiesSchema,
    label: 'PathProperties',
    url: '/viz/plot/mark/path#pathpropertiesschema',
  },
  LinkMarkSchema: {
    schema: IRPlot.LinkMarkSchema,
    label: 'LinkMark',
    url: '/viz/plot/mark/link#irplotlinkmark--linkmarkschema',
  },
  StrokeLinkPropertiesSchema: {
    schema: IRPlot.StrokeLinkPropertiesSchema,
    label: 'StrokeLinkProperties',
    url: '/viz/plot/mark/link#strokelinkpropertiesschema',
  },
  RibbonLinkPropertiesSchema: {
    schema: IRPlot.RibbonLinkPropertiesSchema,
    label: 'RibbonLinkProperties',
    url: '/viz/plot/mark/link#ribbonlinkpropertiesschema',
  },
  PlotLinkStepSchema: {
    schema: IRPlot.PlotLinkStepSchema,
    label: 'PlotLinkStep',
    url: '/viz/plot/mark/link#plotlinkstepschema',
  },
  IntervalMarkSchema: {
    schema: IRPlot.IntervalMarkSchema,
    label: 'IntervalMark',
    url: '/viz/plot/mark/interval#irplotintervalmark--intervalmarkschema',
  },
  IntervalBoundEncodingSchema: {
    schema: IRPlot.IntervalBoundEncodingSchema,
    label: 'IntervalBoundEncoding',
    url: '/viz/plot/mark/interval#intervalboundencodingschema',
  },
  PathClosureSchema: {
    schema: IRPlot.PathClosureSchema,
    label: 'PathClosure',
    url: '/viz/plot/mark/path#pathclosureschema',
  },
  ScaleSchema: {
    schema: IRPlot.ScaleSchema,
    label: 'Scale',
    url: '/viz/plot/scale/reference#irplotscale--scaleschema',
  },
  PlotScaleOperationSchema: {
    schema: IRPlot.PlotScaleOperationSchema,
    label: 'PlotScaleOperation',
    url: '/viz/plot/scale/reference#irplotscaleoperation--plotscaleoperationschema',
  },
  ColorSchemeNameSchema: {
    schema: IRPlot.ColorSchemeNameSchema,
    label: 'ColorSchemeName',
    url: '/viz/plot/scale/reference#colorschemenameschema',
  },
  CategoryValueSchema: {
    schema: IRPlot.CategoryValueSchema,
    label: 'CategoryValue',
    url: '/viz/plot/scale/reference#irplotcategoryvalue--categoryvalueschema',
  },
  DomainPaddingSchema: {
    schema: IRPlot.DomainPaddingSchema,
    label: 'DomainPadding',
    url: '/viz/plot/scale/reference#irplotdomainpadding--domainpaddingschema',
  },
  LinearScaleSchema: {
    schema: IRPlot.LinearScaleSchema,
    label: 'LinearScale',
    url: '/viz/plot/scale/reference#irplotlinearscale--linearscaleschema',
  },
  BandScaleSchema: {
    schema: IRPlot.BandScaleSchema,
    label: 'BandScale',
    url: '/viz/plot/scale/reference#irplotbandscale--bandscaleschema',
  },
  PointScaleSchema: {
    schema: IRPlot.PointScaleSchema,
    label: 'PointScale',
    url: '/viz/plot/scale/reference#irplotpointscale--pointscaleschema',
  },
  OrdinalScaleSchema: {
    schema: IRPlot.OrdinalScaleSchema,
    label: 'OrdinalScale',
    url: '/viz/plot/scale/reference#irplotordinalscale--ordinalscaleschema',
  },
  TimeScaleSchema: {
    schema: IRPlot.TimeScaleSchema,
    label: 'TimeScale',
    url: '/viz/plot/scale/reference#irplottimescale--timescaleschema',
  },
  LogScaleSchema: {
    schema: IRPlot.LogScaleSchema,
    label: 'LogScale',
    url: '/viz/plot/scale/reference#irplotlogscale--logscaleschema',
  },
  PowScaleSchema: {
    schema: IRPlot.PowScaleSchema,
    label: 'PowScale',
    url: '/viz/plot/scale/reference#irplotpowscale--powscaleschema',
  },
  SqrtScaleSchema: {
    schema: IRPlot.SqrtScaleSchema,
    label: 'SqrtScale',
    url: '/viz/plot/scale/reference#irplotsqrtscale--sqrtscaleschema',
  },
  SymlogScaleSchema: {
    schema: IRPlot.SymlogScaleSchema,
    label: 'SymlogScale',
    url: '/viz/plot/scale/reference#irplotsymlogscale--symlogscaleschema',
  },
  RadialScaleSchema: {
    schema: IRPlot.RadialScaleSchema,
    label: 'RadialScale',
    url: '/viz/plot/scale/reference#irplotradialscale--radialscaleschema',
  },
  SequentialColorScaleSchema: {
    schema: IRPlot.SequentialColorScaleSchema,
    label: 'SequentialColorScale',
    url: '/viz/plot/scale/reference#irplotsequentialcolorscale--sequentialcolorscaleschema',
  },
  DivergingColorScaleSchema: {
    schema: IRPlot.DivergingColorScaleSchema,
    label: 'DivergingColorScale',
    url: '/viz/plot/scale/reference#irplotdivergingcolorscale--divergingcolorscaleschema',
  },
  QuantizeColorScaleSchema: {
    schema: IRPlot.QuantizeColorScaleSchema,
    label: 'QuantizeColorScale',
    url: '/viz/plot/scale/reference#irplotquantizecolorscale--quantizecolorscaleschema',
  },
  ThresholdColorScaleSchema: {
    schema: IRPlot.ThresholdColorScaleSchema,
    label: 'ThresholdColorScale',
    url: '/viz/plot/scale/reference#irplotthresholdcolorscale--thresholdcolorscaleschema',
  },
  QuantileColorScaleSchema: {
    schema: IRPlot.QuantileColorScaleSchema,
    label: 'QuantileColorScale',
    url: '/viz/plot/scale/reference#irplotquantilecolorscale--quantilecolorscaleschema',
  },
  CustomScaleSchema: {
    schema: IRPlot.CustomScaleSchema,
    label: 'CustomScale',
    url: '/viz/plot/scale/reference#irplotcustomscale--customscaleschema',
  },
  PlotCoordinateSchema: {
    schema: IRPlot.PlotCoordinateSchema,
    label: 'BuiltinPlotCoordinate',
    url: '/viz/plot/coordinate/reference#irplotcoordinate--plotcoordinateschema',
  },
  Cartesian2DSchema: {
    schema: IRPlot.Cartesian2DSchema,
    label: 'Cartesian2D',
    url: '/viz/plot/coordinate/reference#cartesian2dschema',
  },
  Polar2DSchema: {
    schema: IRPlot.Polar2DSchema,
    label: 'Polar2D',
    url: '/viz/plot/coordinate/reference#irplotpolar2dcoordinate--polar2dschema',
  },
  Polar2DCellProjectionOptionsSchema: {
    schema: IRPlot.Polar2DCellProjectionOptionsSchema,
    label: 'Polar2DCellProjectionOptions',
    url: '/viz/plot/coordinate/reference#irplotpolar2dcellprojectionoptions--polar2dcellprojectionoptionsschema',
  },
  Polar2DSegmentProjectionOptionsSchema: {
    schema: IRPlot.Polar2DSegmentProjectionOptionsSchema,
    label: 'Polar2DSegmentProjectionOptions',
    url: '/viz/plot/coordinate/reference#irplotpolar2dsegmentprojectionoptions--polar2dsegmentprojectionoptionsschema',
  },
  PlotCellProjectionOptionsSchema: {
    schema: IRPlot.PlotCellProjectionOptionsSchema,
    label: 'PlotCellProjectionOptions',
    url: '/viz/plot/coordinate/reference#irplotcellprojectionoptions--plotcellprojectionoptionsschema',
  },
  PlotSegmentProjectionOptionsSchema: {
    schema: IRPlot.PlotSegmentProjectionOptionsSchema,
    label: 'PlotSegmentProjectionOptions',
    url: '/viz/plot/coordinate/reference#irplotsegmentprojectionoptions--plotsegmentprojectionoptionsschema',
  },
  Cartesian1DSchema: {
    schema: IRPlot.Cartesian1DSchema,
    label: 'Cartesian1D',
    url: '/viz/plot/coordinate/reference#irplotcartesian1dcoordinate--cartesian1dschema',
  },
  Polar1DSchema: {
    schema: IRPlot.Polar1DSchema,
    label: 'Polar1D',
    url: '/viz/plot/coordinate/reference#irplotpolar1dcoordinate--polar1dschema',
  },
  CustomCoordinateSchema: {
    schema: IRPlot.CustomCoordinateSchema,
    label: 'CustomCoordinate',
    url: '/viz/plot/coordinate/reference#irplotcustomcoordinate--customcoordinateschema',
  },
  PlotCoordinateOperationSchema: {
    schema: IRPlot.PlotCoordinateOperationSchema,
    label: 'PlotCoordinateOperation',
    url: '/viz/plot/coordinate/reference#plotcoordinateoperationschema',
  },
  GuideSchema: {
    schema: IRPlot.GuideSchema,
    label: 'Guide',
    url: '/viz/plot/guide#guideschema',
  },
  AxisGuideValueSchema: {
    schema: IRPlot.AxisGuideValueSchema,
    label: 'AxisGuideValue',
    url: '/viz/plot/guide#axisguidevalueschema',
  },
  GuideLineStyleSchema: {
    schema: IRPlot.GuideLineStyleSchema,
    label: 'GuideLineStyle',
    url: '/viz/plot/guide#guidelinestyleschema',
  },
  GuideTextStyleSchema: {
    schema: IRPlot.GuideTextStyleSchema,
    label: 'GuideTextStyle',
    url: '/viz/plot/guide#guidetextstyleschema',
  },
  GuideTickIntervalSchema: {
    schema: IRPlot.GuideTickIntervalSchema,
    label: 'GuideTickInterval',
    url: '/viz/plot/guide#guidetickintervalschema',
  },
  GuideTickSourceSchema: {
    schema: IRPlot.GuideTickSourceSchema,
    label: 'GuideTickSource',
    url: '/viz/plot/guide#guideticksourceschema',
  },
  GuideTickLabelFormatSchema: {
    schema: IRPlot.GuideTickLabelFormatSchema,
    label: 'GuideTickLabelFormat',
    url: '/viz/plot/guide#guideticklabelformatschema',
  },
  AxisGuideSchema: {
    schema: IRPlot.AxisGuideSchema,
    label: 'AxisGuide',
    url: '/viz/plot/guide/axis#irplotaxisguide--axisguideschema',
  },
  LegendGuideSchema: {
    schema: IRPlot.LegendGuideSchema,
    label: 'LegendGuide',
    url: '/viz/plot/guide/legend#irplotlegendguide--legendguideschema',
  },
  ViewTargetSelectorSchema: {
    schema: IRPlot.ViewTargetSelectorSchema,
    label: 'ViewTargetSelector',
    url: '/viz/plot/guide/axis#viewtargetselectorschema',
  },
  AxisPlacementSchema: {
    schema: IRPlot.AxisPlacementSchema,
    label: 'AxisPlacement',
    url: '/viz/plot/guide/axis#axisplacementschema',
  },
  AxisLineSchema: {
    schema: IRPlot.AxisLineSchema,
    label: 'AxisLine',
    url: '/viz/plot/guide/axis#axislineschema',
  },
  AxisTicksSchema: {
    schema: IRPlot.AxisTicksSchema,
    label: 'AxisTicks',
    url: '/viz/plot/guide/axis#axisticksschema',
  },
  AxisTickDensitySchema: {
    schema: IRPlot.AxisTickDensitySchema,
    label: 'AxisTickDensity',
    url: '/viz/plot/guide/axis#axistickdensityschema',
  },
  AxisTickMarkSchema: {
    schema: IRPlot.AxisTickMarkSchema,
    label: 'AxisTickMark',
    url: '/viz/plot/guide/axis#axistickmarkschema',
  },
  AxisTickLabelRotateStrategySchema: {
    schema: IRPlot.AxisTickLabelRotateStrategySchema,
    label: 'AxisTickLabelRotateStrategy',
    url: '/viz/plot/guide/axis#axisticklabelrotatestrategyschema',
  },
  AxisTickLabelStaggerStrategySchema: {
    schema: IRPlot.AxisTickLabelStaggerStrategySchema,
    label: 'AxisTickLabelStaggerStrategy',
    url: '/viz/plot/guide/axis#axisticklabelstaggerstrategyschema',
  },
  AxisTickLabelEllipsisStrategySchema: {
    schema: IRPlot.AxisTickLabelEllipsisStrategySchema,
    label: 'AxisTickLabelEllipsisStrategy',
    url: '/viz/plot/guide/axis#axisticklabelellipsisstrategyschema',
  },
  AxisTickLabelWrapStrategySchema: {
    schema: IRPlot.AxisTickLabelWrapStrategySchema,
    label: 'AxisTickLabelWrapStrategy',
    url: '/viz/plot/guide/axis#axisticklabelwrapstrategyschema',
  },
  AxisTickLabelHideStrategySchema: {
    schema: IRPlot.AxisTickLabelHideStrategySchema,
    label: 'AxisTickLabelHideStrategy',
    url: '/viz/plot/guide/axis#axisticklabelhidestrategyschema',
  },
  AxisTickLabelAvoidStrategySchema: {
    schema: IRPlot.AxisTickLabelAvoidStrategySchema,
    label: 'AxisTickLabelAvoidStrategy',
    url: '/viz/plot/guide/axis#axisticklabelavoidstrategyschema',
  },
  AxisTickLabelBoundsSchema: {
    schema: IRPlot.AxisTickLabelBoundsSchema,
    label: 'AxisTickLabelBounds',
    url: '/viz/plot/guide/axis#axisticklabelboundsschema',
  },
  AxisTickLabelLayoutSchema: {
    schema: IRPlot.AxisTickLabelLayoutSchema,
    label: 'AxisTickLabelLayout',
    url: '/viz/plot/guide/axis#axisticklabellayoutschema',
  },
  AxisTickLabelsSchema: {
    schema: IRPlot.AxisTickLabelsSchema,
    label: 'AxisTickLabels',
    url: '/viz/plot/guide/axis#axisticklabelsschema',
  },
  AxisTitleSchema: {
    schema: IRPlot.AxisTitleSchema,
    label: 'AxisTitle',
    url: '/viz/plot/guide/axis#axistitleschema',
  },
  AxisGridSchema: {
    schema: IRPlot.AxisGridSchema,
    label: 'AxisGrid',
    url: '/viz/plot/guide/axis#axisgridschema',
  },
  AxisGridComponentSchema: {
    schema: IRPlot.AxisGridComponentSchema,
    label: 'AxisGridComponent',
    url: '/viz/plot/guide/axis#axisgridcomponentschema',
  },
  LegendGuideStyleSchema: {
    schema: IRPlot.LegendGuideStyleSchema,
    label: 'LegendGuideStyle',
    url: '/viz/plot/guide/legend#legendguidestyleschema',
  },
  PlotDefaultsSchema: {
    schema: IRPlot.PlotDefaultsSchema,
    label: 'PlotDefaults',
  },
  PlotAreaDefaultsSchema: {
    schema: IRPlot.PlotAreaDefaultsSchema,
    label: 'PlotAreaDefaults',
  },
  PlotAreaBorderSchema: {
    schema: IRPlot.PlotAreaBorderSchema,
    label: 'PlotAreaBorder',
  },
  PlotTypographyDefaultsSchema: {
    schema: IRPlot.PlotTypographyDefaultsSchema,
    label: 'PlotTypographyDefaults',
  },
  PlotAxisDefaultsSchema: {
    schema: IRPlot.PlotAxisDefaultsSchema,
    label: 'PlotAxisDefaults',
  },
  PlotPaletteDefaultsSchema: {
    schema: IRPlot.PlotPaletteDefaultsSchema,
    label: 'PlotPaletteDefaults',
  },
  PlotAxisRuleSchema: {
    schema: IRPlot.PlotAxisRuleSchema,
    label: 'PlotAxisRule',
  },
  PlotAxisRulesSchema: {
    schema: IRPlot.PlotAxisRulesSchema,
    label: 'PlotAxisRules',
  },
  PlotDefaultsSourceRecordSchema: {
    schema: IRPlot.PlotDefaultsSourceRecordSchema,
    label: 'PlotDefaultsSourceRecord',
  },
  PlotAxisRuleSourceRecordSchema: {
    schema: IRPlot.PlotAxisRuleSourceRecordSchema,
    label: 'PlotAxisRuleSourceRecord',
  },
  PlotPaletteResolutionSchema: {
    schema: IRPlot.PlotPaletteResolutionSchema,
    label: 'PlotPaletteResolution',
  },
  PlotThemeResolutionSchema: {
    schema: IRPlot.PlotThemeResolutionSchema,
    label: 'PlotThemeResolution',
  },
};

for (const [name, localization] of Object.entries(standardSchemaLocalizations)) {
  if (Object.hasOwn(SCHEMA_REGISTRY, name)) SCHEMA_REGISTRY[name].localizations = { zh: localization };
}

export function lookupSchema(schema: core.$ZodType): SchemaRegistryEntry | undefined {
  const match = Object.entries(SCHEMA_REGISTRY).find(([, entry]) => entry.schema === schema);
  if (match) return { ...match[1], label: match[1].label.endsWith('Schema') ? match[1].label : match[0] };
  return undefined;
}
