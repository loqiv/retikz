import { chainSchemaLocalization } from './chain-schema-localizations';
import { LegendSchemaZhLocalization } from './legend-schema-localizations';
import { matrixSchemaLocalization } from './matrix-schema-localizations';
import { queueSchemaLocalization } from './queue-schema-localizations';
import { stackSchemaLocalization } from './stack-schema-localizations';
import {
  GridSchemaZhLocalization,
  GridLineSchemaZhLocalization,
  standardStrokeDescriptions,
} from './standard-presentation-localizations';
import { treeSchemaLocalization } from './tree-schema-localizations';

/** Scope 通道沿用 Grid 已维护的公共字段词典 */
const scopeDescriptions = Object.fromEntries(
  Object.entries(GridSchemaZhLocalization.descriptions).filter(
    ([key]) => !['namespace', 'type', 'bounds', 'line', 'border'].includes(key.split('.')[0]),
  ),
);

/** Standard Schema 展示与 API 投影共用的中文词典 */
const pageLocalizations = {
  AxesSchema: {
    descriptions: {
      namespace: 'Standard 复合组件命名空间',
      type: '静态参考轴类型',
      origin: '坐标轴、网格、刻度与文字共用的原点',
      x: '水平轴与垂直网格配置',
      y: '垂直轴与水平网格配置',
      'x.extent': '水平轴负向和正向长度',
      'y.extent': '垂直轴负向和正向长度',
      'x.line': '轴线与端点箭头，false 仅隐藏轴线',
      'y.line': '轴线与端点箭头，false 仅隐藏轴线',
      'x.ticks': '水平轴刻度与静态文字',
      'y.ticks': '垂直轴刻度与静态文字',
      'x.grid': '垂直于水平轴的网格线',
      'y.grid': '垂直于垂直轴的网格线',
      'x.label': '轴名、样式化文字或 false',
      'y.label': '轴名、样式化文字或 false',
    },
  },
  SurfaceSchema: {
    descriptions: {
      namespace: 'Standard 复合组件命名空间',
      type: '单子图表面类型',
      child: '唯一的 Core 或 Tier 2 子图',
      padding: 'Surface 边界与子图形之间的内边距',
      overflow: '内容溢出保持可见或裁剪',
      background: '覆盖分配区域的可选填充',
      border: '分配边界上的可选描边',
      cornerRadius: '背景、边框与内容裁剪共用的非负圆角半径',
    },
  },
  ArraySchema: {
    descriptions: {
      '/union/0/field/"namespace"': '命名空间，固定为 standard',
      '/union/0/field/"type"': '组件类型判别字段',
      '/union/0/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/0/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/0/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/0/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/0/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/0/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/0/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/0/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/0/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/0/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/0/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/0/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/0/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/0/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/0/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/0/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/0/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/0/field/"items"': '按顺序排列的单元格；字符串默认只提供文字',
      '/union/0/field/"cellIdMode"':
        '身份来源：explicit 仅显式 id，string 使用 items 字符串，index 由 Array id 与零基下标生成',
      '/union/0/field/"items"/array/union/1/field/"id"': '当前容器内唯一的可选单元格 id',
      '/union/0/field/"items"/array/union/1/field/"content"': '可省略的文字或唯一可绘制 child；省略时保留空格',
      '/union/0/field/"items"/array/union/1/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"items"/array/union/1/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"items"/array/union/1/field/"layout"': '稀疏单格尺寸、内边距和溢出覆盖',
      '/union/0/field/"items"/array/union/1/field/"layout"/field/"width"':
        '含内边距的固定边框宽度；auto 使用全组最大宽度，content 使用当前格内容宽度加内边距',
      '/union/0/field/"items"/array/union/1/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"items"/array/union/1/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"items"/array/union/1/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"data"': '此分支禁止 data',
      '/union/0/field/"dataExpand"': '此分支禁止 dataExpand',
      '/union/0/field/"defaultCell"/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/0/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/0/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/0/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/0/field/"layout"': 'Array 单元格分配与排列',
      '/union/0/field/"defaultCell"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度；auto 使用全组最大宽度，content 使用各格内容宽度加内边距',
      '/union/0/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"layout"/field/"direction"': '单轴排列方向，不自动换行',
      '/union/0/field/"layout"/field/"gap"': '相邻单元格及索引条之间的距离',
      '/union/0/field/"index"': 'false 隐藏索引；true 或对象启用索引带',
      '/union/0/field/"index"/union/1/union/0/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/0/field/"index"/union/1/union/0/field/"start"': '显示索引的非负整数起点，不作为单元格身份',
      '/union/0/field/"index"/union/1/union/0/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/0/field/"index"/union/1/union/0/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/0/field/"index"/union/1/union/0/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/0/field/"index"/union/1/union/0/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/0/field/"index"/union/1/union/0/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/1/field/"namespace"': '命名空间，固定为 standard',
      '/union/1/field/"type"': '组件类型判别字段',
      '/union/1/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/1/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/1/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/1/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/1/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/1/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/1/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/1/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/1/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/1/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/1/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/1/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/1/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/1/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/1/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/1/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/1/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/1/field/"items"': '此分支禁止显式单元格',
      '/union/1/field/"data"': '递归展示 JSON 数组，默认不推导单元格 id',
      '/union/1/field/"dataExpand"':
        '嵌套非空 JSON 结构的展开选择：true 全部展开，false 全部显示文本，数组选择 map / array；默认 true',
      '/union/1/field/"cellIdMode"': '身份来源：explicit 默认不生成 id，index 由 Array id 与零基下标生成；禁止 string',
      '/union/1/field/"defaultCell"/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/1/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/1/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/1/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/1/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/1/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/1/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/1/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/1/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/1/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/1/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/1/field/"layout"': 'Array 单元格分配与排列',
      '/union/1/field/"defaultCell"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度；auto 使用全组最大宽度，content 使用各格内容宽度加内边距',
      '/union/1/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/1/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/1/field/"layout"/field/"direction"': '单轴排列方向，不自动换行',
      '/union/1/field/"layout"/field/"gap"': '相邻单元格及索引条之间的距离',
      '/union/1/field/"index"': 'false 隐藏索引；true 或对象启用索引带',
      '/union/1/field/"index"/union/1/union/0/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/1/field/"index"/union/1/union/0/field/"start"': '显示索引的非负整数起点，不作为单元格身份',
      '/union/1/field/"index"/union/1/union/0/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/1/field/"index"/union/1/union/0/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/1/field/"index"/union/1/union/0/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/1/field/"index"/union/1/union/0/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/1/field/"index"/union/1/union/0/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/0/field/"index"/union/1/union/1/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/0/field/"index"/union/1/union/1/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/0/field/"index"/union/1/union/1/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/0/field/"index"/union/1/union/1/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/0/field/"index"/union/1/union/1/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/0/field/"index"/union/1/union/1/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/1/field/"index"/union/1/union/1/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/1/field/"index"/union/1/union/1/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/1/field/"index"/union/1/union/1/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/1/field/"index"/union/1/union/1/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/1/field/"index"/union/1/union/1/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/1/field/"index"/union/1/union/1/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/0/field/"index"/union/1/union/0/field/"labels"': '自动编号分支不接受显式标号',
      '/union/0/field/"index"/union/1/union/1/field/"labels"': '格外纯文本标号，数量与格数一致；空字符串隐藏该标号',
      '/union/0/field/"index"/union/1/union/1/field/"start"': '显式标号分支不接受起点',

      '/union/1/field/"index"/union/1/union/0/field/"labels"': '自动编号分支不接受显式标号',
      '/union/1/field/"index"/union/1/union/1/field/"labels"': '格外纯文本标号，数量与格数一致；空字符串隐藏该标号',
      '/union/1/field/"index"/union/1/union/1/field/"start"': '显式标号分支不接受起点',

      '/union/2/field/"namespace"': '命名空间，固定为 standard',
      '/union/2/field/"type"': '组件类型判别字段',
      '/union/2/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/2/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/2/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/2/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/2/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/2/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/2/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/2/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/2/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/2/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/2/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/2/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/2/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/2/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/2/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/2/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/2/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/2/field/"cellIdMode"': '身份来源：explicit 默认不生成 id，index 由 Array id 与零基下标生成；禁止 string',
      '/union/2/field/"defaultCell"/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/2/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/2/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/2/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/2/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/2/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/2/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/2/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/2/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/2/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/2/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/2/field/"layout"': 'Array 单元格分配与排列',
      '/union/2/field/"defaultCell"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度；auto 使用全组最大宽度，content 使用各格内容宽度加内边距',
      '/union/2/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/2/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/2/field/"layout"/field/"direction"': '单轴排列方向，不自动换行',
      '/union/2/field/"layout"/field/"gap"': '相邻单元格及索引条之间的距离',
      '/union/2/field/"index"': 'false 隐藏索引；true 或对象启用索引带',
      '/union/2/field/"index"/union/1/union/0/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/2/field/"index"/union/1/union/0/field/"start"': '显示索引的非负整数起点，不作为单元格身份',
      '/union/2/field/"index"/union/1/union/0/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/2/field/"index"/union/1/union/0/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/2/field/"index"/union/1/union/0/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/2/field/"index"/union/1/union/0/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/2/field/"index"/union/1/union/0/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/2/field/"index"/union/1/union/1/field/"position"':
        'before 为横排上方或竖排左侧，after 为横排下方或竖排右侧',
      '/union/2/field/"index"/union/1/union/1/field/"style"': '索引文本样式，字体按字段继承整体字体，不受单格样式影响',
      '/union/2/field/"index"/union/1/union/1/field/"style"/field/"font"': '索引字体，按字段继承整体字体',
      '/union/2/field/"index"/union/1/union/1/field/"style"/field/"textColor"':
        '索引文字颜色，默认继承整体文本颜色；支持主色派生与对比色',
      '/union/2/field/"index"/union/1/union/1/field/"style"/field/"color"':
        '索引主色，沿用 Core 的 currentColor 继承规则',
      '/union/2/field/"index"/union/1/union/1/field/"style"/field/"opacity"': '索引文字透明度，范围为 0 到 1',
      '/union/2/field/"index"/union/1/union/0/field/"labels"': '自动编号分支不接受显式标号',
      '/union/2/field/"index"/union/1/union/1/field/"labels"': '格外纯文本标号，数量与格数一致；空字符串隐藏该标号',
      '/union/2/field/"index"/union/1/union/1/field/"start"': '显式标号分支不接受起点',
      '/union/0/field/"skeleton"': '此分支禁止 skeleton',
      '/union/1/field/"skeleton"': '此分支禁止 skeleton',
      '/union/2/field/"skeleton"': '无真实数据的示意骨架',
      '/union/2/field/"data"': '此分支禁止 data',
      '/union/2/field/"dataExpand"': '此分支禁止 dataExpand',
      '/union/2/field/"items"': '此分支禁止 items',
      '/union/2/field/"skeleton"/union/0/field/"count"': '非负安全整数，生成对应数量的无内容格子',
      '/union/2/field/"skeleton"/union/0/field/"labels"': '数量分支不接受格内文字',
      '/union/2/field/"skeleton"/union/1/field/"labels"': '有序格内纯文本；长度决定格数，空字符串表示无内容，允许重复',
      '/union/2/field/"skeleton"/union/1/field/"count"': '格数由 labels 决定，不接受 count',
      '/union/0/field/"defaultCell"': '共享单元格默认配置',
      '/union/0/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/1/field/"defaultCell"': '共享单元格默认配置',
      '/union/1/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/2/field/"defaultCell"': '共享单元格默认配置',
      '/union/2/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/0/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/0/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
      '/union/1/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/1/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
      '/union/2/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/2/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
    },
  },
  MapSchema: {
    descriptions: {
      '/union/0/field/"namespace"': '命名空间，固定为 standard',
      '/union/0/field/"type"': '组件类型判别字段',
      '/union/0/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/0/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/0/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/0/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/0/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/0/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/0/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/0/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/0/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/0/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/0/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/0/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/0/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/0/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/0/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/0/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/0/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/0/field/"entries"': '按顺序展示的键值对，不是 JavaScript Map',
      '/union/0/field/"entries"/array/field/"key"': '键单元格',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"id"': '当前容器内唯一的可选单元格 id',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"content"':
        '可省略的文字或唯一可绘制 child；省略时保留空格',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"dashPattern"':
        '虚线各段长度，省略为实线',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"dashOffset"':
        '虚线偏移，可为正或负的有限值',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"font"':
        '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"layout"': '稀疏单格尺寸、内边距和溢出覆盖',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"entries"/array/field/"key"/union/1/field/"layout"/field/"overflow"':
        '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"entries"/array/field/"value"': '值单元格',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"id"': '当前容器内唯一的可选单元格 id',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"content"':
        '可省略的文字或唯一可绘制 child；省略时保留空格',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"': 'Array / Map 单元格的稀疏外观覆盖',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"strokeWidth"':
        '描边宽度，使用绘图单位',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"dashPattern"':
        '虚线各段长度，省略为实线',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"dashOffset"':
        '虚线偏移，可为正或负的有限值',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"font"':
        '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"style"/field/"cornerRadius"':
        '大于或等于零的有限数值',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"layout"': '稀疏单格尺寸、内边距和溢出覆盖',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"layout"/field/"padding"':
        '统一或按边设置的非负内边距',
      '/union/0/field/"entries"/array/field/"value"/union/1/field/"layout"/field/"overflow"':
        '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"data"': '此分支禁止 data',
      '/union/0/field/"dataExpand"': '此分支禁止 dataExpand',
      '/union/0/field/"defaultCell"/field/"style"': '共同单元格样式及键值角色覆盖',
      '/union/0/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/0/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/0/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"': '键的样式覆盖，优先于共同字段',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"defaultCell"/field/"key"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"': '值的样式覆盖，优先于共同字段',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"font"':
        '内容文字的字体设置，省略字段沿用文字默认',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/0/field/"defaultCell"/field/"value"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/0/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/0/field/"layout"': 'Map 双列布局与间距',
      '/union/0/field/"defaultCell"/field/"layout"/field/"width"': '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"layout"/field/"gap"': '行列共用间距或分别设置 row / column',
      '/union/0/field/"layout"/field/"gap"/union/1/field/"row"': '大于或等于零的有限数值',
      '/union/0/field/"layout"/field/"gap"/union/1/field/"column"': '大于或等于零的有限数值',
      '/union/0/field/"defaultCell"/field/"key"/field/"layout"': '键的布局覆盖，优先于共同字段',
      '/union/0/field/"defaultCell"/field/"key"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"key"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"key"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"defaultCell"/field/"key"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"defaultCell"/field/"value"/field/"layout"': '值的布局覆盖，优先于共同字段',
      '/union/0/field/"defaultCell"/field/"value"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"value"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/0/field/"defaultCell"/field/"value"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/0/field/"defaultCell"/field/"value"/field/"layout"/field/"overflow"':
        '保留视觉溢出或裁切到单元格分配区域',
      '/union/1/field/"namespace"': '命名空间，固定为 standard',
      '/union/1/field/"type"': '组件类型判别字段',
      '/union/1/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/1/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/1/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/1/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/1/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/1/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/1/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/1/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/1/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/1/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/1/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/1/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/1/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/1/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/1/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/1/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/1/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/1/field/"entries"': '此分支禁止显式单元格',
      '/union/1/field/"data"': '递归展示 JSON 对象，不推导单元格 id',
      '/union/1/field/"dataExpand"':
        '非空对象值的展示方式：map 递归绘制，text 显示紧凑 JSON 文本；默认 map，根对象仍是 Map',
      '/union/1/field/"defaultCell"/field/"style"': '共同单元格样式及键值角色覆盖',
      '/union/1/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/1/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/1/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/1/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/1/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/1/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/1/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/1/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/1/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/1/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"': '键的样式覆盖，优先于共同字段',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/1/field/"defaultCell"/field/"key"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"': '值的样式覆盖，优先于共同字段',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"font"':
        '内容文字的字体设置，省略字段沿用文字默认',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/1/field/"defaultCell"/field/"value"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/1/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/1/field/"layout"': 'Map 双列布局与间距',
      '/union/1/field/"defaultCell"/field/"layout"/field/"width"': '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/1/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/1/field/"layout"/field/"gap"': '行列共用间距或分别设置 row / column',
      '/union/1/field/"layout"/field/"gap"/union/1/field/"row"': '大于或等于零的有限数值',
      '/union/1/field/"layout"/field/"gap"/union/1/field/"column"': '大于或等于零的有限数值',
      '/union/1/field/"defaultCell"/field/"key"/field/"layout"': '键的布局覆盖，优先于共同字段',
      '/union/1/field/"defaultCell"/field/"key"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"key"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"key"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/1/field/"defaultCell"/field/"key"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/1/field/"defaultCell"/field/"value"/field/"layout"': '值的布局覆盖，优先于共同字段',
      '/union/1/field/"defaultCell"/field/"value"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"value"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/1/field/"defaultCell"/field/"value"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/1/field/"defaultCell"/field/"value"/field/"layout"/field/"overflow"':
        '保留视觉溢出或裁切到单元格分配区域',
      '/union/2/field/"namespace"': '命名空间，固定为 standard',
      '/union/2/field/"type"': '组件类型判别字段',
      '/union/2/field/"frame"': '绘制在容器内容下方的可选外框',
      '/union/2/field/"id"': '可选命名引用 id，注册在父命名空间',
      '/union/2/field/"localNamespace"': '将后代节点、坐标及嵌套作用域的 id 限定在本地；容器自身 id 仍注册在父命名空间',
      '/union/2/field/"transforms"': '作用于全部内容的局部变换，数组末项先作用；平移在编译时展开',
      '/union/2/field/"placement"': '内在布局与局部变换后的最终放置方式',
      '/union/2/field/"zIndex"': '容器整体在同级图元中的堆叠顺序，不控制内部子图元',
      '/union/2/field/"clip"': '容器局部坐标中的整体裁切区域',
      '/union/2/field/"boundingShape"': '命名引用使用的包围轮廓：矩形或圆形',
      '/union/2/field/"meta"': '保留到 Scene 的 JSON 元数据，编译器不解释其内容',
      '/union/2/field/"animations"': '作用于容器整体的动画轨道，不影响布局，也不向子图元传播',
      '/union/2/field/"defaults"': '后代默认样式及其继承屏障',
      '/union/2/field/"defaults"/field/"node"': '节点默认样式，与其他通道独立',
      '/union/2/field/"defaults"/field/"path"': '路径类图元的默认样式；箭头使用 defaults.path.arrow',
      '/union/2/field/"defaults"/field/"node"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/2/field/"defaults"/field/"path"/field/"label"': '节点标签与路径步骤标签的默认样式',
      '/union/2/field/"defaults"/field/"path"/field/"arrow"': '箭头默认样式',
      '/union/2/field/"defaults"/field/"reset"':
        '默认样式继承屏障：true 重置全部，或指定 node、path（包含各自装饰） 通道',
      '/union/2/field/"defaultCell"/field/"style"': '共同单元格样式及键值角色覆盖',
      '/union/2/field/"defaultCell"/field/"style"/field/"color"': '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/2/field/"defaultCell"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/2/field/"defaultCell"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/2/field/"defaultCell"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/2/field/"defaultCell"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/2/field/"defaultCell"/field/"style"/field/"lineJoin"': '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/2/field/"defaultCell"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/2/field/"defaultCell"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/2/field/"defaultCell"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/2/field/"defaultCell"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"': '键的样式覆盖，优先于共同字段',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"font"': '内容文字的字体设置，省略字段沿用文字默认',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/2/field/"defaultCell"/field/"key"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"': '值的样式覆盖，优先于共同字段',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"color"':
        '主色，描边、填充、标签与箭头可继承，独立设置优先',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"stroke"': '描边颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"strokeWidth"': '描边宽度，使用绘图单位',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"dashPattern"': '虚线各段长度，省略为实线',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"dashOffset"': '虚线偏移，可为正或负的有限值',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"lineCap"':
        '线端样式，省略为 butt；round 为半圆，square 向端外延伸',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"lineJoin"':
        '折角样式，省略为 miter；round 圆角，bevel 切角',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"opacity"': '单元格整体透明度',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"strokeOpacity"': '仅描边透明度',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"fill"': '填充颜色或绘制对象',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"fillOpacity"': '仅背景填充透明度',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"font"':
        '内容文字的字体设置，省略字段沿用文字默认',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"textColor"':
        '文字颜色；数字由有效主色派生，contrast 根据静态填充选黑或白，默认 currentColor',
      '/union/2/field/"defaultCell"/field/"value"/field/"style"/field/"cornerRadius"': '大于或等于零的有限数值',
      '/union/2/field/"label"': '容器附属标签，通过 position 与 distance 定位',
      '/union/2/field/"layout"': 'Map 双列布局与间距',
      '/union/2/field/"defaultCell"/field/"layout"/field/"width"': '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"layout"/field/"height"': '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/2/field/"defaultCell"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/2/field/"layout"/field/"gap"': '行列共用间距或分别设置 row / column',
      '/union/2/field/"layout"/field/"gap"/union/1/field/"row"': '大于或等于零的有限数值',
      '/union/2/field/"layout"/field/"gap"/union/1/field/"column"': '大于或等于零的有限数值',
      '/union/2/field/"defaultCell"/field/"key"/field/"layout"': '键的布局覆盖，优先于共同字段',
      '/union/2/field/"defaultCell"/field/"key"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"key"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"key"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/2/field/"defaultCell"/field/"key"/field/"layout"/field/"overflow"': '保留视觉溢出或裁切到单元格分配区域',
      '/union/2/field/"defaultCell"/field/"value"/field/"layout"': '值的布局覆盖，优先于共同字段',
      '/union/2/field/"defaultCell"/field/"value"/field/"layout"/field/"width"':
        '含内边距的固定边框宽度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"value"/field/"layout"/field/"height"':
        '含内边距的固定边框高度，auto 使用结构的自然尺寸',
      '/union/2/field/"defaultCell"/field/"value"/field/"layout"/field/"padding"': '统一或按边设置的非负内边距',
      '/union/2/field/"defaultCell"/field/"value"/field/"layout"/field/"overflow"':
        '保留视觉溢出或裁切到单元格分配区域',
      '/union/0/field/"skeleton"': '此分支禁止 skeleton',
      '/union/1/field/"skeleton"': '此分支禁止 skeleton',
      '/union/2/field/"skeleton"': '无真实数据的示意骨架',
      '/union/2/field/"data"': '此分支禁止 data',
      '/union/2/field/"dataExpand"': '此分支禁止 dataExpand',
      '/union/2/field/"entries"': '此分支禁止 entries',
      '/union/2/field/"skeleton"/field/"keys"': '有序纯文本键，允许重复与空字符串；值格无内容',
      '/union/0/field/"defaultCell"': '共享单元格默认配置',
      '/union/0/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/1/field/"defaultCell"': '共享单元格默认配置',
      '/union/1/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/2/field/"defaultCell"': '共享单元格默认配置',
      '/union/2/field/"defaultCell"/field/"layout"': '共享单元格尺寸、内边距和溢出默认值',
      '/union/0/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/0/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
      '/union/1/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/1/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
      '/union/2/field/"defaultCell"/field/"key"': '对应角色的单元格默认覆盖',
      '/union/2/field/"defaultCell"/field/"value"': '对应角色的单元格默认覆盖',
    },
  },
};

