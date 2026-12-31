const translations: Partial<Record<string, string>> = {
  '绑定的定位维度：笛卡尔坐标下为 `x`（水平）或 `y`（垂直），极坐标下为 `x`（角向）或 `y`（径向），自定义坐标系使用对应 `CoordinateDefinition` 声明的角色名；不匹配合法维度集时在下沉阶段报错':
    'Position role. Use `x` and `y` for horizontal and vertical Cartesian axes or angular and radial polar axes. Custom roles must match the coordinate definition or lowering fails.',
  '位置比例尺快捷配置；对内置维度等价于为同维度声明对应的位置比例尺': 'Position scale shorthand for this dimension',
  '轴线样式；`false` 隐藏轴线但保留刻度、标签与网格':
    'Use `false` to hide the axis line while retaining ticks, labels and grid lines',
  '刻度来源与刻度线样式。主网格省略 `grid.ticks` 时复用可见轴刻度':
    'Tick source and style. Major grid lines use visible axis ticks when `grid.ticks` is omitted.',
  轴线交叉处的刻度与标签冲突处理策略: 'How to resolve tick and label conflicts at an axis crossing',
  '省略时继承主题的刻度标签设置。传 `false` 隐藏，传对象设置格式与文本样式':
    'Inherit label settings from the theme. Use `false` to hide labels or an object to format and style them.',
  '省略时继承主题和轴规则，中性主题在 `x`、`y` 轴显示网格。传 `false` 隐藏，传 `true` 启用，传对象配置样式与投放目标':
    'Inherit theme and axis rules. The neutral theme shows grids on `x` and `y`. Use `false` to hide, `true` to show or an object for styling and projection targets.',
  轴线的放置侧或交叉位置: 'Side or crossing position of the axis line',
  坐标轴标题的内容与外观: 'Axis title content and appearance',
  '语义图层覆盖，控制坐标轴外层作用域在 Plot 内的 `zIndex`': 'Layer override for the `zIndex` of the outer axis scope',
  '坐标轴外层作用域在 Plot 内的 `zIndex` 覆盖；网格仍保持独立的网格层':
    'Layer override for the `zIndex` of the outer axis scope; grid lines remain on their separate grid layer',
  '可选引导元素句柄，用于稳定标识生成的坐标轴': 'Optional stable identifier for the generated axis',
  '要展示的非位置通道，如 `color`、`size`、`opacity` 或 `shape`':
    'Non-position channel to show, such as `color`, `size`, `opacity` or `shape`',
  '消歧用的比例尺名称；同通道被多个比例尺驱动且省略此字段时在下沉阶段报错':
    'Scale name. Required when multiple scales drive the channel or lowering fails.',
  '图例标题，支持字符串、多行文本与富文本块': 'Legend title with plain, multiline or rich text',
  图例所在边位置: 'Side on which to place the legend',
  '条目排布方向；省略时左右边默认 `vertical`，上下边默认 `horizontal`':
    'Entry direction. Left and right default to `vertical`, top and bottom to `horizontal`.',
  '连续色带的刻度来源；尺寸图例仅读取 `count`，离散色块与形状图例忽略此字段':
    'Continuous ramp ticks. Size legends read only `count`. Discrete swatches and shapes ignore this field.',
  '省略时显示图例标签。传 `false` 隐藏，传对象设置连续色带的刻度标签格式':
    'Labels are visible when omitted. Use `false` to hide them or an object to format continuous ramp tick labels.',
  '图例本地视觉令牌，覆盖 Plot 主题中的图例默认值': 'Local style tokens overriding the Plot legend defaults',
  '语义图层覆盖，控制图例外层作用域在 Plot 内的 `zIndex`': 'Layer override for the `zIndex` of the outer legend scope',
  '图例外层作用域在 Plot 内的 `zIndex` 覆盖': 'Layer override for the `zIndex` of the outer legend scope',
  'PlotAxis 组件的 React 作者属性': 'React props for PlotAxis',
  'PlotLegend 组件的 React 作者属性': 'React props for PlotLegend',
  '坐标轴引导组件 IR，包含轴线、刻度、标签与可选网格':
    'Axis guide IR with a line, ticks, labels and optional grid lines',
  '图例引导组件 IR，具体展现形式由颜色比例尺或通道比例尺描述符的 `legendForm` 决定':
    'Legend guide IR whose form comes from the color scale or channel scale descriptor `legendForm`',
};
const missing = new Set<string>();
/** 翻译公开声明 */
export const translatePlotGuide = (source: string): string => {
  if (!/[\u3400-\u9fff]/u.test(source)) return source;
  const translated = translations[source];
  if (translated !== undefined) return translated;
  missing.add(source);
  return source;
};
/** 拒绝缺译产物 */
export const assertPlotGuideTranslated = (): void => {
  if (missing.size) throw new Error(`Missing guide translations: ${JSON.stringify([...missing], null, 2)}`);
};
