import {
  AnimationDirection,
  AnimationEasing,
  AnimationFill,
  AnimationProperty,
  AnimationTrigger,
  BendDirection,
  BlendMode,
  BuiltinArrowShape,
  BuiltinShape,
  FoldStepVia,
  FontStyle,
  FontWeightKeyword,
  PathLabelPosition,
  NodeTextAlign,
  CirclePathCloseMode,
  PathFillRule,
  BuiltinPath,
  PathLineCap,
  PathLineJoin,
  BuiltinPatternShape,
  ScopeBoundingShape,
  SHADOW_TOKEN_REFS,
  Side,
  WebFontSizePreset,
} from '@retikz/core';
import {
  BuiltinDataRegressionMethod,
  BuiltinDataFieldFormat,
  FieldMeasurementType,
  DataSortOrder,
  BuiltinCategoryOrderMode,
  DensityBandwidthKind,
  JitterAxis,
  NormalizeBasis,
  PairMeasureOperationKind,
  StackOffset,
} from '@retikz/data';
import {
  FlexLayoutDirection,
  FlexLayoutWrap,
  GridAutoFlow,
  GridOverlapPolicy,
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  LayoutDistribution,
  LayoutOverflow,
  LayoutSizeParticipation,
} from '@retikz/layout';
import { FlowEdgeDirection } from '@retikz/link/flow';
import {
  AxisPlacementKind,
  LegendSymbolFit,
  PathCurve,
  PolarInterpolation,
  PositionScaleContinuity,
} from '@retikz/plot';
import { ArrayIndexPosition } from '@retikz/standard/collection';
import {
  AxesArrowMode,
  AxesLabelEnd,
  AxesTickExtent,
  AxesTickSide,
  AxesTickSourceKind,
  GridBorderOrder,
} from '@retikz/standard/presentation';
import {
  TableBorderKind,
  TableBorderMode,
  TableCellFitPolicy,
  TableCellOverflowPolicy,
  TableHorizontalAlignment,
  TableStructureKind,
  TableTrackSizeKind,
  TableType,
  TableVerticalAlignment,
} from '@retikz/table';
import { MathJaxExtension, MathJaxProfile } from '@retikz/tex';

/** API 值集合注册项 */
export type ApiValueRegistryEntry = {
  /** 按公开常量声明顺序展示的值 */
  values: ReadonlyArray<string>;
};