/** Standard 共用的 Path 实例字段；几何字段由各形状补充 */
const shapeDescriptions: Record<string, string> = {
  namespace: 'Standard 复合组件命名空间',
  type: '形状类型判别字段',
  id: '图形的可选引用身份',
  class: '可选语义类名或有序类名数组；命中 theme.classes 时叠加样式，未定义类名保留为语义标签',
  key: '同级子项的协调身份',
  meta: '透传至 Scene 的 JSON 元数据，编译器不解释其内容',
  paintOnly: '为 true 时仅参与绘制，不计入布局包围盒与空间索引',
  pointerEvents: '指针命中行为，可设为 auto 或 none',
  animations: '作用于图形的声明式动画，不参与布局且不跨作用域继承',
  zIndex: '同级图形的绘制层级，数值越大越靠上',
  cornerRadius: '几何圆角半径；矩形按短边长度的一半限制，折线按相邻线段长度限制',
  rotate: '绕图形包络中心旋转的角度',
  scale: '绕图形包络中心缩放',
  label: '附着于路径的标签',
  arrow: '起末端箭头配置',
  marks: '沿路径按归一化位置放置的标记',
  style: '路径的稀疏视觉覆盖',
  center: '形状中心，坐标形式由几何分支决定',
  radius: '用户坐标单位中的半径；椭圆可分别指定两轴半径',
  diameter: '圆的直径',
  diameterX: '椭圆水平直径',
  diameterY: '椭圆垂直直径',
  from: '圆直径的第一个端点',
  to: '圆直径的第二个端点',
  corner1: '包围矩形的第一个角点',
  corner2: '包围矩形的对角点',
  box: '用于拟合形状的轴对齐包围盒',
  fit: '在包围盒中内接 contain 或外接 cover',
  inset: '包围盒的均匀内缩距离',
  outset: '包围盒的均匀外扩距离',
  startAngle: '起始角度，单位为度',
  endAngle: '终止角度，单位为度',
  sweepAngle: '有符号扫过角度；三个角度字段恰好指定两个',
  closed: '局部轮廓的闭合方式：开放、弦闭合或扇形闭合',
  width: '矩形宽度',
  height: '矩形高度',
  side: '正方形边长',
  sides: '正多边形边数，至少为 3',
  sideLength: '正多边形边长',
  points: '星形外顶点数量，至少为 2',
  innerRatio: '星形内半径与外半径之比',
  innerRadius: '内半径，不得超过外半径',
  outerRadius: '外半径',
};

