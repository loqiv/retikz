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
