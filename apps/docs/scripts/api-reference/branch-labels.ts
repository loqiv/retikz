/** 节点共用的可选正文来源 */
const nodeContentBranches = [
  { value: 'text', field: 'text', required: true, label: { zh: '正文属性', en: 'Text prop' } },
  { value: 'children', field: 'text', type: 'never', label: { zh: 'JSX 子元素', en: 'JSX children' } },
] as const;

/** 区间与点标记共享同一组可选、互斥的视图绑定 */
const markViewBranches = [
  {
    value: 'viewId',
    field: 'viewId',
    type: 'string',
    label: { zh: '坐标视图', en: 'Coordinate view' },
  },
  { value: 'facetId', field: 'facetId', type: 'string', label: { zh: '分面', en: 'Facet' } },
  { value: 'trackId', field: 'trackId', type: 'string', label: { zh: '轨道', en: 'Track' } },
  { value: 'xAxisId', field: 'xAxisId', type: 'string', label: { zh: 'X 轴', en: 'X axis' } },
  { value: 'yAxisId', field: 'yAxisId', type: 'string', label: { zh: 'Y 轴', en: 'Y axis' } },
] as const;

/** LLM 审阅的分支名称，以判别字段类型或入口必填性匹配，避免依赖 TypeScript 分支顺序 */
export const apiReferenceBranchLabels: Readonly<
  Partial<
    Record<
      string,
      ReadonlyArray<{
        value: string;
        field: string;
        type?: string;
        required?: boolean;
        and?: ReadonlyArray<{ field: string; type?: string; required?: boolean }>;
        label: { zh: string; en: string };
      }>
    >
  >