/** 精确选择每个形状拥有的字段，未知字段不自动生成译文 */
const shapeLocalization = (fields: string) => ({
  descriptions: Object.fromEntries(fields.split(' ').map(key => [key, shapeDescriptions[key]])),
});

/** API 与 Schema 展示共同消费；canonical 路径保留联合分支语义 */
export const standardSchemaLocalizations: Record<
  string,
  { description?: string; descriptions: Readonly<Partial<Record<string, string>>> }
> = {
  ...pageLocalizations,
  GridSchema: GridSchemaZhLocalization,
  GridLineDirectionSchema: GridLineSchemaZhLocalization,
  LegendSchema: LegendSchemaZhLocalization,
};
for (const name of ['AxesSchema', 'SurfaceSchema']) {
  standardSchemaLocalizations[name] = {
    descriptions: { ...scopeDescriptions, ...standardSchemaLocalizations[name].descriptions },
  };
}
standardSchemaLocalizations.ArcSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type center radius startAngle endAngle sweepAngle closed',
);
standardSchemaLocalizations.CircleSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type startAngle endAngle sweepAngle closed center radius diameter from to inset outset fit corner1 corner2 box',
);
standardSchemaLocalizations.EllipseSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type startAngle endAngle sweepAngle closed center radius diameterX diameterY inset outset corner1 corner2 box',
);
standardSchemaLocalizations.PolygonSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type center sides radius sideLength',
);
standardSchemaLocalizations.RectangleSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type corner1 corner2 center width height side',
);
standardSchemaLocalizations.SectorSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type startAngle endAngle sweepAngle center radius innerRadius',
);
standardSchemaLocalizations.StarSchema = shapeLocalization(
  'id class key meta paintOnly pointerEvents animations zIndex cornerRadius rotate scale label arrow marks style namespace type center points outerRadius innerRadius innerRatio',
);