/** MDX 可引用的公开 API 值集合 */
export const API_VALUE_REGISTRY = {
  ArrayIndexPosition: {
    values: Object.values(ArrayIndexPosition),
  },
  AnimationDirection: {
    values: Object.values(AnimationDirection),
  },
  AnimationEasing: {
    values: Object.values(AnimationEasing),
  },
  AnimationFill: {
    values: Object.values(AnimationFill),
  },
  AnimationProperty: {
    values: Object.values(AnimationProperty),
  },
  AnimationTrigger: {
    values: Object.values(AnimationTrigger),
  },
  AxesArrowMode: {
    values: Object.values(AxesArrowMode),
  },
  AxesLabelEnd: {
    values: Object.values(AxesLabelEnd),
  },
  AxesTickExtent: {
    values: Object.values(AxesTickExtent),
  },
  AxesTickSide: {
    values: Object.values(AxesTickSide),
  },
  AxesTickSourceKind: {
    values: Object.values(AxesTickSourceKind),
  },
  AxisPlacementKind: {
    values: Object.values(AxisPlacementKind),
  },
  BendDirection: {
    values: Object.values(BendDirection),
  },
  BlendMode: {
    values: Object.values(BlendMode),
  },
  BuiltinArrowShape: {
    values: Object.values(BuiltinArrowShape),
  },
  BuiltinShape: {
    values: Object.values(BuiltinShape),
  },
  BuiltinDataFieldFormat: {
    values: Object.values(BuiltinDataFieldFormat),
  },
  FieldMeasurementType: {
    values: Object.values(FieldMeasurementType),
  },
  DataSortOrder: {
    values: Object.values(DataSortOrder),
  },
  DensityBandwidthKind: {
    values: Object.values(DensityBandwidthKind),
  },
  FlowEdgeDirection: { values: Object.values(FlowEdgeDirection) },
  BuiltinCategoryOrderMode: {
    values: Object.values(BuiltinCategoryOrderMode),
  },
  FoldStepVia: {
    values: Object.values(FoldStepVia),
  },
  FontStyle: {
    values: Object.values(FontStyle),
  },
  FontWeightKeyword: {
    values: Object.values(FontWeightKeyword),
  },
  FlexLayoutDirection: {
    values: Object.values(FlexLayoutDirection),
  },
  FlexLayoutWrap: {
    values: Object.values(FlexLayoutWrap),
  },
  PathLabelPosition: {
    values: Object.values(PathLabelPosition),
  },
  GridBorderOrder: {
    values: Object.values(GridBorderOrder),
  },
  GridAutoFlow: {
    values: Object.values(GridAutoFlow),
  },
  GridOverlapPolicy: {
    values: Object.values(GridOverlapPolicy),
  },
  JitterAxis: {
    values: Object.values(JitterAxis),
  },
  LegendSymbolFit: {
    values: Object.values(LegendSymbolFit),
  },
  LayoutAlignment: {
    values: Object.values(LayoutAlignment),
  },
  LayoutAlignmentWithBaseline: {
    values: Object.values(LayoutAlignmentWithBaseline),
  },
  LayoutDistribution: {
    values: Object.values(LayoutDistribution),
  },
  LayoutOverflow: {
    values: Object.values(LayoutOverflow),
  },
  LayoutSizeParticipation: {
    values: Object.values(LayoutSizeParticipation),
  },
  MathJaxExtension: {
    values: Object.values(MathJaxExtension),
  },
  MathJaxProfile: {
    values: Object.values(MathJaxProfile),
  },
  NodeTextAlign: {
    values: Object.values(NodeTextAlign),
  },
  NormalizeBasis: {
    values: Object.values(NormalizeBasis),
  },
  PairMeasureOperationKind: {
    values: Object.values(PairMeasureOperationKind),
  },
  CirclePathCloseMode: {
    values: Object.values(CirclePathCloseMode),
  },
  PathCurve: {
    values: Object.values(PathCurve),
  },
  PolarInterpolation: {
    values: Object.values(PolarInterpolation),
  },
  PositionScaleContinuity: {
    values: Object.values(PositionScaleContinuity),
  },
  PathFillRule: {
    values: Object.values(PathFillRule),
  },
  BuiltinPath: {
    values: Object.values(BuiltinPath),
  },
  PathLineCap: {
    values: Object.values(PathLineCap),
  },
  PathLineJoin: {
    values: Object.values(PathLineJoin),
  },
  BuiltinPatternShape: {
    values: Object.values(BuiltinPatternShape),
  },
  ScopeBoundingShape: {
    values: Object.values(ScopeBoundingShape),
  },
  ShadowTokenRef: {
    values: ['none', ...SHADOW_TOKEN_REFS],
  },
  Side: {
    values: Object.values(Side),
  },
  BuiltinDataRegressionMethod: {
    values: Object.values(BuiltinDataRegressionMethod),
  },
  StackOffset: {
    values: Object.values(StackOffset),
  },
  TableType: {
    values: Object.values(TableType),
  },
  TableBorderKind: {
    values: Object.values(TableBorderKind),
  },
  TableBorderMode: {
    values: Object.values(TableBorderMode),
  },
  TableCellFitPolicy: {
    values: Object.values(TableCellFitPolicy),
  },
  TableCellOverflowPolicy: {
    values: Object.values(TableCellOverflowPolicy),
  },
  TableHorizontalAlignment: {
    values: Object.values(TableHorizontalAlignment),
  },
  TableStructureKind: {
    values: Object.values(TableStructureKind),
  },
  TableTrackSizeKind: {
    values: Object.values(TableTrackSizeKind),
  },
  TableVerticalAlignment: {
    values: Object.values(TableVerticalAlignment),
  },
  WebFontSizePreset: {
    values: Object.values(WebFontSizePreset),
  },
} as const satisfies Record<string, ApiValueRegistryEntry>;
