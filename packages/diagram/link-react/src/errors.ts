import type { RetikzErrorOptions, ValueOf } from '@retikz/foundation';
import { RetikzError } from '@retikz/foundation';

/** `@retikz/link-react` 抛出的结构化错误码 */
export const RetikzLinkReactErrorCode = {
  /** `<FlowDiagram>`、`<FlowGroup>` 或 `<FlowLayout>` 中出现非法子节点或互斥声明冲突 */
  FlowChildInvalid: 'LINK_REACT_FLOW_CHILD_INVALID',
  /** 嵌套在 `<Layout>` 内部的 `<FlowDiagram>` 传入了仅独立模式支持的宿主属性 */
  FlowHostPropsInvalid: 'LINK_REACT_FLOW_HOST_PROPS_INVALID',
} as const;

/** `@retikz/link-react` 结构化错误码取值 */
export type RetikzLinkReactErrorCode = ValueOf<typeof RetikzLinkReactErrorCode>;

/** `@retikz/link-react` 错误附带的结构化诊断详情 */
export type RetikzLinkReactErrorDetails = Readonly<{
  /** 触发错误的组件名或输入槽位 */
  label: string;
  /** 违反的具体输入约束说明 */
  reason: string;
  /** 实际收到的非法子节点名称或宿主属性列表 */
  received?: ReadonlyArray<string>;
}>;

/** 构造 `RetikzLinkReactError` 所需的配置参数 */
export type RetikzLinkReactErrorOptions = RetikzErrorOptions<RetikzLinkReactErrorCode, RetikzLinkReactErrorDetails>;

/** `@retikz/link-react` 抛出的统一结构化错误 */
export class RetikzLinkReactError extends RetikzError<RetikzLinkReactErrorCode, RetikzLinkReactErrorDetails> {
  /**
   * 创建 Link React 结构化错误实例
   * @param options 错误码、描述消息及诊断详情
   */
  constructor(options: RetikzLinkReactErrorOptions) {
    super(options);
  }
}
