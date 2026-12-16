import type { RetikzErrorOptions, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** `@retikz/lane-react` 抛出的结构化错误码 */
export const RetikzLaneReactErrorCode = {
  /** `<BranchDiagram>` 中出现非 `<BranchNode>` / `<Branch>` 的非法子节点 */
  BranchChildInvalid: 'LANE_REACT_BRANCH_CHILD_INVALID',
  /** 嵌套在 `<Layout>` 内部的 `<BranchDiagram>` 传入了仅独立模式支持的宿主属性 */
  BranchHostPropsInvalid: 'LANE_REACT_BRANCH_HOST_PROPS_INVALID',
} as const;

/** `@retikz/lane-react` 结构化错误码取值 */
export type RetikzLaneReactErrorCode = ValueOf<typeof RetikzLaneReactErrorCode>;

/** `@retikz/lane-react` 错误附带的结构化诊断详情 */
export type RetikzLaneReactErrorDetails = Readonly<{
  /** 触发错误的组件名或输入槽位 */
  label: string;
  /** 违反的具体输入约束说明 */
  reason: string;
  /** 实际收到的非法子节点名称或宿主属性列表 */
  received?: ReadonlyArray<string>;
}>;

/** 构造 `RetikzLaneReactError` 所需的配置参数 */
export type RetikzLaneReactErrorOptions = RetikzErrorOptions<RetikzLaneReactErrorCode, RetikzLaneReactErrorDetails>;

/** `@retikz/lane-react` 抛出的统一结构化错误 */
export class RetikzLaneReactError extends RetikzError<RetikzLaneReactErrorCode, RetikzLaneReactErrorDetails> {
  /**
   * 创建 Lane React 结构化错误实例
   * @param options 错误码、描述消息及诊断详情
   */
  constructor(options: RetikzLaneReactErrorOptions) {
    super(options);
  }
}
