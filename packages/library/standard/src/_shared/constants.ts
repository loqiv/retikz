import type { ValueOf } from '@retikz/foundation';

/** Standard 包全部复合组件注册与持久化时使用的统一 Core 命名空间 */
export const STANDARD_NAMESPACE = 'standard' as const;

/** Standard 包全部复合组件在 Core 中注册使用的类型标识 */
export const StandardType = {
  /** 通用结构块外壳 */
  Block: 'block',
  /** 结构块头部区域 */
  BlockHeader: 'blockHeader',
  /** 结构块主体内容区域 */
  BlockContent: 'blockContent',
  /** 结构块底部区域 */
  BlockFooter: 'blockFooter',
  /** 结构块内部分区 */
  BlockSection: 'blockSection',
  /** 结构块字段行 */
  BlockField: 'blockField',
  /** 结构块主标题文本 */
  BlockTitle: 'blockTitle',
  /** 结构块辅助说明文本 */
  BlockDescription: 'blockDescription',
  /** 类型定义代码块 */
  TypeBlock: 'typeBlock',
  /** 类定义代码块 */
  ClassBlock: 'classBlock',
  /** 对象字面量代码块 */
  ObjectBlock: 'objectBlock',
  /** 实例状态代码块 */
  InstanceBlock: 'instanceBlock',
  /** 函数签名代码块 */
  FunctionBlock: 'functionBlock',
  /** 逻辑单元代码块 */
  LogicBlock: 'logicBlock',
  /** 包边界代码块 */
  PackageBlock: 'packageBlock',
  /** 模块边界代码块 */
  ModuleBlock: 'moduleBlock',
  /** 线性数组集合展示 */
  Array: 'array',
  /** 串并联链式集合展示 */
  Chain: 'chain',
  /** 键值映射集合展示 */
  Map: 'map',
  /** 二维矩阵网格展示 */
  Matrix: 'matrix',
  /** 队列集合展示 */
  Queue: 'queue',
  /** 栈集合展示 */
  Stack: 'stack',
  /** 树形层级集合展示 */
  Tree: 'tree',
  /** 静态笛卡尔坐标轴 */
  Axes: 'axes',
  /** 带边框语义分组框 */
  Frame: 'frame',
  /** 规则笛卡尔参考网格 */
  Grid: 'grid',
  /** 视觉图例 */
  Legend: 'legend',
  /** 承托面板 */
  Surface: 'surface',
  /** 圆弧或椭圆弧图形 */
  Arc: 'arc',
  /** 圆形图形 */
  Circle: 'circle',
  /** 椭圆图形 */
  Ellipse: 'ellipse',
  /** 正多边形图形 */
  Polygon: 'polygon',
  /** 矩形图形 */
  Rectangle: 'rectangle',
  /** 扇形或圆环扇形图形 */
  Sector: 'sector',
  /** 星形图形 */
  Star: 'star',
} as const;

/** Standard 包复合组件类型标识取值 */
export type StandardType = ValueOf<typeof StandardType>;