standardSchemaLocalizations.SurfaceSchema = {
  descriptions: {
    ...standardSchemaLocalizations.SurfaceSchema.descriptions,
    ...Object.fromEntries(
      Object.entries(standardStrokeDescriptions)
        .filter(([key]) => key !== 'zIndex')
        .map(([key, value]) => [`border.${key}`, value]),
    ),
  },
};
standardSchemaLocalizations.ArcSchema = {
  descriptions: {
    ...standardSchemaLocalizations.ArcSchema.descriptions,
    closed: '圆弧的闭合方式：开放、弦闭合或扇形闭合',
    ...Object.fromEntries(
      Object.entries(standardStrokeDescriptions)
        .filter(([key]) => key !== 'zIndex')
        .map(([key, value]) => [`style.${key}`, value]),
    ),
    'style.fill': '主几何的填充画笔',
    'style.shadow': '主几何的投影，可使用预设或显式阴影对象',
    'style.blendMode': '与下方内容的混合模式；省略时为正常叠加',
    'style.fillRule': '自交或嵌套路径的填充规则：nonzero 或 evenodd',
  },
};

for (const name of ['PolygonSchema', 'StarSchema']) {
  standardSchemaLocalizations[name] = {
    descriptions: { ...standardSchemaLocalizations[name].descriptions, rotate: '首个外顶点的角度，单位为度' },
  };
}

