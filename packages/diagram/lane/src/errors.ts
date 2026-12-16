import type { RetikzErrorOptions, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** `@retikz/lane` 抛出的结构化错误码 */
export const RetikzLaneErrorCode = {
  /** Lane 共享外框装配未能获取有效的布局放置结果 */
  FoundationCompositionFailed: 'LANE_FOUNDATION_COMPOSITION_FAILED',
  /** 同一注册键重复定义了扩展项 */
  ProviderDefinitionDuplicate: 'LANE_PROVIDER_DEFINITION_DUPLICATE',
  /** 扩展定义的配置字段或能力声明无效 */
  ProviderDefinitionInvalid: 'LANE_PROVIDER_DEFINITION_INVALID',
  /** 引用了尚未注册的主题、布局或扩展定义 */
  ProviderDefinitionNotRegistered: 'LANE_PROVIDER_DEFINITION_NOT_REGISTERED',
  /** 扩展定义的回调抛出异常或返回了无效结果 */
  ProviderDefinitionCallbackFailed: 'LANE_PROVIDER_DEFINITION_CALLBACK_FAILED',
  /** 输入数据不满足 Lane 领域约束 */
  ResolveInvalid: 'LANE_RESOLVE_INVALID',
  /** Branch 节点或目标引用无效 */
  BranchReferenceInvalid: 'LANE_BRANCH_REFERENCE_INVALID',
  /** Branch 分支拓扑结构非法 */
  BranchTopologyInvalid: 'LANE_BRANCH_TOPOLOGY_INVALID',
  /** Branch 共享样式或视觉覆盖存在冲突 */
  BranchSharedStyleConflict: 'LANE_BRANCH_SHARED_STYLE_CONFLICT',
  /** Branch 元素尺寸测量失败 */
  BranchMeasurementFailed: 'LANE_BRANCH_MEASUREMENT_FAILED',
  /** Branch 布局求解输出不满足契约 */
  BranchLayoutOutputInvalid: 'LANE_BRANCH_LAYOUT_OUTPUT_INVALID',
  /** Branch 几何或关系物化失败 */
  BranchMaterializationFailed: 'LANE_BRANCH_MATERIALIZATION_FAILED',
} as const;

/** `@retikz/lane` 结构化错误码取值 */
export type RetikzLaneErrorCode = ValueOf<typeof RetikzLaneErrorCode>;

/** `@retikz/lane` 错误附带的结构化诊断详情 */
type RetikzLaneErrorDetails = Readonly<{
  /** 触发错误的能力类别 */
  capability?: string;
  /** 触发错误的注册键或查找键 */
  key?: string;
  /** 查找失败时当前可供选择的已注册键列表 */
  availableKeys?: ReadonlyArray<string>;
  /** 具体失败原因或被违反的约束 */
  reason?: string;
  /** 触发错误的字段在原始输入中的路径 */
  path?: ReadonlyArray<string | number>;
  /** 触发错误的字段在提供者输出中的路径 */
  outputPath?: ReadonlyArray<string | number>;
  /** 关联的元素或分组 `id` 列表 */
  relatedIds?: ReadonlyArray<string>;
  /** 涉及的扩展定义名称 */
  definition?: string;
  /** 发生错误的编译阶段 */
  stage?: 'resolve' | 'layout' | 'measure' | 'materialize' | 'assemble';
  /** 触发错误的依赖提供者标识 */
  providerKey?: string;
}>;

/** 构造 `RetikzLaneError` 所需的配置参数 */
type RetikzLaneErrorOptions = RetikzErrorOptions<RetikzLaneErrorCode, RetikzLaneErrorDetails>;

/** `@retikz/lane` 抛出的统一结构化错误 */
export class RetikzLaneError extends RetikzError<RetikzLaneErrorCode, RetikzLaneErrorDetails> {
  /**
   * 创建 Lane 结构化错误实例
   * @param options 错误码、描述消息及可选诊断详情
   */
  constructor(options: RetikzLaneErrorOptions) {
    super(options);
  }
}
