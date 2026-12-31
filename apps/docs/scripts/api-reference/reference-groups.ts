import type { ApiReferenceLanguage } from './tex';

/** 已核对的能力分组，仅组织既有公开成员与 Schema */
export type ReferenceGroup = {
  title: Record<ApiReferenceLanguage, string>;
  members: ReadonlyArray<string>;
  schemas?: ReadonlyArray<string>;
};

/** 显式分组清单，生成时拒绝成员遗漏、未知或重复 */
export const referenceGroups: Readonly<Partial<Record<string, ReadonlyArray<ReferenceGroup>>>> = {
  'viz/plot/scale': [
    {
      title: { zh: '声明输入', en: 'Authoring inputs' },
      members: [
        'PlotScale / PlotScaleProps',
        'InputPlotScale',
        'InputPlotScaleDimension',
        'InputPlotPositionScaleType',
      ],
    },
    {
      title: { zh: '比例尺配置', en: 'Scale configuration' },
      members: ['IRPlotScale', 'IRPlotScaleOperation', 'IRPlotCustomScale'],
      schemas: ['ScaleSchema', 'PlotScaleOperationSchema', 'CustomScaleSchema'],
    },
    {
      title: { zh: '位置映射', en: 'Position mapping' },
      members: ['MappedRoleValue', 'PositionScale', 'PositionScaleContinuity', 'PositionScaleDescriptor', 'TickSet'],
    },
    {
      title: { zh: '连续位置比例尺', en: 'Continuous position scales' },
      members: [
        'IRPlotLinearScale',
        'IRPlotTimeScale',
        'IRPlotLogScale',
        'IRPlotPowScale',
        'IRPlotSqrtScale',
        'IRPlotSymlogScale',
        'IRPlotRadialScale',
      ],
      schemas: [
        'LinearScaleSchema',
        'TimeScaleSchema',
        'LogScaleSchema',
        'PowScaleSchema',
        'SqrtScaleSchema',
        'SymlogScaleSchema',
        'RadialScaleSchema',
      ],
    },
    {
      title: { zh: '离散比例尺', en: 'Discrete scales' },
      members: ['IRPlotBandScale', 'IRPlotPointScale', 'IRPlotOrdinalScale'],
      schemas: ['BandScaleSchema', 'PointScaleSchema', 'OrdinalScaleSchema'],
    },
    {
      title: { zh: '颜色比例尺', en: 'Color scales' },
      members: [
        'IRPlotSequentialColorScale',
        'IRPlotDivergingColorScale',
        'IRPlotQuantizeColorScale',
        'IRPlotThresholdColorScale',
        'IRPlotQuantileColorScale',
      ],
      schemas: [
        'SequentialColorScaleSchema',
        'DivergingColorScaleSchema',
        'QuantizeColorScaleSchema',
        'ThresholdColorScaleSchema',
        'QuantileColorScaleSchema',
      ],
    },
    {
      title: { zh: '域留白与辅助值', en: 'Domain padding and supporting values' },
      members: ['IRPlotDomainPadding', 'IRPlotCategoryValue'],
      schemas: ['DomainPaddingSchema', 'CategoryValueSchema', 'ColorSchemeNameSchema'],
    },
  ],
  'viz/plot/coordinate': [
    {
      title: { zh: '坐标组合与分面', en: 'Composition and facets' },
      members: [],
      schemas: [
        'PlotViewSchema',
        'CoordinateViewSchema',
        'PlotFacetConfigurationSchema',
        'FacetArrangementSchema',
        'TrackArrangementSchema',
      ],
    },
    {
      title: { zh: '坐标配置', en: 'Coordinate configuration' },
      members: [
        'InputPlotCoordinate',
        'IRPlotCoordinate',
        'IRPlotCoordinateOperation',
        'IRPlotCartesian1DCoordinate',
        'IRPlotPolar1DCoordinate',
        'IRPlotPolar2DCoordinate',
        'IRPlotPolar2DCellProjectionOptions',
        'IRPlotPolar2DSegmentProjectionOptions',
        'IRPlotCellProjectionOptions',
        'IRPlotSegmentProjectionOptions',
        'IRPlotCustomCoordinate',
      ],
      schemas: [
        'PlotCoordinateSchema',
        'PlotCoordinateOperationSchema',
        'Cartesian2DSchema',
        'Cartesian1DSchema',
        'Polar1DSchema',
        'Polar2DSchema',
        'Polar2DCellProjectionOptionsSchema',
        'Polar2DSegmentProjectionOptionsSchema',
        'PlotCellProjectionOptionsSchema',
        'PlotSegmentProjectionOptionsSchema',
        'CustomCoordinateSchema',
      ],
    },
    {
      title: { zh: '定义与注册', en: 'Definitions and registration' },
      members: [
        'CoordinateDefinition',
        'CoordinateLayout',
        'CoordinateLayoutContext',
        'CoordinateFrameContext',
        'CoordinateProjectionDefinition',
        'AnyCoordinateDefinition',
        'defineCoordinate',
        'resolveCoordinateRegistry',
      ],
    },
    {
      title: { zh: '比例尺绑定', en: 'Scale bindings' },
      members: ['DimensionRole', 'CoordinateScaleNames', 'readCoordinateScaleNames', 'bindCoordinateScaleNames'],
    },
    {
      title: { zh: '位置投影', en: 'Position projection' },
      members: [
        'CoordinateRoleTuple',
        'CoordinateRoleCapability',
        'CoordinateRoles',
        'CoordinateFrame',
        'CoordinateFrameOptions',
        'SegmentProjectionOptions',
        'PolylineProjectionOptions',
        'createCoordinateFrame',
        'CoordinateDomainPaddingCapability',
        'RoleRangeExtents',
        'CoordinateDomainPaddingMeasureContext',
      ],
    },
    {
      title: { zh: '空间引导几何', en: 'Spatial guide geometry' },
      members: [
        'CoordinateGuideDefinition',
        'CoordinateGuideCapability',
        'CoordinateAxisDescriptor',
        'CoordinateAxisProjectionContext',
        'AxisPointFrame',
        'AxisTickLabelPlacementContext',
        'AxisTickLabelPlacement',
        'AxisGeometry',
        'CoordinateAxisLayoutContext',
        'CoordinateAxisLayout',
        'AxisBaselineLayout',
        'AxisTickShapePlacement',
        'AxisTextLayout',
        'CoordinateGridLineContext',
        'CoordinateGridProjectionContext',
      ],
    },
    {
      title: { zh: '曲线投影', en: 'Curve projection' },
      members: [
        'SampleCurveCommandsOptions',
        'sampleCurveCommands',
        'CoordinateSegment',
        'canProjectSegment',
        'projectCoordinateSegment',
        'canProjectPolyline',
        'projectCoordinatePolyline',
        'canProjectGridLine',
        'projectCoordinateGridLine',
      ],
    },
    {
      title: { zh: '单元投影', en: 'Cell projection' },
      members: [
        'DEFAULT_CURVE_SAMPLES',
        'CoordinateCell',
        'CellGeometry',
        'CellProjectionOptions',
        'canProjectCell',
        'projectCoordinateCell',
      ],
    },
    {
      title: { zh: '位置调整扩展', en: 'Position adjustment extensions' },
      members: [
        'AdjustmentDefinition',
        'RoleAdjustmentDefinition',
        'ScreenAdjustmentDefinition',
        'AnyAdjustmentDefinition',
        'defineAdjustment',
        'resolveAdjustmentRegistry',
        'RoleAdjustmentContext',
        'ScreenAdjustmentContext',
        'RoleAdjustmentEnvelope',
        'MappedMarkAdjustmentTarget',
        'ProjectedMarkAdjustmentTarget',
      ],
    },
  ],
  'viz/data/scale': [
    {
      title: { zh: '内置词表与守卫', en: 'Built-in vocabularies and guards' },
      members: [
        'BuiltinDataScale',
        'BUILTIN_CONTINUOUS_DATA_SCALES',
        'BuiltinContinuousDataScale',
        'BUILTIN_CATEGORICAL_DATA_SCALES',
        'BuiltinCategoricalDataScale',
        'BUILTIN_BINNED_DATA_SCALES',
        'BuiltinBinnedDataScale',
        'BUILTIN_GRADIENT_DATA_SCALES',
        'BuiltinGradientDataScale',
        'isBuiltinDataScale',
        'isBuiltinContinuousDataScale',
        'isBuiltinCategoricalDataScale',
        'isBuiltinBinnedDataScale',
        'isBuiltinGradientDataScale',
      ],
    },
    {
      title: { zh: '定义与注册', en: 'Definitions and registration' },
      members: ['InputScaleDefinition', 'ScaleDefinition', 'defineScale', 'resolveScaleRegistry'],
    },
    {
      title: { zh: '解析与求值', en: 'Resolution and evaluation' },
      members: [
        'parseScaleOperation',
        'resolveScale',
        'ScaleResolveContext',
        'ScaleResolution',
        'ScaleValue',
        'ScaleRebuildOptions',
      ],
    },
  ],
  'viz/plot/mark': [
    {
      title: { zh: '共享图元配置', en: 'Shared mark configuration' },
      members: [],
      schemas: [
        'MarkSchema',
        'MarkPlacementSchema',
        'AdjustmentOperationSchema',
        'JitterAdjustmentSchema',
        'PlotRandomDistributionSchema',
        'JitterRatioSpanSchema',
        'CustomAdjustmentSchema',
        'AnchorIdSchema',
      ],
    },
  ],
  'viz/plot/guide': [
    {
      title: { zh: '共享样式与刻度', en: 'Shared styles and ticks' },
      members: [],
      schemas: [
        'GuideSchema',
        'GuideLineStyleSchema',
        'GuideTextStyleSchema',
        'GuideTickSourceSchema',
        'GuideTickIntervalSchema',
        'GuideTickLabelFormatSchema',
        'AxisGuideValueSchema',
      ],
    },
  ],
  'viz/plot/mark/interval': [
    {
      title: { zh: '组件属性', en: 'Component properties' },
      members: ['IntervalMarkProps', 'IRPlotIntervalMark'],
      schemas: ['IntervalMarkSchema', 'IntervalBoundEncodingSchema'],
    },
  ],
  'viz/plot/mark/path': [
    {
      title: { zh: '组件属性', en: 'Component properties' },
      members: ['PathMarkProps', 'IRPlotPathMark'],
      schemas: ['PathMarkSchema', 'PathPropertiesSchema', 'PathBaselineEncodingSchema', 'MarkPathLabelSchema'],
    },
  ],
  'viz/plot/mark/link': [
    {
      title: { zh: '组件属性', en: 'Component properties' },
      members: ['LinkMarkProps', 'IRPlotLinkMark'],
      schemas: ['LinkMarkSchema', 'StrokeLinkPropertiesSchema', 'RibbonLinkPropertiesSchema', 'PlotLinkStepSchema'],
    },
  ],
  'viz/plot/guide/axis': [
    {
      title: { zh: '声明属性与配置', en: 'Declaration and configuration' },
      members: ['PlotAxisProps', 'IRPlotAxisGuide'],
      schemas: [
        'AxisGuideSchema',
        'AxisPlacementSchema',
        'AxisLineSchema',
        'AxisTicksSchema',
        'AxisTickDensitySchema',
        'AxisTickMarkSchema',
        'AxisTickLabelsSchema',
        'AxisTickLabelLayoutSchema',
        'AxisTickLabelAvoidStrategySchema',
        'AxisTickLabelRotateStrategySchema',
        'AxisTickLabelStaggerStrategySchema',
        'AxisTickLabelEllipsisStrategySchema',
        'AxisTickLabelWrapStrategySchema',
        'AxisTickLabelHideStrategySchema',
        'AxisTickLabelBoundsSchema',
        'AxisTitleSchema',
        'AxisGridComponentSchema',
        'ViewTargetSelectorSchema',
      ],
    },
  ],
  'viz/plot/guide/legend': [
    {
      title: { zh: '声明属性与配置', en: 'Declaration and configuration' },
      members: ['PlotLegendProps', 'IRPlotLegendGuide'],
      schemas: ['LegendGuideSchema', 'LegendGuideStyleSchema'],
    },
  ],
  'viz/plot/mark/point': [
    {
      title: { zh: '组件属性', en: 'Component properties' },
      members: ['PointMarkProps', 'IRPlotPointMark'],
      schemas: ['PointMarkSchema', 'MarkNodeLabelSchema'],
    },
  ],
  'viz/plot/channel': [
    {
      title: { zh: '编码输入', en: 'Encoding inputs' },
      members: [],
      schemas: [
        'ChannelSchema',
        'CustomChannelBindingsSchema',
        'PositionEncodingSchema',
        'Position1DEncodingSchema',
        'Position2DEncodingSchema',
        'Position3DEncodingSchema',
        'VisualEncodingSchema',
        'NodeEncodingSchema',
        'PathEncodingSchema',
        'PointMarkEncodingSchema',
        'PathMarkEncodingSchema',
        'LinkMarkEncodingSchema',
        'IntervalMarkEncodingSchema',
        'OpacityEncodingSchema',
        'LabelEncodingSchema',
        'LabelFontEncodingSchema',
        'NodeLabelEncodingSchema',
      ],
    },
    {
      title: { zh: '通道定义', en: 'Channel definitions' },
      members: ['defineChannel', 'LegendForm', 'ChannelDefinition', 'AnyChannelDefinition'],
    },
    {
      title: { zh: '绑定上下文与映射能力', en: 'Binding context and mapping capabilities' },
      members: [
        'ChannelBindingContext',
        'ChannelBindingField',
        'ChannelMappingCapabilities',
        'DefaultChannelScale',
        'NumericChannelOptions',
        'PaintChannelOptions',
        'DirectChannelOptions',
        'AttributeMappingOptions',
        'ChannelValueEvaluator',
        'LabelResolver',
        'ChannelResolution',
        'ColorChannelScaleDescriptor',
        'ValueChannelScaleDescriptor',
        'ChannelScaleDescriptor',
        'MarkChannels',
      ],
    },
    {
      title: { zh: 'Mark 下沉扩展', en: 'Mark lowering extensions' },
      members: [
        'defineMarkLower',
        'BUILTIN_MARK_LOWERS',
        'resolveMarkLowerRegistry',
        'MarkLowerDefinition',
        'ReplaceMarkLowerDefinition',
        'PatchMarkLowerDefinition',
        'AnyMarkLowerDefinition',
        'MarkLowerContext',
        'MarkLowerCompiledInputByType',
        'MarkLowerOutput',
        'MarkLowerEmittedEntry',
        'MarkLowerEmittedGroup',
        'MarkLowerEmittedLabel',
        'MarkLowerNodePatchContext',
        'MarkLowerPathPatchContext',
        'MarkLowerPathSegmentPatchContext',
        'MarkLowerDatumPatchContext',
        'IRPlotMarkLowerReference',
      ],
    },
    {
      title: { zh: '共享默认值', en: 'Shared defaults' },
      members: ['SIZE_MAX_RADIUS'],
    },
    {
      title: { zh: '字段与取值', en: 'Fields and values' },
      members: ['getChannelField', 'getChannelScale', 'LabelResolveOptions', 'resolveLabelText'],
    },
  ],
  'viz/data/provenance': [
    {
      title: { zh: '行来源', en: 'Row provenance' },
      members: [
        'tagSourceIndex',
        'attachSourceIndex',
        'attachSourceIndices',
        'copyRowWithoutSourceIndices',
        'readSourceIndex',
        'readSourceIndices',
      ],
    },
    {
      title: { zh: '记录配置', en: 'Recording options' },
      members: ['DataLineageOptions', 'DataSourceIdentityMode', 'DataSourceIdentityOptions', 'DataValueSampleOptions'],
    },
    {
      title: { zh: '事件与结果', en: 'Events and results' },
      members: [
        'DataSourceIdentity',
        'DataLineageEvent',
        'DataLineageSourceEvent',
        'DataLineageTransformStepEvent',
        'DataLineageFieldFlowEvent',
        'DataLineageReducerEvent',
        'DataLineageSelectorEvent',
        'DataLineageSampleEvent',
        'DataLineageSink',
        'DataLineageRun',
      ],
    },
  ],
  'kernel/components/layout': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Layout / LayoutProps'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['SceneViewOptions', 'scene', 'layer', 'layerFromInput'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['InputLayer', 'SceneOptions', 'InputScene'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRScene', 'IRViewBox'],
      schemas: ['SceneSchema', 'ViewBoxSchema'],
    },
  ],
  'kernel/components/node': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Node / NodeProps', 'Text / TextProps', 'NodeLabel / NodeLabelProps', 'Coordinate / CoordinateProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['node / InputNode', 'NodeOptions', 'coordinate / InputCoordinate', 'CoordinateOptions'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['BoundaryFitContext', 'NodeTextColor'],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: [
        'BoundaryDefinition',
        'InputBoundaryDefinition',
        'ShapeDefinition',
        'InputShapeDefinition',
        'ShapeCircumscribedGeometry',
        'defineBoundary',
        'defineShape',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRCoordinate', 'IRNode', 'IRNodeLabel', 'IRNodeLayout', 'IRNodeStyle'],
      schemas: [
        'NodeSchema',
        'NodeStyleSchema',
        'NodeLayoutSchema',
        'NodeLabelSchema',
        'NodeLabelSidePositionSchema',
        'NodeLabelPinSchema',
        'CoordinateSchema',
        'BoundarySchema',
        'BoundaryLabelSchema',
      ],
    },
  ],
  'kernel/components/path': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: [
        'Path / PathProps',
        'Draw / DrawProps',
        'Step / StepProps',
        'StepLabel / StepLabelProps',
        'PathLabel / PathLabelProps',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: [
        'ArcStepProps',
        'AxisLineStepProps',
        'BendStepProps',
        'CirclePathStepProps',
        'CubicStepProps',
        'CurveStepProps',
        'CycleStepProps',
        'EllipsePathStepProps',
        'FoldStepProps',
        'LineStepProps',
        'MoveStepProps',
        'RectangleStepProps',
        'SmoothStepProps',
        'CanonicalPathLabelPlacement',
        'InputPathLabelPlacement',
        'PathPositionMode',
        'PathPositionGeometry',
        'InputPathBoundaryLabel',
        'PathDefinitionLayoutContext',
        'PathDefinitionEmitContext',
        'PathDefinitionLayout',
        'PathLayoutPart',
        'PathStrokeGeometry',
        'WayDSL',
        'WayItem',
        'DrawWay',
        'pathLabelPositionRatioOf',
        'resolvePathLabelPlacement',
        'samplePathRoute',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['path / InputPath', 'PathOptions', 'InputStep'],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: [
        'ArrowDefinition',
        'MarkDefinition',
        'MarkEmitContext',
        'PathDefinition',
        'definePath',
        'defineArrow',
        'defineMark',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: [
        'PathSchema',
        'StepSchema',
        'MoveStepSchema',
        'LineStepSchema',
        'AxisLineStepSchema',
        'FoldStepSchema',
        'CycleStepSchema',
        'CurveStepSchema',
        'CubicStepSchema',
        'BendStepSchema',
        'ArcStepSchema',
        'CirclePathStepSchema',
        'EllipsePathStepSchema',
        'RectangleStepSchema',
        'SmoothStepSchema',
        'PathLabelSchema',
        'PathArrowSchema',
        'MarkStyleSchema',
        'PathMarkPlacementSchema',
        'ArrowDetailSchema',
        'ArrowStyleSchema',
      ],
    },
  ],
  'kernel/components/scope': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Scope / ScopeProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['scope / InputScope', 'ScopeOptions'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRScope', 'IRScopeDefaults', 'IRScopePosition', 'IRScopePositionTarget', 'IRScopeProperties'],
      schemas: [
        'ScopeSchema',
        'ScopePositionSchema',
        'ScopeAnchorPositionSchema',
        'ScopeSelfPointSchema',
        'ScopeDefaultsSchema',
        'ClipSchema',
        'RectClipSchema',
      ],
    },
  ],
  'kernel/packages/foundation': [
    {
      title: { zh: 'ID 分配', en: 'ID allocation' },
      members: ['IdAllocator', 'createIdAllocator', 'resolveUniqueId'],
      schemas: [],
    },
    {
      title: {
        zh: '错误契约',
        en: 'Error contracts',
      },
      members: [
        'RetikzError',
        'RetikzFoundationError',
        'RetikzErrorOptions',
        'RetikzFoundationErrorCode',
        'isRetikzError',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '类型工具',
        en: 'Type utilities',
      },
      members: [
        'AssertEqual',
        'Awaitable',
        'NonEmptyReadonlyArray',
        'OpenString',
        'ValueOf',
        'RequireExactlyOne',
        'WithOptionalProperties',
        'WithRequiredProperties',
        'createOpenStringSchema',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '数据容器',
        en: 'Data containers',
      },
      members: [
        'JsonObject',
        'JsonValue',
        'assertPlainDataContainers',
        'cloneAndFreezeJson',
        'isJsonStructurallyEqual',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '属性路径',
        en: 'Property paths',
      },
      members: [
        'PropertyPath',
        'isPropertyPathEqual',
        'hasPropertyPathPrefix',
        'comparePropertyPaths',
        'encodePropertyPath',
        'formatPropertyPath',
        'readPropertyPath',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '性能追踪',
        en: 'Performance tracing',
      },
      members: ['PerformanceTraceRecord', 'PerformanceTraceSink'],
      schemas: [],
    },
    {
      title: {
        zh: '校验与集合工具',
        en: 'Validation and collection utilities',
      },
      members: [
        'MergePropertiesOptions',
        'ObjectPropertiesEqualOptions',
        'isObjectPropertiesEqual',
        'isRecord',
        'assertNonEmptyString',
        'assertPositiveNumber',
        'createReadonlyMap',
        'pickDefined',
        'mergeDefinedProperties',
        'mergeProperties',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '颜色解析',
        en: 'Color parsing',
      },
      members: ['ParsedCssColor', 'compositeOpaqueColor', 'parseStaticCssColor'],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: [
        'JsonValueSchema',
        'JsonObjectSchema',
        'NonBlankStringSchema',
        'PositiveNumberSchema',
        'NonNegativeNumberSchema',
        'PositiveIntegerSchema',
        'NonNegativeIntegerSchema',
        'NormalizedFractionSchema',
      ],
    },
  ],
  'kernel/packages/math': [
    {
      title: { zh: '角度与扫描', en: 'Angles and sweeps' },
      members: ['AngleRange', 'DEG_TO_RAD', 'RAD_TO_DEG', 'alignAngleSweep', 'normalizeAngleRange', 'normalizeDegrees'],
      schemas: [],
    },
    {
      title: { zh: '轮廓与圆角', en: 'Contours and fillets' },
      members: [
        'ArcSegment',
        'ContourCommand',
        'ContourSegment',
        'FilletSolution',
        'buildContourCommands',
        'intersectContourRay',
        'solveContourFillets',
        'rectOutline',
        'verticesToSegments',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '坐标变换',
        en: 'Coordinate transforms',
      },
      members: [
        'AffineMatrix',
        'applyAffine',
        'getAffineSimilarityScale',
        'isFiniteNonSingularAffine',
        'localToWorld',
        'multiplyAffine',
        'worldToLocal',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '形状与弧段',
        en: 'Shapes and arcs',
      },
      members: [
        'InputArcBoundingCandidates',
        'Circle',
        'Ellipse',
        'InputEllipseArcAnglePoint',
        'InputEllipseArcBoundingCandidates',
        'EllipseCircumscribeMode',
        'circle',
        'ellipse',
        'polygon',
        'triangle',
        'collectArcBoundingCandidates',
        'collectEllipseArcBoundingCandidates',
        'convexHull',
        'pointAtArcAngle',
        'pointAtEllipseArcAngle',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '边界与尺寸',
        en: 'Bounds and dimensions',
      },
      members: [
        'AxisAlignedBounds',
        'BoundsHalfAxes',
        'BoundsInsets',
        'BoundsRect',
        'CenteredBox',
        'CenteredShape',
        'boundsOf',
        'boundsRectsIntersect',
        'boundsToRect',
        'centerOfBounds',
        'cornersOfBounds',
        'expandBounds',
        'halfAxesOfBounds',
        'intersectBoundsRects',
        'isFiniteBoundsRect',
        'isPositiveBoundsRect',
        'mergeBounds',
        'mergeBoundsRects',
        'rectToBounds',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '几何相交',
        en: 'Geometric intersections',
      },
      members: ['InputCircleCircle', 'InputLineCircle', 'InputLineLine', 'intersect'],
      schemas: [],
    },
    {
      title: {
        zh: '曲线与采样',
        en: 'Curves and sampling',
      },
      members: [
        'CircularArcCurveSegment',
        'CubicBezierCurveSegment',
        'CubicSegment',
        'CurveApproximationOptions',
        'CurveInterpolation',
        'CurveInterpolationOptions',
        'CurveLengthModel',
        'curveMetrics',
        'CurveParameterAtDistanceOptions',
        'CurveSegment',
        'CurveSegmentSample',
        'EllipseArcCurveSegment',
        'InterpolatedCurveStep',
        'LineCurveSegment',
        'QuadraticBezierCurveSegment',
        'StepCurveInterpolation',
        'curve',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '向量与数值',
        en: 'Vectors and numbers',
      },
      members: [
        'NumericRange',
        'Position',
        'Vector2',
        'AFFINE_IDENTITY',
        'DEFAULT_EPSILON',
        'point',
        'vector2',
        'clamp',
        'isFiniteNumber',
        'isFinitePoint',
        'lerp',
      ],
      schemas: [],
    },
  ],
  'kernel/packages/tex': [
    {
      title: {
        zh: '引擎与转换器',
        en: 'Engine and lowerer',
      },
      members: ['createMathJaxLowerTex', 'createMathJaxEngine', 'createLowerTex', 'MathJaxSvgEngine'],
      schemas: [],
    },
    {
      title: {
        zh: '配置与诊断',
        en: 'Configuration and diagnostics',
      },
      members: [
        'MathJaxProfile',
        'MathJaxExtension',
        'MathJaxEngineOptions',
        'TexLoweringOptions',
        'MathJaxLowerTexOptions',
        'TexLoweringDiagnostic',
      ],
      schemas: [],
    },
    {
      title: {
        zh: 'React 集成',
        en: 'React integration',
      },
      members: ['useLowerTex', 'MathJaxLowerTexState'],
      schemas: [],
    },
    {
      title: {
        zh: '错误契约',
        en: 'Error contracts',
      },
      members: ['RetikzTexError', 'RetikzTexErrorCode', 'RetikzTexErrorOptions'],
      schemas: [],
    },
  ],
  'kernel/packages/cli': [
    {
      title: {
        zh: '编译与导出',
        en: 'Compilation and rendering',
      },
      members: [
        'prepareDiagram',
        'renderPrepared',
        'renderSvg',
        'renderPng',
        'PrepareDiagramOptions',
        'PreparedDiagram',
        'RenderedSvg',
        'RenderedPng',
        'PngOptions',
        'TextMeasurerKind',
      ],
      schemas: [],
    },
    {
      title: {
        zh: 'Schema 查询',
        en: 'Schema discovery',
      },
      members: [
        'describeSchema',
        'SchemaDescriptionResult',
        'SchemaPackagesResult',
        'SchemaPackageSummary',
        'SchemaCatalogResult',
        'SchemaCatalogEntry',
        'SchemaDetailResult',
        'SchemaPathsDetailResult',
        'SchemaBatchDetailResult',
        'SchemaBatchEntry',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '诊断与错误契约',
        en: 'Diagnostics and errors',
      },
      members: [
        'CliDiagnostic',
        'RetikzCliError',
        'RetikzCliErrorCode',
        'RetikzCliErrorDetails',
        'RetikzCliErrorOptions',
        'isRetikzCliError',
      ],
      schemas: [],
    },
  ],
  'kernel/visual/animation': [
    {
      title: {
        zh: '预设与编排',
        en: 'Presets and orchestration',
      },
      members: [
        'AnimationPresetOptions',
        'CameraToOptions',
        'ColorShiftOptions',
        'LoopOptions',
        'ScaleInOptions',
        'SlideInOptions',
        'cameraTo',
        'colorShift',
        'drawOn',
        'fadeIn',
        'loop',
        'scaleIn',
        'slideIn',
        'stagger',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '动画声明',
        en: 'Animation declarations',
      },
      members: [
        'IRAnimationTrack',
        'IRKeyframe',
        'AnimationDirection',
        'AnimationFill',
        'AnimationTrigger',
        'AnimationEasing',
        'AnimationProperty',
        'AnimationTransformProperty',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '播放与扩展',
        en: 'Playback and extensions',
      },
      members: ['AnimationControls'],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: ['ElementAnimationTrackSchema', 'SceneAnimationTrackSchema', 'AnimationTrackSchema'],
    },
  ],
  'kernel/visual/style': [
    {
      title: {
        zh: '图案',
        en: 'Patterns',
      },
      members: [
        'IRPatternLineStyle',
        'IRPatternPaint',
        'PatternDefinition',
        'PatternEmitContext',
        'PatternEmitOutput',
        'PatternEmitResult',
        'BuiltinPatternShape',
        'definePattern',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '投影',
        en: 'Shadows',
      },
      members: ['IRDropShadow', 'ShadowTokenRef'],
      schemas: [],
    },
    {
      title: {
        zh: '混合',
        en: 'Blending',
      },
      members: ['BlendMode'],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: [
        'PatternPaintSchema',
        'PatternLineStyleSchema',
        'PatternLineStyleOverrideSchema',
        'PatternLineStyleCycleSchema',
        'DropShadowSchema',
      ],
    },
  ],
  'library/extension/ribbon': [
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['RibbonCapContext', 'RibbonCapGeometry', 'RibbonWidthProfileContext'],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: [
        'RibbonCapDefinition',
        'InputRibbonWidthProfileDefinition',
        'RibbonWidthProfileDefinition',
        'ribbonPathDefinition',
        'createRibbonPathDefinition',
        'createRibbonProviderContribution',
        'defineRibbonCap',
        'defineRibbonWidthProfile',
        'bulgeRibbonWidthProfileDefinition',
        'buttRibbonCapDefinition',
        'squareRibbonCapDefinition',
        'roundRibbonCapDefinition',
        'arcRibbonCapDefinition',
        'extensionRibbonCapDefinitions',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '常量与枚举',
        en: 'Constants and enums',
      },
      members: [
        'RibbonMode',
        'RibbonAlignment',
        'RibbonLabelPlacement',
        'BuiltinRibbonCap',
        'RibbonArcCapSweep',
        'RibbonWidthInterpolation',
        'RibbonTaperInterpolation',
        'BuiltinRibbonWidthProfile',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: [
        'RibbonPathSchema',
        'RibbonPathOptionsSchema',
        'RibbonLabelSchema',
        'CenterlineRibbonPathOptionsSchema',
        'BoundaryRibbonPathOptionsSchema',
        'RibbonWidthSchema',
        'FixedRibbonWidthSchema',
        'TaperRibbonWidthSchema',
        'StopsRibbonWidthSchema',
        'RibbonWidthStopSchema',
        'ProfileRibbonWidthSchema',
        'RibbonWidthProfileNameSchema',
        'RibbonEndpointSchema',
        'RibbonCapSchema',
        'RibbonArcCapSchema',
        'RibbonSamplingSchema',
        'RibbonFixedSamplingSchema',
        'RibbonAdaptiveSamplingSchema',
        'RibbonDirectionSchema',
      ],
    },
  ],
  'library/layout/flex-layout': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['FlexLayout / FlexLayoutProps', 'FlexLayoutItem / FlexLayoutItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'flexLayout / FlexLayoutOptions',
        'InputFlexLayoutItem',
        'flexLayoutInputEmbedAdapter',
        'createFlexLayout / InputFlexLayoutConfig',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: [
        'FlexLayoutArtifact',
        'FlexMainDistribution',
        'FlexLayoutDirection',
        'FlexLayoutWrap',
        'calculateFlexLayout',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRFlexLayout', 'IRFlexLayoutItem'],
      schemas: ['FlexLayoutSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['flexLayoutDefinition', 'flexLayoutProvider'],
      schemas: [],
    },
  ],
  'library/layout/mechanics': [
    {
      title: {
        zh: '容器盒模型与子项契约',
        en: 'Container box and item contracts',
      },
      members: [
        'LAYOUT_NAMESPACE',
        'LayoutType',
        'LAYOUT_MAX_TRACKS_PER_AXIS',
        'IRLayoutContainerBox',
        'CanonicalLayoutContainerBox',
        'IRLayoutSize',
        'IRLayoutAxisSize',
        'IRLayoutTrackBreadth',
        'IRLayoutTrackSize',
        'IRLayoutSelfPoint',
        'IRLayoutItemBase',
        'IRLayoutItem',
        'LayoutAxisSizeKind',
        'LayoutItemKind',
        'LayoutAlignment',
        'LayoutAlignmentWithBaseline',
        'LayoutDistribution',
        'LayoutOverflow',
        'LayoutSelfPointKind',
      ],
      schemas: [
        'LayoutContainerBoxSchema',
        'LayoutSizeSchema',
        'LayoutAxisSizeSchema',
        'LayoutSelfPointSchema',
        'LayoutTrackBreadthSchema',
        'LayoutTrackSizeSchema',
        'LayoutItemBaseSchema',
        'LayoutItemSchema',
      ],
    },
    {
      title: {
        zh: '尺寸求解与几何辅助',
        en: 'Sizing resolution and geometry helpers',
      },
      members: [
        'resolveLayoutContainerBox',
        'calculateLayoutAxisSize / InputLayoutAxisSizeResolution',
        'LayoutAxisSizeResolution',
        'contentRectOf',
        'positionedLayoutSlotOf / InputPositionedLayoutSlot',
        'compensatedLayoutSum',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '布局分组、提案与放置投影',
        en: 'Layout groups, proposals and placement projections',
      },
      members: [
        'LayoutItemPlacement',
        'layoutItemPlacementsKey',
        'InputLayoutItem',
        'LayoutGroupCalculator',
        'LayoutGroupContext',
        'LayoutGroupResult',
        'intrinsicLayoutProposal',
        'exactLayoutProposal',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '编译产物与调试辅助框',
        en: 'Compile artifacts and layout guides',
      },
      members: [
        'LayoutArtifact',
        'LayoutArtifactContainer',
        'LayoutArtifactItemBase',
        'LayoutArtifactRect',
        'LayoutSpacingArtifact',
        'LayoutTrackArtifact',
        'LayoutSpacingKind',
        'LayoutGuides',
        'LayoutGuideConfig',
        'InputLayoutGuides',
        'LayoutGuideOptions',
        'LayoutGuideLayer',
        'createLayoutGuides',
        'layoutGuides',
      ],
      schemas: [
        'LayoutArtifactSchema',
        'LayoutArtifactContainerSchema',
        'LayoutArtifactItemBaseSchema',
        'LayoutArtifactRectSchema',
        'LayoutSpacingArtifactSchema',
        'LayoutTrackArtifactSchema',
      ],
    },
    {
      title: {
        zh: '错误契约',
        en: 'Error contracts',
      },
      members: ['RetikzLayoutError', 'RetikzLayoutErrorCode', 'RetikzLayoutErrorOptions'],
      schemas: [],
    },
  ],
  'library/layout/grid-layout': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['GridLayout / GridLayoutProps', 'GridLayoutItem / GridLayoutItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'gridLayout / GridLayoutOptions',
        'InputGridLayoutItem',
        'gridLayoutInputEmbedAdapter',
        'createGridLayout / InputGridLayoutConfig',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['GridLayoutArtifact', 'IRGridPlacement', 'GridAutoFlow', 'GridOverlapPolicy', 'calculateGridLayout'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRGridLayout', 'IRGridLayoutItem'],
      schemas: ['GridLayoutSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['gridLayoutDefinition', 'gridLayoutProvider'],
      schemas: [],
    },
  ],
  'library/layout/overlay-layout': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['OverlayLayout / OverlayLayoutProps', 'OverlayLayoutItem / OverlayLayoutItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'overlayLayout / OverlayLayoutOptions',
        'InputOverlayLayoutItem',
        'overlayLayoutInputEmbedAdapter',
        'createOverlayLayout / InputOverlayLayoutConfig',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IROverlayLayout', 'IROverlayLayoutItem'],
      schemas: ['OverlayLayoutSchema'],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['OverlayLayoutArtifact', 'IROverlayPlacement', 'LayoutSizeParticipation', 'OverlayPlacementKind'],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['overlayLayoutDefinition', 'overlayLayoutProvider'],
      schemas: [],
    },
  ],
  'library/layout/track-layout': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: [
        'TrackLayout / TrackLayoutProps',
        'TrackLayoutItem / TrackLayoutItemProps',
        'TrackLayoutSlot / TrackLayoutSlotProps',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'trackLayout / TrackLayoutOptions',
        'InputTrackLayoutItem',
        'InputTrackLayoutSlot',
        'trackLayoutInputEmbedAdapter',
        'createTrackLayout / InputTrackLayoutConfig',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: [
        'TrackLayoutArtifact',
        'TrackLayoutDirection',
        'TrackLayoutWrap',
        'TrackLayoutTrackScope',
        'IRTrackLayoutTrack',
        'IRTrackLayoutSlot',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRTrackLayout', 'IRTrackLayoutItem'],
      schemas: ['TrackLayoutSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['trackLayoutDefinition', 'trackLayoutProvider'],
      schemas: [],
    },
  ],
  'diagram/lane/branch': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['BranchDiagram / BranchDiagramProps', 'BranchNode / BranchNodeProps', 'Branch / BranchProps'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: [
        'BRANCH_DIAGRAM_EMBED_KIND',
        'BranchDiagramArtifact',
        'InputBranchLayout',
        'InputBranchLayoutNode',
        'BranchLayoutNodeOutput',
        'BranchLayoutOutput',
        'BranchLayoutSegmentOutput',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'branchDiagram / BranchDiagramOptions',
        'normalizeBranchDiagram / InputBranchDiagram',
        'InputBranch',
        'InputBranchNode',
        'branchDiagramInputEmbedAdapter',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: [
        'BranchDiagramDefinitionOptions',
        'BranchLayoutCatalogEntry',
        'BranchLayoutDefinition',
        'branchDiagramProviderKey',
        'buildBranchLayoutCatalog',
        'lanesBranchLayoutDefinition',
        'createBranchDiagramProvider',
        'createBranchDiagramProviderContribution',
        'defineBranchLayout',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRBranch', 'IRBranchDiagram', 'IRBranchLayoutIntent', 'IRBranchNode'],
      schemas: [
        'BranchDiagramSchema',
        'BranchNodeSchema',
        'BranchSchema',
        'BranchLayoutIntentSchema',
        'BranchNodeLayoutSchema',
      ],
    },
  ],
  'diagram/link/flow': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: [
        'FlowDiagram / FlowDiagramProps',
        'FlowNode / FlowNodeProps',
        'FlowNodes / FlowNodesProps',
        'FlowGroup / FlowGroupProps',
        'FlowLayout / FlowLayoutProps',
        'FlowEdge / FlowEdgeProps',
        'FlowEdges / FlowEdgesProps',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'flowDiagram / FlowDiagramOptions',
        'normalizeFlowDiagram / InputFlowDiagram',
        'flowDiagramInputEmbedAdapter',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: [
        'FlowBendRoute',
        'FlowBezierRoute',
        'FlowBezierRouting',
        'FlowDiagramArtifact',
        'FlowEndpointTarget',
        'CanonicalFlowEndpoint',
        'FlowLayoutExecutionContext',
        'FlowLayoutLabelPlacement',
        'InputFlowLayoutEdge',
        'FlowLayoutEdgeOutput',
        'FlowLayoutRoute',
        'CanonicalFlowRouting',
        'FlowRoutePointsQuery',
        'FlowRoutingCapability',
        'FlowSmoothRoute',
        'FlowSmoothRouting',
        'buildFlowLayoutCatalog',
        'routeFlowEdges',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: [
        'FlowDiagramDefinitionOptions',
        'FlowLayoutDefinition',
        'createFlowDiagramProviderContribution',
        'defineFlowLayout',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRFlowDiagram', 'IRFlowEndpoint'],
      schemas: [
        'FlowDiagramSchema',
        'FlowNodeSchema',
        'FlowGroupSchema',
        'FlowLayoutSchema',
        'FlowEndpointSchema',
        'FlowEndpointTargetSchema',
        'FlowEdgeSchema',
        'FlowRoutingSchema',
        'FlowDefaultsSchema',
      ],
    },
  ],
  'library/standard/block': [
    {
      title: { zh: '组件', en: 'Components' },
      members: [
        'Block',
        'BlockHeader',
        'BlockTitle',
        'BlockDescription',
        'BlockContent',
        'BlockSection',
        'BlockField',
        'BlockFooter',
        'ObjectBlock',
        'TypeBlock',
        'ClassBlock',
        'InstanceBlock',
        'FunctionBlock',
        'LogicBlock',
        'PackageBlock',
        'ModuleBlock',
        'BlockProps',
        'BlockSectionProps',
        'BlockFieldProps',
      ],
      schemas: [],
    },
    {
      title: { zh: '编写函数', en: 'Vanilla builders' },
      members: [
        'block',
        'blockHeader',
        'blockTitle',
        'blockDescription',
        'blockContent',
        'blockSection',
        'blockField',
        'blockFooter',
        'objectBlock',
        'typeBlock',
        'classBlock',
        'instanceBlock',
        'functionBlock',
        'logicBlock',
        'packageBlock',
        'moduleBlock',
      ],
      schemas: [],
    },
    {
      title: { zh: '持久化契约', en: 'Persistent contracts' },
      members: [
        'IRBlock',
        'InputBlockConfig',
        'blockProviderContribution',
        'BlockPartSchema',
        'BlockSchema',
        'BlockHeaderSchema',
        'BlockTitleSchema',
        'BlockDescriptionSchema',
        'BlockContentSchema',
        'BlockSectionSchema',
        'BlockFieldSchema',
        'BlockFooterSchema',
        'ObjectBlockSchema',
        'TypeBlockSchema',
        'ClassBlockSchema',
        'InstanceBlockSchema',
        'FunctionBlockSchema',
        'LogicBlockSchema',
        'PackageBlockSchema',
        'ModuleBlockSchema',
        'CodeBlockFieldsSchema',
        'CodeParameterSchema',
        'CodeMethodSchema',
        'CodeLogicSchema',
        'CodePropertySchema',
        'CodeSignatureSchema',
        'IRCodeBlock',
      ],
      schemas: [],
    },
    {
      title: { zh: '代码卡片', en: 'Code cards' },
      members: [
        'createObjectBlock',
        'createTypeBlock',
        'createClassBlock',
        'createInstanceBlock',
        'createFunctionBlock',
        'createLogicBlock',
        'createPackageBlock',
        'createModuleBlock',
        'codeEntityProviderContribution',
        'CodeBlockDefinition',
        'CodeBlockComposeContext',
        'CodeBlockComposeResult',
        'CodeBlockTokens',
        'defineCodeBlock',
        'createCodeBlockProviderContribution',
      ],
      schemas: [],
    },
  ],
  'viz/data/model': [
    {
      title: {
        zh: '数据与字段声明',
        en: 'Data and field declarations',
      },
      members: [
        'Datasets',
        'DataRecord',
        'FieldResolution',
        'IRDataFieldDefinition',
        'IRDataModel',
        'IRDataReference',
        'CanonicalFieldValue',
        'FieldResolver',
        'FieldMeasurementType',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '字段格式',
        en: 'Field formats',
      },
      members: [
        'FieldFormat',
        'FieldFormatDefinition',
        'BuiltinDataFieldFormat',
        'defineFieldFormat',
        'resolveFormatRegistry',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '字段排序',
        en: 'Field ordering',
      },
      members: [
        'FieldOrderContext',
        'FieldOrderDefinition',
        'BuiltinCategoryOrderMode',
        'defineFieldOrder',
        'resolveCategoryDomain',
        'resolveFieldOrderRegistry',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '配置与校验',
        en: 'Configuration and validation',
      },
      members: [],
      schemas: ['DataReferenceSchema', 'DataModelSchema', 'FieldDefinitionSchema'],
    },
  ],
  'viz/data/transform': [
    {
      title: {
        zh: '变换声明',
        en: 'Transform declarations',
      },
      members: ['IRDataTransform', 'IRDataTransformDeclaration'],
      schemas: ['DataTransformSchema', 'DataTransformDeclarationSchema', 'CustomDataTransformSchema'],
    },
    {
      title: {
        zh: '变换定义与实现',
        en: 'Transform definitions and implementations',
      },
      members: [
        'DataTransformDefinition',
        'InputDataTransformDefinition',
        'AnyDataTransformDefinition',
        'DataOperatorRegistries',
        'DataTransformDefinitionRegistries',
        'DataTransformRegistries',
        'DataTransformSemanticContext',
        'DataTransformImplementation',
        'AnyDataTransformImplementation',
        'DataTransformContext',
        'defineDataTransform',
        'defineDataTransformImplementation',
        'resolveDataTransformRegistry',
        'resolveDataTransformImplementationRegistry',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '行选择',
        en: 'Row selection',
      },
      members: [
        'IRDataSelectorOperation',
        'RowSelection',
        'DataSelectorOperator',
        'DataSelectorDefinition',
        'AnyDataSelectorDefinition',
        'DataSelectorImplementation',
        'AnyDataSelectorImplementation',
        'defineDataSelector',
        'defineDataSelectorImplementation',
        'resolveDataSelectorRegistry',
        'resolveDataSelectorImplementationRegistry',
      ],
      schemas: ['SelectorOperationSchema'],
    },
    {
      title: {
        zh: '统计归约',
        en: 'Statistical reduction',
      },
      members: [
        'IRDataReducerOperation',
        'IRDataReducerMetrics',
        'DataReducerOperator',
        'DataReducerDefinition',
        'AnyDataReducerDefinition',
        'DataReducerImplementation',
        'AnyDataReducerImplementation',
        'defineDataReducer',
        'defineDataReducerImplementation',
        'resolveDataReducerRegistry',
        'resolveDataReducerImplementationRegistry',
      ],
      schemas: ['ReducerOperationSchema', 'ReducerMetricsSchema'],
    },
    {
      title: {
        zh: '回归拟合',
        en: 'Regression fitting',
      },
      members: [
        'IRDataRegressionMethod',
        'DataRegressionPair',
        'DataRegressionScore',
        'evaluateDataRegression',
        'DataRegressionFitOptions',
        'DataRegressionOperator',
        'DataRegressionModel',
        'DataRegressionResolution',
        'DataRegressionDefinition',
        'AnyDataRegressionDefinition',
        'DataRegressionImplementation',
        'AnyDataRegressionImplementation',
        'defineDataRegression',
        'defineDataRegressionImplementation',
        'resolveDataRegression',
        'resolveDataRegressionRegistry',
        'resolveDataRegressionImplementationRegistry',
      ],
      schemas: ['DataRegressionMethodSchema'],
    },
    {
      title: {
        zh: '字段模型与阶段解析',
        en: 'Field models and stage resolution',
      },
      members: [
        'FieldModel',
        'DataTransformInputDescriptor',
        'DataTransformOutputDescriptor',
        'DataTransformOutputModelDescriptor',
        'DataTransformOperator',
        'DataTransformStage',
        'DataTransformResolution',
        'DataTransformResolveOptions',
        'collectDataTransformFields',
        'describeDataTransformInput',
        'resolveDataTransforms',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '执行与调度',
        en: 'Execution and scheduling',
      },
      members: [
        'IRDataExecution',
        'DataInputBinding',
        'DataInputBindings',
        'InputDataTransformStage',
        'DataTransformExecutionRequirements',
        'DataTransformStageSupport',
        'DataTransformStageImplementation',
        'DataTransformImplementationProvider',
        'DataTransformProviderRegistration',
        'DataTransformRequestOptions',
        'DataTransformExecutionOptions',
        'DataTransformPreparation',
        'DataTransformExecution',
        'DataTransformExecutor',
        'DataTransformResult',
        'DataTransformDiagnostic',
        'mergeDataExecution',
        'createDataTransformExecutor',
        'executeDataTransforms',
        'resolveCanonicalDataInput',
      ],
      schemas: ['DataExecutionSchema'],
    },
    {
      title: {
        zh: '同步调用',
        en: 'Synchronous calls',
      },
      members: [
        'applyDataTransforms',
        'ApplyDataTransformsOptions',
        'ApplyDataTransformsResult',
        'ApplyDataTransformsViewResult',
      ],
      schemas: [],
    },
  ],
  'library/standard/collection/array': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Array / ArrayProps', 'ArrayItem / ArrayItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['array / ArrayOptions', 'arrayInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRArray', 'IRArrayCell', 'IRArrayIndex', 'IRArrayIndexStyle'],
      schemas: ['ArraySchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['arrayDefinition', 'arrayProvider', 'arrayProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputArrayConfig', 'createArray', 'getArrayCellId'],
      schemas: [],
    },
  ],
  'library/standard/collection/chain': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: [
        'Chain / ChainProps',
        'ChainCell / ChainCellProps',
        'ChainParallel / ChainParallelProps',
        'ChainBranch / ChainBranchProps',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['chain / ChainOptions', 'chainInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRChain'],
      schemas: ['ChainSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['chainDefinition', 'chainProvider', 'chainProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputChainConfig', 'createChain'],
      schemas: [],
    },
  ],
  'library/standard/collection/map': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Map / MapProps', 'MapEntry / MapEntryProps', 'MapKey / MapKeyProps', 'MapValue / MapValueProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['map / MapOptions', 'mapInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRMap'],
      schemas: ['MapSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['mapDefinition', 'mapProvider', 'mapProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputMapConfig', 'createMap'],
      schemas: [],
    },
  ],
  'library/standard/collection/matrix': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Matrix / MatrixProps', 'MatrixRow / MatrixRowProps', 'MatrixCell / MatrixCellProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['matrix / MatrixOptions', 'matrixInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRMatrix', 'IRMatrixAxisIndex'],
      schemas: ['MatrixSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['matrixDefinition', 'matrixProvider', 'matrixProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputMatrixConfig', 'createMatrix', 'getMatrixCellId'],
      schemas: [],
    },
  ],
  'library/standard/collection/queue': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Queue / QueueProps', 'QueueItem / QueueItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['queue / QueueOptions', 'queueInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRQueue'],
      schemas: ['QueueSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['queueDefinition', 'queueProvider', 'queueProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputQueueConfig', 'createQueue'],
      schemas: [],
    },
  ],
  'library/standard/collection/stack': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Stack / StackProps', 'StackItem / StackItemProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['stack / StackOptions', 'stackInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRStack'],
      schemas: ['StackSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['stackDefinition', 'stackProvider', 'stackProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputStackConfig', 'createStack'],
      schemas: [],
    },
  ],
  'library/standard/collection/tree': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Tree / TreeProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['tree / TreeOptions', 'treeInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRTree'],
      schemas: ['TreeSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['treeDefinition', 'treeProvider', 'treeProviderContribution'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['InputTreeConfig', 'createTree'],
      schemas: [],
    },
  ],
  'library/standard/presentation/axes': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Axes / AxesProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['axesInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['axes', 'AxesOptions', 'InputAxesConfig', 'createAxes'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRAxes'],
      schemas: ['AxesSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['axesDefinition', 'axesProvider'],
      schemas: [],
    },
  ],
  'library/standard/presentation/grid': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Grid / GridProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['gridInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['grid', 'GridOptions', 'InputGridConfig', 'IRGridLine', 'createGrid'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRGrid'],
      schemas: ['GridSchema', 'GridLineDirectionSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['gridDefinition', 'gridProvider'],
      schemas: [],
    },
  ],
  'library/standard/presentation/legend': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: [
        'Legend / LegendProps',
        'LegendTitle / LegendTitleProps',
        'LegendItem / LegendItemProps',
        'LegendRamp / LegendRampProps',
        'LegendTick / LegendTickProps',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['LegendOptions', 'legendInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['legend', 'InputLegendConfig', 'createLegend'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRLegend', 'IRLegendItem', 'IRLegendItemsContent', 'IRLegendRampContent', 'IRLegendTick'],
      schemas: ['LegendSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['legendDefinition', 'legendProvider', 'legendProviderContribution'],
      schemas: [],
    },
  ],
  'library/standard/presentation/surface': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Surface / SurfaceProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['SurfaceOptions', 'surfaceInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['surface', 'InputSurfaceConfig', 'createSurface'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRSurface', 'InputSurfaceFrame', 'calculateSurfaceContentProposal', 'layoutSurfaceFrame'],
      schemas: ['SurfaceSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['surfaceDefinition', 'surfaceProvider', 'surfaceProviderContribution'],
      schemas: [],
    },
  ],
  'library/standard/shape/arc-sector': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Arc / ArcProps', 'Sector / SectorProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['arc', 'sector', 'ArcOptions', 'SectorOptions', 'arcInputEmbedAdapter', 'sectorInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRArc', 'IRSector'],
      schemas: ['ArcSchema', 'SectorSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['arcDefinition', 'arcProvider', 'sectorDefinition', 'sectorProvider'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['createArc', 'createSector'],
      schemas: [],
    },
  ],
  'library/standard/shape/circle-ellipse': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Circle / CircleProps', 'Ellipse / EllipseProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: [
        'circle',
        'ellipse',
        'CircleOptions',
        'EllipseOptions',
        'circleInputEmbedAdapter',
        'ellipseInputEmbedAdapter',
      ],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRCircle', 'IREllipse'],
      schemas: ['CircleSchema', 'EllipseSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['circleDefinition', 'circleProvider', 'ellipseDefinition', 'ellipseProvider'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['createCircle', 'createEllipse'],
      schemas: [],
    },
  ],
  'library/standard/shape/polygon': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Polygon / PolygonProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['polygon', 'PolygonOptions', 'polygonInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRPolygon'],
      schemas: ['PolygonSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['polygonDefinition', 'polygonProvider'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['createPolygon'],
      schemas: [],
    },
  ],
  'library/standard/shape/rectangle': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Rectangle / RectangleProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['rectangle', 'RectangleOptions', 'rectangleInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRRectangle'],
      schemas: ['RectangleSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['rectangleDefinition', 'rectangleProvider'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['createRectangle'],
      schemas: [],
    },
  ],
  'library/standard/shape/star': [
    {
      title: {
        zh: '组件声明',
        en: 'Component declarations',
      },
      members: ['Star / StarProps'],
      schemas: [],
    },
    {
      title: {
        zh: '直接调用',
        en: 'Direct calls',
      },
      members: ['star', 'StarOptions', 'starInputEmbedAdapter'],
      schemas: [],
    },
    {
      title: {
        zh: '持久化配置',
        en: 'Persistent configuration',
      },
      members: ['IRStar'],
      schemas: ['StarSchema'],
    },
    {
      title: {
        zh: '扩展定义与注册',
        en: 'Extension definitions and registration',
      },
      members: ['starDefinition', 'starProvider'],
      schemas: [],
    },
    {
      title: {
        zh: '执行与辅助契约',
        en: 'Execution and supporting contracts',
      },
      members: ['createStar'],
      schemas: [],
    },
  ],
};