/** 顶层概述与字段词典一起复用，避免中文页面回退到英文概述 */
const summaries: Record<string, string> = {
  CircleSchema: '使用互斥的几何输入描述圆形，编译为基础路径',
  EllipseSchema: '使用中心、半径或包围盒描述椭圆',
  RectangleSchema: '使用角点、中心与尺寸或边长描述矩形',
  PolygonSchema: '使用边数、中心及半径或边长描述正多边形',
  StarSchema: '使用外顶点数量及内外半径描述星形',
  ArcSchema: '使用中心、半径与角度描述圆弧或椭圆弧',
  SectorSchema: '使用角度与内外半径描述扇形或环形扇区',
};
for (const [name, description] of Object.entries(summaries)) {
  standardSchemaLocalizations[name] = { ...standardSchemaLocalizations[name], description };
}

standardSchemaLocalizations.MatrixSchema = matrixSchemaLocalization;
standardSchemaLocalizations.ChainSchema = chainSchemaLocalization;

standardSchemaLocalizations.StackSchema = stackSchemaLocalization;

standardSchemaLocalizations.QueueSchema = queueSchemaLocalization;

standardSchemaLocalizations.TreeSchema = treeSchemaLocalization;

const blockBorderDescriptions = Object.fromEntries(
  Object.entries(standardStrokeDescriptions)
    .filter(([key]) => key !== 'zIndex')
    .map(([key, value]) => [`border.${key}`, value]),
);