> = {
  '@retikz/cli#SchemaDescriptionResult': [
    { value: 'packages', field: 'packages', required: true, label: { zh: '包目录', en: 'Package list' } },
    {
      value: 'catalog',
      field: 'schemas',
      type: 'Array<SchemaCatalogEntry>',
      label: { zh: '组件目录', en: 'Component catalog' },
    },
    { value: 'detail', field: 'schema', required: true, label: { zh: '组件契约', en: 'Component schema' } },
    { value: 'paths', field: 'paths', required: true, label: { zh: '批量路径契约', en: 'Batch path schemas' } },
    {
      value: 'batch',
      field: 'schemas',
      type: 'Array<SchemaBatchEntry>',
      label: { zh: '批量组件契约', en: 'Batch component schemas' },
    },
  ],
  '@retikz/plot-react#IntervalMarkProps': markViewBranches,
  '@retikz/plot-react#PathMarkProps': markViewBranches,
  '@retikz/plot-react#PointMarkProps': markViewBranches,
  '@retikz/plot-react#PlotAxisProps': [
    {
      value: 'viewId',
      field: 'viewId',
      type: 'string',
      label: { zh: '坐标视图', en: 'Coordinate view' },
    },
    { value: 'facetId', field: 'facetId', type: 'string', label: { zh: '分面', en: 'Facet' } },
    { value: 'scaffoldId', field: 'scaffoldId', type: 'string', label: { zh: '脚手架', en: 'Scaffold' } },
    { value: 'trackId', field: 'trackId', type: 'string', label: { zh: '轨道', en: 'Track' } },
  ],
  '@retikz/plot-react#PlotScaleProps': [
    { value: 'log', field: 'type', type: "'log'", label: { zh: '对数', en: 'Logarithmic' } },
    { value: 'pow', field: 'type', type: "'pow'", label: { zh: '幂次', en: 'Power' } },
    { value: 'symlog', field: 'type', type: "'symlog'", label: { zh: '对称对数', en: 'Symmetric logarithmic' } },
    {
      value: 'continuous',
      field: 'singleValueSpan',
      label: { zh: '连续映射', en: 'Continuous mapping' },
      and: [
        { field: 'base', type: 'never' },
        { field: 'constant', type: 'never' },
        { field: 'exponent', type: 'never' },
      ],
    },
    { value: 'band', field: 'type', type: "'band'", label: { zh: '分类带宽', en: 'Category bands' } },
    { value: 'point', field: 'type', type: "'point'", label: { zh: '分类点位', en: 'Category points' } },
    { value: 'custom', field: 'params', label: { zh: '自定义', en: 'Custom' } },
  ],
  '@retikz/plot-vanilla#InputPlotScale': [
    { value: 'log', field: 'type', type: "'log'", label: { zh: '对数', en: 'Logarithmic' } },
    { value: 'pow', field: 'type', type: "'pow'", label: { zh: '幂次', en: 'Power' } },
    { value: 'symlog', field: 'type', type: "'symlog'", label: { zh: '对称对数', en: 'Symmetric logarithmic' } },
    {
      value: 'continuous',
      field: 'singleValueSpan',
      label: { zh: '连续映射', en: 'Continuous mapping' },
      and: [
        { field: 'base', type: 'never' },
        { field: 'constant', type: 'never' },
        { field: 'exponent', type: 'never' },
      ],
    },
    { value: 'band', field: 'type', type: "'band'", label: { zh: '分类带宽', en: 'Category bands' } },
    { value: 'point', field: 'type', type: "'point'", label: { zh: '分类点位', en: 'Category points' } },
    { value: 'custom', field: 'params', label: { zh: '自定义', en: 'Custom' } },
  ],
  '@retikz/plot#CoordinateRoles': [
    {
      value: '1d',
      field: 'x',
      label: { zh: '一维（x）', en: '1D (x)' },
      and: [
        { field: 'y', type: 'never' },
        { field: 'z', type: 'never' },
      ],
    },
    {
      value: '2d',
      field: 'y',
      type: 'CoordinateRoleCapability',
      label: { zh: '二维（x, y）', en: '2D (x, y)' },
      and: [{ field: 'z', type: 'never' }],
    },
    {
      value: '3d',
      field: 'z',
      type: 'CoordinateRoleCapability',
      label: { zh: '三维（x, y, z）', en: '3D (x, y, z)' },
    },
  ],
  '@retikz/plot#AxisGeometry': [
    { value: 'closed', field: 'closed', type: 'true', label: { zh: '闭合轴', en: 'Closed axis' } },
    { value: 'straight', field: 'straight', type: 'true', label: { zh: '开放直线轴', en: 'Open straight axis' } },
    {
      value: 'curved',
      field: 'closed',
      required: false,
      and: [{ field: 'straight', required: false }],
      label: { zh: '开放曲线轴', en: 'Open curved axis' },
    },
  ],
  '@retikz/plot#CellGeometry': [
    { value: 'rect', field: 'kind', type: "'rect'", label: { zh: '矩形', en: 'Rectangle' } },
    { value: 'sector', field: 'kind', type: "'sector'", label: { zh: '环形扇区', en: 'Annular sector' } },
    { value: 'contour', field: 'kind', type: "'contour'", label: { zh: '轮廓', en: 'Contour' } },
  ],
  '@retikz/plot#AdjustmentDefinition': [
    { value: 'role', field: 'space', type: "'role'", label: { zh: '角色空间', en: 'Role space' } },
    { value: 'screen', field: 'space', type: "'screen'", label: { zh: '屏幕空间', en: 'Screen space' } },
  ],
  '@retikz/plot#AnyAdjustmentDefinition': [
    { value: 'role', field: 'space', type: "'role'", label: { zh: '角色空间', en: 'Role space' } },
    { value: 'screen', field: 'space', type: "'screen'", label: { zh: '屏幕空间', en: 'Screen space' } },
  ],
  '@retikz/core#IRPatternPaint': [
    {
      value: 'lines',
      field: 'shape',
      type: 'typeof BuiltinPatternShape.Lines',
      label: { zh: '内置平行线', en: 'Built-in lines' },
    },
    {
      value: 'dots',
      field: 'shape',
      type: 'typeof BuiltinPatternShape.Dots',
      label: { zh: '内置圆点', en: 'Built-in dots' },
    },
    {
      value: 'grid',
      field: 'shape',
      type: 'typeof BuiltinPatternShape.Grid',
      label: { zh: '内置网格', en: 'Built-in grid' },
    },
    { value: 'custom', field: 'shape', type: 'string', label: { zh: '自定义图案', en: 'Custom pattern' } },
  ],
  '@retikz/core#IRAnimationTrack': [
    {
      value: 'opacity',
      field: 'property',
      type: '"opacity" | "fillOpacity" | "strokeOpacity" | "pathDraw"',
      label: { zh: '透明度与进度', en: 'Opacity and progress' },
    },
    { value: 'stroke-width', field: 'property', type: '"strokeWidth"', label: { zh: '描边宽度', en: 'Stroke width' } },
    { value: 'dash-offset', field: 'property', type: '"dashOffset"', label: { zh: '虚线偏移', en: 'Dash offset' } },
    { value: 'color', field: 'property', type: '"fill" | "stroke"', label: { zh: '颜色', en: 'Color' } },
    {
      value: 'transform',
      field: 'property',
      type: '"translateX" | "translateY" | "rotate" | "scale" | "scaleX" | "scaleY"',
      label: { zh: '变换', en: 'Transform' },
    },
    { value: 'camera', field: 'property', type: '"viewBox"', label: { zh: '镜头', en: 'Camera' } },
  ],
  '@retikz/plot-react#LinkMarkProps': [
    { value: 'encodings', field: 'encodings', required: true, label: { zh: '显式编码', en: 'Explicit encodings' } },
    { value: 'way', field: 'way', required: true, label: { zh: '路径简写', en: 'Way shorthand' } },
    { value: 'children', field: 'children', required: true, label: { zh: '步骤子组件', en: 'Step children' } },
  ],
  '@retikz/plot#ChannelScaleDescriptor': [
    { value: 'color', field: 'colorScale', required: true, label: { zh: '颜色比例尺', en: 'Color scale' } },
    {
      value: 'channel',
      field: 'scaleType',
      required: true,
      label: { zh: '通用视觉通道', en: 'General visual channel' },
    },
  ],
  '@retikz/plot#PatchMarkLowerDefinition': [
    {
      value: 'node',
      field: 'marks',
      type: 'NonEmptyReadonlyArray<NodePlotMark>',
      label: { zh: '节点宿主', en: 'Node host' },
    },
    {
      value: 'path',
      field: 'marks',
      type: 'NonEmptyReadonlyArray<PathPlotMark>',
      label: { zh: '路径宿主', en: 'Path host' },
    },
    {
      value: 'all',
      field: 'marks',
      type: 'NonEmptyReadonlyArray<PlotMark>',
      label: { zh: '节点与路径双宿主', en: 'Node and path hosts' },
    },
  ],
  '@retikz/plot#ReplaceMarkLowerDefinition': [
    { value: 'point', field: 'mark', type: 'typeof PlotMark.Point', label: { zh: '点图元', en: 'Point mark' } },
    {
      value: 'interval',
      field: 'mark',
      type: 'typeof PlotMark.Interval',
      label: { zh: '区间图元', en: 'Interval mark' },
    },
    { value: 'path', field: 'mark', type: 'typeof PlotMark.Path', label: { zh: '路径图元', en: 'Path mark' } },
    { value: 'link', field: 'mark', type: 'typeof PlotMark.Link', label: { zh: '链接图元', en: 'Link mark' } },
  ],
  '@retikz/plot#MarkLowerPathPatchContext': [
    { value: 'path', field: 'segmentIndex', required: true, label: { zh: '路径分段', en: 'Path segment' } },
    { value: 'link', field: 'itemIndex', required: true, label: { zh: '连线数据项', en: 'Link datum' } },
  ],
  '@retikz/plot#FieldChannel': [
    { value: 'binding', field: 'value', required: false, label: { zh: '编码绑定', en: 'Encoding binding' } },
    { value: 'style', field: 'kind', required: true, label: { zh: '样式取值', en: 'Style value' } },
  ],
  '@retikz/data#DataLineageEvent': [
    { value: 'source', field: 'kind', type: "'source'", label: { zh: '输入来源', en: 'Source' } },
    { value: 'transformStep', field: 'kind', type: "'transformStep'", label: { zh: '变换阶段', en: 'Transform step' } },
    { value: 'fieldFlow', field: 'kind', type: "'fieldFlow'", label: { zh: '字段流', en: 'Field flow' } },
    {
      value: 'reducerOperation',
      field: 'kind',
      type: "'reducerOperation'",
      label: { zh: '规约操作', en: 'Reducer operation' },
    },
    {
      value: 'selectorOperation',
      field: 'kind',
      type: "'selectorOperation'",
      label: { zh: '选择操作', en: 'Selector operation' },
    },
    { value: 'rowSample', field: 'kind', type: "'rowSample'", label: { zh: '行样本', en: 'Row sample' } },
  ],
  '@retikz/data#DataInputBinding': [
    { value: 'rows', field: 'kind', type: "'rows'", label: { zh: '行数据', en: 'Rows' } },
    { value: 'result', field: 'kind', type: "'result'", label: { zh: '已计算结果', en: 'Computed result' } },
    { value: 'source', field: 'kind', type: "'source'", label: { zh: '原生数据源', en: 'Native source' } },
  ],
  '@retikz/data#DataTransformOperator': [
    { value: 'reducer', field: 'type', type: "'reducer'", label: { zh: '归约算子', en: 'Reducer' } },
    { value: 'selector', field: 'type', type: "'selector'", label: { zh: '行选择算子', en: 'Selector' } },
    { value: 'regression', field: 'type', type: "'regression'", label: { zh: '拟合算子', en: 'Regression' } },
  ],
  '@retikz/data#DataTransformInputDescriptor': [
    { value: 'source', field: 'kind', type: "'source'", label: { zh: '原生源预检', en: 'Source descriptor' } },
    { value: 'result', field: 'kind', type: "'result'", label: { zh: '结果模型预检', en: 'Result descriptor' } },
  ],
  '@retikz/data#InputDataTransformStage': [
    { value: 'source', field: 'kind', type: "'source'", label: { zh: '原生数据源', en: 'Native source' } },
    { value: 'result', field: 'kind', type: "'result'", label: { zh: '前一阶段结果', en: 'Previous result' } },
  ],
  '@retikz/data#DataTransformStageSupport': [
    { value: 'supported', field: 'kind', type: "'supported'", label: { zh: '支持', en: 'Supported' } },
    { value: 'unsupported', field: 'kind', type: "'unsupported'", label: { zh: '不支持', en: 'Unsupported' } },
  ],
  '@retikz/data#DataTransformPreparation': [
    { value: 'ready', field: 'kind', type: "'ready'", label: { zh: '准备完成', en: 'Ready' } },
    { value: 'unsupported', field: 'kind', type: "'unsupported'", label: { zh: '不支持', en: 'Unsupported' } },
  ],
  '@retikz/data#DataTransformOutputModelDescriptor': [
    { value: 'preserve', field: 'kind', type: "'preserve'", label: { zh: '保留并派生字段', en: 'Preserve fields' } },
    { value: 'replace', field: 'kind', type: "'replace'", label: { zh: '替换字段集合', en: 'Replace fields' } },
  ],
  '@retikz/data#IRDataDensityBandwidth': [
    { value: 'silverman', field: 'kind', type: '"silverman"', label: { zh: '自动带宽', en: 'Silverman bandwidth' } },
    { value: 'value', field: 'kind', type: '"value"', label: { zh: '显式带宽', en: 'Explicit bandwidth' } },
  ],
  '@retikz/data#IRDataFieldDefinition': [
    {
      value: 'categorical',
      field: 'type',
      type: '"categorical"',
      required: false,
      label: { zh: '离散类别或推断类型', en: 'Categorical or inferred' },
    },
    {
      value: 'measured',
      field: 'type',
      type: '"continuous" | "temporal"',
      label: { zh: '连续数值或时间', en: 'Continuous or temporal' },
    },
  ],
  '@retikz/standard/collection#IRArray': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard-react/shape#CircleProps': [
    { value: 'radius-0', field: 'radius', required: true, label: { zh: '半径', en: 'Radius' } },
    { value: 'diameter-1', field: 'diameter', required: true, label: { zh: '直径', en: 'Diameter' } },
    { value: 'from-2', field: 'from', required: true, label: { zh: '直径端点', en: 'Diameter endpoints' } },
    { value: 'corner1-3', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box-4', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard-vanilla/shape#CircleOptions': [
    { value: 'radius-0', field: 'radius', required: true, label: { zh: '半径', en: 'Radius' } },
    { value: 'diameter-1', field: 'diameter', required: true, label: { zh: '直径', en: 'Diameter' } },
    { value: 'from-2', field: 'from', required: true, label: { zh: '直径端点', en: 'Diameter endpoints' } },
    { value: 'corner1-3', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box-4', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard/shape#IRCircle': [
    { value: 'radius', field: 'radius', required: true, label: { zh: '半径', en: 'Radius' } },
    { value: 'diameter', field: 'diameter', required: true, label: { zh: '直径', en: 'Diameter' } },
    { value: 'from', field: 'from', required: true, label: { zh: '直径端点', en: 'Diameter endpoints' } },
    { value: 'corner1', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard-react/shape#EllipseProps': [
    { value: 'radius-0', field: 'radius', required: true, label: { zh: '轴半径', en: 'Axis radii' } },
    { value: 'diameterX-1', field: 'diameterX', required: true, label: { zh: '轴直径', en: 'Axis diameters' } },
    { value: 'corner1-2', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box-3', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard-vanilla/shape#EllipseOptions': [
    { value: 'radius-0', field: 'radius', required: true, label: { zh: '轴半径', en: 'Axis radii' } },
    { value: 'diameterX-1', field: 'diameterX', required: true, label: { zh: '轴直径', en: 'Axis diameters' } },
    { value: 'corner1-2', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box-3', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard/shape#IREllipse': [
    { value: 'radius', field: 'radius', required: true, label: { zh: '轴半径', en: 'Axis radii' } },
    { value: 'diameterX', field: 'diameterX', required: true, label: { zh: '轴直径', en: 'Axis diameters' } },
    { value: 'corner1', field: 'corner1', required: true, label: { zh: '包围框角点', en: 'Bounding corners' } },
    { value: 'box', field: 'box', required: true, label: { zh: '包围框', en: 'Bounding box' } },
  ],
  '@retikz/standard-react/shape#RectangleProps': [
    { value: 'corner2-0', field: 'corner2', required: true, label: { zh: '对角点', en: 'Opposite corners' } },
    {
      value: 'center-1',
      field: 'center',
      required: true,
      and: [{ field: 'width', required: true }],
      label: { zh: '中心与宽高', en: 'Center and dimensions' },
    },
    { value: 'side-2', field: 'side', required: true, label: { zh: '正方形', en: 'Square' } },
    {
      value: 'width-3',
      field: 'width',
      required: true,
      and: [{ field: 'corner1', required: true }],
      label: { zh: '角点与宽高', en: 'Corner and dimensions' },
    },
  ],
  '@retikz/standard-vanilla/shape#RectangleOptions': [
    { value: 'corner2-0', field: 'corner2', required: true, label: { zh: '对角点', en: 'Opposite corners' } },
    {
      value: 'center-1',
      field: 'center',
      required: true,
      and: [{ field: 'width', required: true }],
      label: { zh: '中心与宽高', en: 'Center and dimensions' },
    },
    { value: 'side-2', field: 'side', required: true, label: { zh: '正方形', en: 'Square' } },
    {
      value: 'width-3',
      field: 'width',
      required: true,
      and: [{ field: 'corner1', required: true }],
      label: { zh: '角点与宽高', en: 'Corner and dimensions' },
    },
  ],
  '@retikz/standard/shape#IRRectangle': [
    { value: 'corner2', field: 'corner2', required: true, label: { zh: '对角点', en: 'Opposite corners' } },
    {
      value: 'center',
      field: 'center',
      required: true,
      and: [{ field: 'width', required: true }],
      label: { zh: '中心与宽高', en: 'Center and dimensions' },
    },
    { value: 'side', field: 'side', required: true, label: { zh: '正方形', en: 'Square' } },
    {
      value: 'width',
      field: 'width',
      required: true,
      and: [{ field: 'corner1', required: true }],
      label: { zh: '角点与宽高', en: 'Corner and dimensions' },
    },
  ],
  '@retikz/standard-react/shape#PolygonProps': [
    { value: 'radius-0', field: 'radius', required: true, label: { zh: '外接半径', en: 'Circumradius' } },
    { value: 'sideLength-1', field: 'sideLength', required: true, label: { zh: '边长', en: 'Side length' } },
  ],
  '@retikz/standard-react/shape#StarProps': [
    { value: 'innerRadius-0', field: 'innerRadius', required: true, label: { zh: '内半径', en: 'Inner radius' } },
    {
      value: 'innerRatio-1',
      field: 'innerRatio',
      type: 'number',
      label: { zh: '内半径比例', en: 'Inner radius ratio' },
    },
  ],
  '@retikz/standard-react/shape#ArcProps': [
    {
      value: 'start-end',
      field: 'startAngle',
      required: true,
      and: [{ field: 'endAngle', required: true }],
      label: { zh: '起止角', en: 'Start and end angles' },
    },
    {
      value: 'start-sweep',
      field: 'startAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '起始角与扫角', en: 'Start and sweep angles' },
    },
    {
      value: 'end-sweep',
      field: 'endAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '终止角与扫角', en: 'End and sweep angles' },
    },
  ],
  '@retikz/standard-vanilla/shape#ArcOptions': [
    {
      value: 'start-end',
      field: 'startAngle',
      required: true,
      and: [{ field: 'endAngle', required: true }],
      label: { zh: '起止角', en: 'Start and end angles' },
    },
    {
      value: 'start-sweep',
      field: 'startAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '起始角与扫角', en: 'Start and sweep angles' },
    },
    {
      value: 'end-sweep',
      field: 'endAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '终止角与扫角', en: 'End and sweep angles' },
    },
  ],
  '@retikz/standard/shape#IRArc': [
    {
      value: 'start-end',
      field: 'startAngle',
      required: true,
      and: [{ field: 'endAngle', required: true }],
      label: { zh: '起止角', en: 'Start and end angles' },
    },
    {
      value: 'start-sweep',
      field: 'startAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '起始角与扫角', en: 'Start and sweep angles' },
    },
    {
      value: 'end-sweep',
      field: 'endAngle',
      required: true,
      and: [{ field: 'sweepAngle', required: true }],
      label: { zh: '终止角与扫角', en: 'End and sweep angles' },
    },
  ],
  '@retikz/standard-react/shape#SectorProps': [
    { value: 'innerRadius-0', field: 'innerRadius', type: '0', label: { zh: '圆形扇区', en: 'Circular sector' } },
    {
      value: 'innerRadius-1',
      field: 'innerRadius',
      type: '{ x: 0; y: 0; }',
      label: { zh: '椭圆扇区', en: 'Elliptical sector' },
    },
    { value: 'innerRadius-2', field: 'innerRadius', type: 'number', label: { zh: '圆环扇区', en: 'Annular sector' } },
    {
      value: 'innerRadius-3',
      field: 'innerRadius',
      type: '{ x: number; y: number; }',
      label: { zh: '椭圆环扇区', en: 'Elliptical annular sector' },
    },
  ],
  '@retikz/standard-vanilla/shape#SectorOptions': [
    { value: 'innerRadius-0', field: 'innerRadius', type: '0', label: { zh: '圆形扇区', en: 'Circular sector' } },
    {
      value: 'innerRadius-1',
      field: 'innerRadius',
      type: '{ x: 0; y: 0; }',
      label: { zh: '椭圆扇区', en: 'Elliptical sector' },
    },
    { value: 'innerRadius-2', field: 'innerRadius', type: 'number', label: { zh: '圆环扇区', en: 'Annular sector' } },
    {
      value: 'innerRadius-3',
      field: 'innerRadius',
      type: '{ x: number; y: number; }',
      label: { zh: '椭圆环扇区', en: 'Elliptical annular sector' },
    },
  ],
  '@retikz/standard/shape#IRSector': [
    { value: 'circular', field: 'innerRadius', type: '0', label: { zh: '圆形扇区', en: 'Circular sector' } },
    {
      value: 'elliptical',
      field: 'innerRadius',
      type: '{ x: 0; y: 0; }',
      label: { zh: '椭圆扇区', en: 'Elliptical sector' },
    },
    { value: 'annular', field: 'innerRadius', type: 'number', label: { zh: '圆环扇区', en: 'Annular sector' } },
    {
      value: 'elliptical-annular',
      field: 'innerRadius',
      type: '{ x: number; y: number; }',
      label: { zh: '椭圆环扇区', en: 'Elliptical annular sector' },
    },
  ],
  '@retikz/standard-react/collection#ArrayProps': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/collection#MatrixProps': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/collection#MapProps': [
    { value: 'entries', field: 'entries', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/presentation#LegendProps': [
    {
      value: 'items',
      field: 'kind',
      type: 'typeof LegendContentKind.Items',
      label: { zh: '离散条目', en: 'Discrete items' },
    },
    {
      value: 'ramp',
      field: 'kind',
      type: 'typeof LegendContentKind.Ramp',
      label: { zh: '连续样本', en: 'Continuous sample' },
    },
  ],
  '@retikz/link#FlowBezierRoute': [
    { value: 'curve', field: 'kind', type: "'curve'", label: { zh: '二次贝塞尔', en: 'Quadratic Bezier' } },
    { value: 'cubic', field: 'kind', type: "'cubic'", label: { zh: '三次贝塞尔', en: 'Cubic Bezier' } },
  ],
  '@retikz/link#FlowBezierRouting': [
    { value: 'curve', field: 'kind', type: "'curve'", label: { zh: '二次贝塞尔', en: 'Quadratic Bezier' } },
    {
      value: 'cubic-auto',
      field: 'control1',
      type: 'never',
      label: { zh: '自动三次贝塞尔', en: 'Automatic cubic Bezier' },
    },
    {
      value: 'cubic-explicit',
      field: 'control1',
      type: 'IRTarget',
      label: { zh: '显式三次贝塞尔', en: 'Explicit cubic Bezier' },
    },
  ],
  '@retikz/link#FlowRoutingCapability': [
    {
      value: 'regular',
      field: 'kind',
      type: "Exclude<FlowRoutingKind, 'curve' | 'cubic'>",
      label: { zh: '常规路由', en: 'Regular routing' },
    },
    {
      value: 'bezier',
      field: 'modes',
      type: "ReadonlyArray<'auto' | 'explicit'>",
      label: { zh: '贝塞尔能力', en: 'Bezier capabilities' },
    },
  ],
  '@retikz/link#FlowBendRoute': [
    { value: 'symmetric', field: 'bendAngle', type: 'number', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    { value: 'tangent', field: 'outAngle', type: 'number', label: { zh: '切线弯曲', en: 'Tangent bend' } },
  ],
  '@retikz/link#CanonicalFlowRouting': [
    { value: 'smooth', field: 'kind', type: "'smooth'", label: { zh: '过点曲线', en: 'Through-point curve' } },
    { value: 'curve', field: 'kind', type: "'curve'", label: { zh: '二次贝塞尔', en: 'Quadratic Bezier' } },
    {
      value: 'cubic-auto',
      field: 'control1',
      type: 'never',
      label: { zh: '自动三次贝塞尔', en: 'Automatic cubic Bezier' },
    },
    {
      value: 'cubic-explicit',
      field: 'control1',
      type: 'IRTarget',
      label: { zh: '显式三次贝塞尔', en: 'Explicit cubic Bezier' },
    },

    { value: 'straight', field: 'kind', type: "'straight'", label: { zh: '直线', en: 'Straight' } },
    { value: 'axis', field: 'kind', type: "'-|' | '|-'", label: { zh: '单折角', en: 'Single elbow' } },
    { value: 'orthogonal', field: 'kind', type: "'orthogonal'", label: { zh: '正交折线', en: 'Orthogonal' } },
    { value: 'symmetric', field: 'bendAngle', type: 'number', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    { value: 'tangent', field: 'outAngle', type: 'number', label: { zh: '切线弯曲', en: 'Tangent bend' } },
  ],
  '@retikz/link#FlowLayoutRoute': [
    { value: 'smooth', field: 'kind', type: "'smooth'", label: { zh: '过点曲线', en: 'Through-point curve' } },
    { value: 'curve', field: 'kind', type: "'curve'", label: { zh: '二次贝塞尔', en: 'Quadratic Bezier' } },
    { value: 'cubic', field: 'kind', type: "'cubic'", label: { zh: '三次贝塞尔', en: 'Cubic Bezier' } },

    { value: 'straight', field: 'kind', type: "'straight'", label: { zh: '直线', en: 'Straight' } },
    { value: 'axis', field: 'kind', type: "'-|' | '|-'", label: { zh: '单折角', en: 'Single elbow' } },
    { value: 'orthogonal', field: 'kind', type: "'orthogonal'", label: { zh: '正交折线', en: 'Orthogonal' } },
    { value: 'symmetric', field: 'bendAngle', type: 'number', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    { value: 'tangent', field: 'outAngle', type: 'number', label: { zh: '切线弯曲', en: 'Tangent bend' } },
  ],

  '@retikz/link-react#FlowLayoutProps': [
    {
      value: 'horizontal',
      field: 'containerWidth',
      type: 'never',
      label: { zh: '横向排列', en: 'Horizontal placement' },
    },
    { value: 'vertical', field: 'containerHeight', type: 'never', label: { zh: '纵向排列', en: 'Vertical placement' } },
    { value: 'grid', field: 'kind', type: '"grid"', label: { zh: '网格排列', en: 'Grid placement' } },
  ],
  '@retikz/layout-react#FlexLayoutItemProps': [
    { value: 'jsx', field: 'ir', type: 'never', label: { zh: 'JSX 子元素', en: 'JSX child' } },
    { value: 'ir', field: 'children', type: 'never', label: { zh: 'IR 子图形', en: 'IR child' } },
  ],
  '@retikz/layout-react#GridLayoutItemProps': [
    { value: 'jsx', field: 'ir', type: 'never', label: { zh: 'JSX 子元素', en: 'JSX child' } },
    { value: 'ir', field: 'children', type: 'never', label: { zh: 'IR 子图形', en: 'IR child' } },
  ],
  '@retikz/layout-react#OverlayLayoutItemProps': [
    {
      value: 'aligned-jsx',
      field: 'placement',
      required: false,
      and: [{ field: 'ir', type: 'never' }],
      label: { zh: '对齐 · JSX 子元素', en: 'Aligned · JSX child' },
    },
    {
      value: 'aligned-ir',
      field: 'placement',
      required: false,
      and: [{ field: 'children', type: 'never' }],
      label: { zh: '对齐 · IR 子图形', en: 'Aligned · IR child' },
    },
    {
      value: 'positioned-jsx',
      field: 'placement',
      required: true,
      and: [{ field: 'ir', type: 'never' }],
      label: { zh: '局部定位 · JSX 子元素', en: 'Positioned · JSX child' },
    },
    {
      value: 'positioned-ir',
      field: 'placement',
      required: true,
      and: [{ field: 'children', type: 'never' }],
      label: { zh: '局部定位 · IR 子图形', en: 'Positioned · IR child' },
    },
  ],
  '@retikz/layout-vanilla#InputOverlayLayoutItem': [
    { value: 'aligned', field: 'placement', required: false, label: { zh: '对齐', en: 'Aligned' } },
    { value: 'positioned', field: 'placement', required: true, label: { zh: '局部定位', en: 'Positioned' } },
  ],
  '@retikz/layout#IROverlayLayoutItem': [
    { value: 'aligned', field: 'placement', required: false, label: { zh: '对齐', en: 'Aligned' } },
    { value: 'positioned', field: 'placement', required: true, label: { zh: '局部定位', en: 'Positioned' } },
  ],
  '@retikz/layout-react#TrackLayoutSlotProps': [
    {
      value: 'empty',
      field: 'children',
      type: 'never',
      and: [{ field: 'ir', type: 'never' }],
      label: { zh: '显式空槽', en: 'Empty slot' },
    },
    {
      value: 'jsx',
      field: 'children',
      required: true,
      and: [{ field: 'ir', type: 'never' }],
      label: { zh: 'JSX 子元素', en: 'JSX child' },
    },
    {
      value: 'ir',
      field: 'ir',
      required: true,
      and: [{ field: 'children', type: 'never' }],
      label: { zh: 'IR 子图形', en: 'IR child' },
    },
  ],
  '@retikz/layout#IRLayoutAxisSize': [
    { value: 'content', field: 'kind', type: '"content"', label: { zh: '内容尺寸', en: 'Content' } },
    { value: 'fixed', field: 'kind', type: '"fixed"', label: { zh: '固定尺寸', en: 'Fixed' } },
    { value: 'fill', field: 'kind', type: '"fill"', label: { zh: '填充空间', en: 'Fill' } },
  ],
  '@retikz/layout#IRLayoutTrackBreadth': [
    { value: 'fixed', field: 'kind', type: '"fixed"', label: { zh: '固定尺寸', en: 'Fixed' } },
    { value: 'content', field: 'kind', type: '"content"', label: { zh: '内容尺寸', en: 'Content' } },
    { value: 'fraction', field: 'kind', type: '"fraction"', label: { zh: '份额', en: 'Fraction' } },
  ],
  '@retikz/layout#IRLayoutTrackSize': [
    { value: 'fixed', field: 'kind', type: '"fixed"', label: { zh: '固定尺寸', en: 'Fixed' } },
    { value: 'content', field: 'kind', type: '"content"', label: { zh: '内容尺寸', en: 'Content' } },
    { value: 'fraction', field: 'kind', type: '"fraction"', label: { zh: '份额', en: 'Fraction' } },
    { value: 'minmax', field: 'kind', type: '"minmax"', label: { zh: '上下界', en: 'Minmax' } },
  ],
  '@retikz/layout#IROverlayPlacement': [
    { value: 'aligned', field: 'kind', type: '"aligned"', label: { zh: '对齐', en: 'Aligned' } },
    { value: 'positioned', field: 'kind', type: '"positioned"', label: { zh: '局部定位', en: 'Positioned' } },
  ],
  '@retikz/standard-vanilla/shape#StarOptions': [
    { value: 'radius', field: 'innerRadius', type: 'number', label: { zh: '内半径', en: 'Inner radius' } },
    { value: 'ratio', field: 'innerRatio', type: 'number', label: { zh: '内半径比例', en: 'Inner radius ratio' } },
  ],
  '@retikz/standard/shape#IRStar': [
    { value: 'radius', field: 'innerRadius', type: 'number', label: { zh: '内半径', en: 'Inner radius' } },
    { value: 'ratio', field: 'innerRatio', type: 'number', label: { zh: '内半径比例', en: 'Inner radius ratio' } },
  ],
  '@retikz/standard-vanilla/shape#PolygonOptions': [
    { value: 'radius', field: 'radius', type: 'number', label: { zh: '外接半径', en: 'Circumradius' } },
    { value: 'side-length', field: 'sideLength', type: 'number', label: { zh: '边长', en: 'Side length' } },
  ],
  '@retikz/standard/shape#IRPolygon': [
    { value: 'radius', field: 'radius', type: 'number', label: { zh: '外接半径', en: 'Circumradius' } },
    { value: 'side-length', field: 'sideLength', type: 'number', label: { zh: '边长', en: 'Side length' } },
  ],
  '@retikz/standard-react/collection#ChainProps': [
    {
      value: 'items',
      field: 'items',
      required: true,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      required: true,
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      required: true,
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/collection#ChainCellProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard-react/collection#MatrixCellProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard/collection#IRMatrixAxisIndex': [
    { value: 'automatic', field: 'start', type: 'number', label: { zh: '自动编号', en: 'Automatic numbering' } },
    { value: 'labels', field: 'start', type: 'never', label: { zh: '显式标号', en: 'Explicit labels' } },
  ],
  '@retikz/standard/collection#IRChain': [
    {
      value: 'items',
      field: 'items',
      required: true,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      required: true,
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      required: true,
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard-vanilla/collection#ChainOptions': [
    {
      value: 'items',
      field: 'items',
      required: true,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      required: true,
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      required: true,
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard/collection#IRMatrix': [
    {
      value: 'items',
      field: 'items',
      type: `Array<Array<string | IRCell>>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      type: `NonNullable<input<typeof MatrixSchema>['data']>`,
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: `NonNullable<input<typeof MatrixSchema>['skeleton']>`,
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard-vanilla/collection#MatrixOptions': [
    {
      value: 'items',
      field: 'items',
      type: `Array<Array<string | InputCell>>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      type: `NonNullable<IRMatrix['data']>`,
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: `NonNullable<IRMatrix['skeleton']>`,
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard/collection#IRArrayIndex': [
    { value: 'automatic', field: 'start', type: 'number', label: { zh: '自动编号', en: 'Automatic numbering' } },
    { value: 'labels', field: 'start', type: 'never', label: { zh: '显式标号', en: 'Explicit labels' } },
  ],
  '@retikz/standard/collection#IRMap': [
    {
      value: 'entries',
      field: 'entries',
      type: `Array<{
    key: string | IRCell;
    value: string | IRCell;
}>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    {
      value: 'data',
      field: 'data',
      type: "NonNullable<input<typeof MapSchema>['data']>",
      label: { zh: 'JSON 数据', en: 'JSON data' },
    },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: "NonNullable<input<typeof MapSchema>['skeleton']>",
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard-vanilla/collection#MapOptions': [
    {
      value: 'entries',
      field: 'entries',
      type: `Array<{
    key: string | InputCell;
    value: string | InputCell;
}>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    { value: 'data', field: 'data', type: "NonNullable<IRMap['data']>", label: { zh: 'JSON 数据', en: 'JSON data' } },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: "NonNullable<IRMap['skeleton']>",
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard-react/collection#MapKeyProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard-react/collection#MapValueProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard-vanilla/collection#ArrayOptions': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputArrayConfig': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputChainConfig': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式链项', en: 'Explicit items' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputMapConfig': [
    { value: 'entries', field: 'entries', required: true, label: { zh: '显式键值对', en: 'Explicit entries' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputMatrixConfig': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式二维单元格', en: 'Explicit 2D cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputQueueConfig': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard/collection#InputStackConfig': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard-react/collection#ArrayItemProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/tex#MathJaxLowerTexState': [
    { value: 'loading', field: 'status', type: "'loading'", label: { zh: '初始化中', en: 'Loading' } },
    { value: 'ready', field: 'status', type: "'ready'", label: { zh: '就绪', en: 'Ready' } },
    { value: 'error', field: 'status', type: "'error'", label: { zh: '初始化失败', en: 'Initialization failure' } },
  ],
  '@retikz/tex#TexLoweringDiagnostic': [
    { value: 'engine-error', field: 'kind', type: "'engine-error'", label: { zh: '引擎失败', en: 'Engine failure' } },
    {
      value: 'mathjax-error',
      field: 'kind',
      type: "'mathjax-error'",
      label: { zh: '公式解析失败', en: 'Formula parsing failure' },
    },
    {
      value: 'unsupported-svg',
      field: 'kind',
      type: "'unsupported-svg'",
      label: { zh: '不支持的 SVG', en: 'Unsupported SVG' },
    },
    { value: 'malformed-svg', field: 'kind', type: "'malformed-svg'", label: { zh: '无效 SVG', en: 'Malformed SVG' } },
  ],
  '@retikz/react#LayoutProps': [
    { value: 'ir', field: 'ir', required: true, label: { zh: '完整 IR', en: 'Complete IR' } },
    { value: 'children', field: 'children', required: true, label: { zh: 'JSX 子元素', en: 'JSX children' } },
  ],
  '@retikz/react#NodeProps': nodeContentBranches,
  '@retikz/react#PathProps': [
    {
      value: 'definition-geometry',
      field: 'kind',
      required: true,
      label: { zh: '定义提供几何', en: 'Definition geometry' },
    },
    { value: 'children', field: 'children', required: true, label: { zh: 'JSX 子步骤', en: 'JSX steps' } },
  ],
  '@retikz/vanilla#InputPath': [
    { value: 'children', field: 'children', required: true, label: { zh: '显式步骤', en: 'Explicit steps' } },
    { value: 'way', field: 'way', required: true, label: { zh: '路径简写', en: 'Way shorthand' } },
    { value: 'kind', field: 'kind', required: true, label: { zh: '自定义路径类型', en: 'Custom path kind' } },
  ],
  '@retikz/vanilla#InputScene': [
    { value: 'children', field: 'layers', type: 'never', label: { zh: '子节点', en: 'Children' } },
    { value: 'layers', field: 'layers', type: 'ReadonlyArray<InputLayer>', label: { zh: '分层', en: 'Layers' } },
  ],
  '@retikz/math#CurveSegment': [
    { value: 'line', field: 'kind', type: "'line'", label: { zh: '直线', en: 'Line' } },
    {
      value: 'quadratic',
      field: 'kind',
      type: "'quadraticBezier'",
      label: { zh: '二次贝塞尔', en: 'Quadratic Bézier' },
    },
    { value: 'cubic', field: 'kind', type: "'cubicBezier'", label: { zh: '三次贝塞尔', en: 'Cubic Bézier' } },
    { value: 'arc', field: 'kind', type: "'arc'", label: { zh: '圆弧', en: 'Circular arc' } },
    { value: 'ellipse-arc', field: 'kind', type: "'ellipseArc'", label: { zh: '椭圆弧', en: 'Elliptical arc' } },
  ],
  '@retikz/math#ContourCommand': [
    { value: 'move', field: 'kind', type: "'move'", label: { zh: '移动', en: 'Move' } },
    { value: 'line', field: 'kind', type: "'line'", label: { zh: '直线', en: 'Line' } },
    { value: 'arc', field: 'kind', type: "'arc'", label: { zh: '圆弧', en: 'Arc' } },
    { value: 'close', field: 'kind', type: "'close'", label: { zh: '闭合', en: 'Close' } },
  ],
  '@retikz/math#ContourSegment': [
    { value: 'line', field: 'kind', type: "'line'", label: { zh: '直线段', en: 'Line segment' } },
    { value: 'arc', field: 'kind', type: "'arc'", label: { zh: '圆弧段', en: 'Arc segment' } },
  ],
  '@retikz/react#FoldStepProps': [
    { value: 'two-segments', field: 'via', type: "'-|' | '|-'", label: { zh: '两段折线', en: 'Two segments' } },
    { value: 'three-segments', field: 'via', type: "'-|-' | '|-|'", label: { zh: '三段折线', en: 'Three segments' } },
  ],
  '@retikz/standard-react/collection#QueueProps': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/collection#QueueItemProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard/collection#IRQueue': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard-vanilla/collection#QueueOptions': [
    {
      value: 'items',
      field: 'items',
      type: `Array<string | InputCell<IRCell>>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    { value: 'data', field: 'data', type: "NonNullable<IRQueue['data']>", label: { zh: 'JSON 数据', en: 'JSON data' } },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: "NonNullable<IRQueue['skeleton']>",
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/standard-react/collection#StackProps': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
    { value: 'children', field: 'children', type: 'ReactNode', label: { zh: 'JSX 子项', en: 'JSX children' } },
  ],
  '@retikz/standard-react/collection#StackItemProps': [
    { value: 'text', field: 'text', type: 'string', label: { zh: '文本或空格', en: 'Text or empty cell' } },
    { value: 'drawable', field: 'text', type: 'never', label: { zh: '图形内容', en: 'Drawable content' } },
  ],
  '@retikz/standard/collection#IRStack': [
    { value: 'items', field: 'items', required: true, label: { zh: '显式单元格', en: 'Explicit cells' } },
    { value: 'data', field: 'data', required: true, label: { zh: 'JSON 数据', en: 'JSON data' } },
    { value: 'skeleton', field: 'skeleton', required: true, label: { zh: '示意骨架', en: 'Skeleton' } },
  ],
  '@retikz/standard-vanilla/collection#StackOptions': [
    {
      value: 'items',
      field: 'items',
      type: `Array<string | InputCell<IRCell>>`,
      label: { zh: '显式单元格', en: 'Explicit cells' },
    },
    { value: 'data', field: 'data', type: "NonNullable<IRStack['data']>", label: { zh: 'JSON 数据', en: 'JSON data' } },
    {
      value: 'skeleton',
      field: 'skeleton',
      type: "NonNullable<IRStack['skeleton']>",
      label: { zh: '示意骨架', en: 'Skeleton' },
    },
  ],
  '@retikz/layout#LayoutArtifact': [
    { value: 'flex', field: 'kind', type: '"flex"', label: { zh: 'FlexLayout 产物', en: 'FlexLayout artifact' } },
    { value: 'grid', field: 'kind', type: '"grid"', label: { zh: 'GridLayout 产物', en: 'GridLayout artifact' } },
    {
      value: 'overlay',
      field: 'kind',
      type: '"overlay"',
      label: { zh: 'OverlayLayout 产物', en: 'OverlayLayout artifact' },
    },
    { value: 'track', field: 'kind', type: '"track"', label: { zh: 'TrackLayout 产物', en: 'TrackLayout artifact' } },
  ],
  '@retikz/layout#IRTrackLayoutTrack': [
    { value: 'fixed', field: 'kind', type: '"fixed"', label: { zh: '固定尺寸', en: 'Fixed' } },
    { value: 'content', field: 'kind', type: '"content"', label: { zh: '内容尺寸', en: 'Content' } },
    { value: 'fraction', field: 'kind', type: '"fraction"', label: { zh: '份额', en: 'Fraction' } },
    { value: 'minmax', field: 'kind', type: '"minmax"', label: { zh: '上下界', en: 'Minmax' } },
    { value: 'object', field: 'justify', required: false, label: { zh: '轨道配置对象', en: 'Track object' } },
  ],
  '@retikz/react#BendStepProps': [
    { value: 'symmetric', field: 'bendDirection', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    {
      value: 'tangent-out',
      field: 'outAngle',
      required: true,
      label: { zh: '出射切线弯曲', en: 'Outgoing tangent bend' },
    },
    {
      value: 'tangent-in',
      field: 'inAngle',
      required: true,
      label: { zh: '入射切线弯曲', en: 'Incoming tangent bend' },
    },
  ],
  '@retikz/vanilla#InputBendStep': [
    { value: 'symmetric', field: 'bendDirection', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    {
      value: 'tangent-out',
      field: 'outAngle',
      required: true,
      label: { zh: '出射切线弯曲', en: 'Outgoing tangent bend' },
    },
    {
      value: 'tangent-in',
      field: 'inAngle',
      required: true,
      label: { zh: '入射切线弯曲', en: 'Incoming tangent bend' },
    },
  ],
  '@retikz/core#IRBendStep': [
    { value: 'symmetric', field: 'bendDirection', label: { zh: '对称弯曲', en: 'Symmetric bend' } },
    {
      value: 'tangent-out',
      field: 'outAngle',
      required: true,
      label: { zh: '出射切线弯曲', en: 'Outgoing tangent bend' },
    },
    {
      value: 'tangent-in',
      field: 'inAngle',
      required: true,
      label: { zh: '入射切线弯曲', en: 'Incoming tangent bend' },
    },
  ],
  '@retikz/react#CirclePathStepProps': [
    { value: 'partial', field: 'startAngle', required: true, label: { zh: '局部圆弧', en: 'Partial arc' } },
    { value: 'full', field: 'closed', type: '"closed"', label: { zh: '整圆', en: 'Full circle' } },
  ],
  '@retikz/core#IRCirclePathStep': [
    { value: 'partial', field: 'startAngle', required: true, label: { zh: '局部圆弧', en: 'Partial arc' } },
    { value: 'full', field: 'closed', type: '"closed"', label: { zh: '整圆', en: 'Full circle' } },
  ],
  '@retikz/react#EllipsePathStepProps': [
    { value: 'partial', field: 'startAngle', required: true, label: { zh: '局部椭圆弧', en: 'Partial arc' } },
    { value: 'full', field: 'closed', type: '"closed"', label: { zh: '整椭圆', en: 'Full ellipse' } },
  ],
  '@retikz/core#IREllipsePathStep': [
    { value: 'partial', field: 'startAngle', required: true, label: { zh: '局部椭圆弧', en: 'Partial arc' } },
    { value: 'full', field: 'closed', type: '"closed"', label: { zh: '整椭圆', en: 'Full ellipse' } },
  ],
  '@retikz/core#PolygonShapeParams': [
    { value: 'regular', field: 'sides', type: 'number', label: { zh: '正多边形', en: 'Regular polygon' } },
    { value: 'diamond', field: 'aspectRatio', required: true, label: { zh: '扁菱形', en: 'Aspect-ratio diamond' } },
  ],
  '@retikz/math#InterpolatedCurveStep': [
    { value: 'line', field: 'kind', type: "'line'", label: { zh: '直线段', en: 'Line segment' } },
    { value: 'cubic', field: 'kind', type: "'cubic'", label: { zh: '三次贝塞尔段', en: 'Cubic Bezier segment' } },
  ],
};
