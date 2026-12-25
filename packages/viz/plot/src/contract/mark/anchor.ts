import type { MarkInstance } from './mark';

/** 自定义锚点 id 生成器可读取的图元与数据行上下文 */
export type AnchorIdGeneratorContext = {
  /** 作者提供的 Plot 身份 */
  plotId?: string;
  /** 作者提供的当前 mark 身份 */
  markId?: string;
  /** 当前 mark 在声明列表中的索引 */
  markIndex: number;
  /** 当前锚点命名规则使用的前缀 */
  prefix: string;
  /** 同一数据目标中需要区分的锚点角色 */
  role?: string;
};

/** 按图元和数据行生成稳定锚点 id 的扩展函数 */
export type AnchorIdGenerator = (instance: MarkInstance, context: AnchorIdGeneratorContext) => string;

/** 锚点注册表记录的图元归属信息 */
export type AnchorOwner = {
  /** 生成或引用锚点的 mark 类型 */
  markType: string;
  /** 作者提供的所属 mark 身份 */
  markId?: string;
  /** 所属 mark 在声明列表中的索引 */
  markIndex: number;
  /** 同一数据目标中需要区分的锚点角色 */
  role?: string;
} & (
  | {
      /** 归属种类：独立实例 */
      kind: 'single';
    }
  | {
      /** 归属种类：数据行实例 */
      kind: 'row';
      /** 变换后的数据行索引 */
      transformedIndex: number;
    }
);

/** 目标侧身份求值结果，不持久化 */
export type MarkAnchorIdentity = {
  /** 已生成的 Core 标识 */
  id: string;
  /** 数据或生成规则提供的身份 */
  key: unknown;
};