const blockSurfaceDescriptions: Record<string, string> = {
  ...scopeDescriptions,
  padding: '内边距，接受统一数值或分边间距对象',
  overflow: '内容溢出保持可见或按外框裁切',
  background: '外框背景填充配置',
  border: '外框描边配置',
  ...blockBorderDescriptions,
  cornerRadius: '外框背景、边框与内容裁切共用的圆角半径',
  size: '块容器在 x/y 轴上的尺寸策略',
  'size.x': '水平轴尺寸策略（content、fill 或 fixed）',
  'size.y': '垂直轴尺寸策略（content、fill 或 fixed）',
  gap: '直接子项之间的间距',
  alignItems: '交叉轴对齐方式',
  justifyContent: '主轴分布方式',
};

const codeSignatureDescriptions: Record<string, string> = {
  parameters: '按顺序排列的参数列表；省略表示未声明，空数组表示无参',
  returnType: '描述性返回类型表达式；省略表示未声明',
  description: '签名说明文字',
};

standardSchemaLocalizations.CodeBlockFieldsSchema = {
  description: '代码块实体共用的块外框与基础元信息字段',
  descriptions: {
    ...blockSurfaceDescriptions,
    color: '头部前后缀与默认装饰使用的强调色',
    note: '附着于块外框底部的补充注释',
    name: '代码实体名称',
    description: '可选的代码实体说明文字',
    icon: '头部前置图标；省略使用默认标记，null 隐藏',
    trail: '头部后置装饰；省略使用默认标记，null 隐藏',
  },
};

