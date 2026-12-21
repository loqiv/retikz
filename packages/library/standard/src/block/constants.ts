import type { ValueOf } from '@retikz/foundation';
import { FlexLayoutDirection } from '@retikz/layout';

/** Standard Block 家族复合组件在 Core 中注册使用的类型标识 */
export const StandardBlockType = {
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
} as const;

/** Standard Block 家族复合组件类型标识取值 */
export type StandardBlockType = ValueOf<typeof StandardBlockType>;

/** Block 字段内键值排列方向枚举 */
export const BlockFieldDirection = {
  /** 同行横向排列 */
  Row: FlexLayoutDirection.Row,
  /** 纵向堆叠排列 */
  Column: FlexLayoutDirection.Column,
} as const;

/** Block 字段内键值排列方向取值 */
export type BlockFieldDirection = ValueOf<typeof BlockFieldDirection>;