standardSchemaLocalizations.CodeParameterSchema = {
  description: '可调用成员单个参数的描述性声明',
  descriptions: {
    name: '参数名称',
    typeText: '描述性类型表达式',
    optional: '是否为可选参数；省略视为 false',
    description: '参数说明文字',
  },
};

standardSchemaLocalizations.CodeSignatureSchema = {
  description: '可调用成员的描述性签名',
  descriptions: codeSignatureDescriptions,
};

standardSchemaLocalizations.CodePropertySchema = {
  description: '属性成员声明（不含运行时值）',
  descriptions: {
    id: '用于外部连线的可选字段标识',
    name: '属性名称',
    typeText: '描述性类型表达式',
    optional: '是否为可选属性；省略视为 false',
    readonly: '是否为只读属性；省略视为 false',
    description: '属性说明文字',
  },
};

standardSchemaLocalizations.CodeMethodSchema = {
  description: '方法成员声明，包含签名与可选逻辑说明',
  descriptions: {
    id: '用于外部连线的可选方法标识',
    name: '方法名称',
    signature: '方法参数与返回值的描述性签名',
    ...Object.fromEntries(Object.entries(codeSignatureDescriptions).map(([key, value]) => [`signature.${key}`, value])),
    logic: '方法内部可选的描述性逻辑区',
  },
};

standardSchemaLocalizations.CodeLogicSchema = {
  description: '用于展示行为说明的描述性逻辑区域',
  descriptions: {
    id: '用于外部连线的可选逻辑区标识',
    title: '可选的逻辑区标题',
    body: '描述性逻辑内容，支持纯文本段落或有序步骤列表',
  },
};

standardSchemaLocalizations.BlockSchema = {
  description: '基础结构块外壳组件，按纵向堆叠子区域并传递主题强调色',
  descriptions: {
    ...blockSurfaceDescriptions,
    namespace: 'Standard 复合组件命名空间',
    type: '结构块根容器类型标识',
    children: '块内按顺序排布的区域或图形子节点',
    color: '头部前后缀与装饰使用的强调色',
    note: '可选的块级补充注释',
  },
};

standardSchemaLocalizations.BlockHeaderSchema = {
  description: '结构块头部区域，横向排布前置装饰、标题内容栈与后置装饰',
  descriptions: {
    ...blockSurfaceDescriptions,
    namespace: 'Standard 复合组件命名空间',
    type: '结构块头部区域类型标识',
    children: '头部中间纵向栈中的标题或说明子节点',
    prefix: '头部左侧前置装饰子节点',
    suffix: '头部右侧后置装饰子节点',
    contentGap: '中间标题栈内各子项之间的纵向间距',
  },
};

standardSchemaLocalizations.BlockSectionSchema = {
  description: '结构块内容分区，支持标题、行内摘要、脚注与默认字段排布',
  descriptions: {
    ...blockSurfaceDescriptions,
    namespace: 'Standard 复合组件命名空间',
    type: '结构块分区类型标识',
    children: '分区内排布的字段行或图形子节点',
    columnRatio: '双列行字段的标签列与值列宽度比例',
    fieldDirection: '分区内字段行的默认排布方向（row 或 column）',
    title: '可选的分区标题',
    hideTitle: '为 true 时隐藏分区标题行',
    summary: '紧邻分区标题显示的行内摘要文字',
    footnote: '显示在分区底部的补充脚注文字',
  },
};

standardSchemaLocalizations.RibbonStartSchema = {
  description: '流带起点：支持 [x, y] 坐标简写或包含宽度、切线、截口方向与断面的对象配置',
  descriptions: {},
};

standardSchemaLocalizations.RibbonEndSchema = {
  description: '流带终点：支持 [x, y] 坐标简写或包含宽度、切线、截口方向、断面与末段入段曲线的对象配置',
  descriptions: {},
};

standardSchemaLocalizations.RibbonViaSchema = {
  description: '流带起止点之间的可选中间经由点，支持 [x, y] 简写或覆写入段曲线与张力',
  descriptions: {},
};

standardSchemaLocalizations.RibbonCapSchema = {
  description: '端面断面轮廓：支持无参字符串简写或带参判别联合对象（arc 互斥支持 center / bulge / radius）',
  descriptions: {},
};

standardSchemaLocalizations.RibbonLabelSchema = {
  description: '流带附着标签：严格区分为沿带带内、沿带外侧与端点支撑线三个互斥分支',
  descriptions: {},
};

standardSchemaLocalizations.RibbonWidthSchema = {
  description: '流带全局带宽：支持常宽数值简写（默认 24）或含默认宽、弧长停靠点与插值方式的配置对象',
  descriptions: {},
};

standardSchemaLocalizations.RibbonWidthStopSchema = {
  description: '按全带归一化弧长定位的宽度控制点',
  descriptions: {
    offset: '距起点的全带归一化弧长比例（[0, 1]），需严格递增',
    width: '该弧长处的总带宽（允许为 0 表示束腰收敛）',
  },
};

standardSchemaLocalizations.RibbonSchema = {
  description: '沿局部笛卡尔坐标分段骨架展开的变宽流带复合图元',
  descriptions: {
    id: '可选引用 id；非纯绘制时注册到父级命名空间',
    class: '应用于流带宿主作用域的样式类名',
    key: '同级子项协调身份，缺省时使用字符串索引',
    meta: 'JSON provenance 元数据；透传到 Scene，编译器与 renderer 不解释',
    paintOnly: '仅绘制流带而不参与命名发布或布局贡献',
    pointerEvents: '禁用流带子树命中，独立于布局',
    animations: '作用于流带宿主作用域整体的声明式动画 track',
    zIndex: '流带整体在同级 children 中的栈序',
    rotate: '围绕流带轮廓包围盒中心的顺时针旋转角度（度）',
    scale: '围绕流带轮廓包围盒中心的缩放比例',
    namespace: 'Standard 复合组件命名空间',
    type: '流带复合图元类型标识（ribbon）',
    start: '流带起点坐标简写或包含宽度、切线、截口方向与断面的完整起点配置',
    end: '流带终点坐标简写或包含宽度、切线、截口方向、断面与末段入段曲线的完整终点配置',
    via: '起止点之间可选的中间经由点列表；省略时从 start 直接连到 end',
    curve: '未单独覆盖入段曲线时的默认连接方式（line、s-curve、smooth 或 chord）',
    tension: '全局曲线张力（s-curve 默认 0.5，chord 默认 2/3，smooth 默认 1）',
    focus: '和弦曲线的收敛焦点；省略时若两端共用同一圆心型圆弧断面则自动推断',
    width: '全局带宽（默认 24），支持数值简写或 { value?, stops?, interpolation? } 进阶配置；可由端点局部 width 覆写',
    align: '带宽相对前进方向中心线的分配方式（center、left 或 right）',
    crossSection: '带宽展开方向：沿局部法向（normal）或沿首尾端面轴插值（section）',
    label: '单个或多个附着于带内、带外侧边或端面支撑线上的标签',
    style: '流带填充与描边样式；fill 默认继承主题主色，stroke 默认 none',
    ...Object.fromEntries(
      Object.entries(standardStrokeDescriptions)
        .filter(([key]) => key !== 'zIndex')
        .map(([key, value]) => [`style.${key}`, value]),
    ),
    'style.fill': '流带闭合轮廓的填充画笔',
    'style.shadow': '流带的投影，可使用预设或显式阴影对象',
    'style.blendMode': '与下方内容的混合模式；省略时为正常叠加',
    'style.fillRule': '闭合轮廓的填充规则：nonzero 或 evenodd',
    strokeSides: '描边范围：描绘完整闭合轮廓（all）、仅描绘两条开放侧边（edges）或仅描绘首尾两端帽（caps）',
  },
};
