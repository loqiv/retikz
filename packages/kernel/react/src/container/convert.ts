import type { ElementHandlers, HydrationHandlers } from '@retikz/render';
import type { AnyInputEmbed, AnyInputEmbedAdapter, InputChild, InputScene } from '@retikz/vanilla';
import { embed } from '@retikz/vanilla';
import type { ReactNode, ReactElement } from 'react';
import { Children, Fragment, isValidElement } from 'react';

import type { CoordinateProps, NodeProps, PathProps, ScopeProps } from '../components';
import { convertCoordinateProps, convertNodeProps, convertPathProps, convertScopeProps } from '../components';
import { RetikzReactError, RetikzReactErrorCode } from '../error';
import {
  KernelDisplayName,
  componentLabel,
  createInputEmbedProps,
  getDisplayName,
  isClassComponent,
  readInputEmbedAdapter,
} from '../shared';
import type { CollectedElementHandlers } from './hydration';
import { collectElementHydrationHandlers, EMPTY_HYDRATION_HANDLERS } from './hydration';

/** 局部 JSX 收集时为匿名嵌入分配稳定 identity 的选项 */
export type InputSceneCreationOptions = Readonly<{
  /** 父嵌入提供的身份前缀，避免局部收集器之间的匿名 id 冲突 */
  embedIdPrefix?: string;
}>;

/** React JSX traversal 期间共享的 Tier 2 bridge */
type SceneCollectContext = {
  embedIdPrefix?: string;
  nextAnonymousEmbedIndex: number;
  handlerRegistry?: Map<string, ElementHandlers>;
};

/** 将 React 元素组装为匹配其静态 Vanilla adapter 的 InputEmbed */
const inputEmbedFromElement = (
  element: ReactElement,
  adapter: AnyInputEmbedAdapter,
  context: SceneCollectContext,
): AnyInputEmbed => {
  const props = element.props as Record<string, unknown>;
  const explicitId = typeof props.id === 'string' && props.id.length > 0 ? props.id : undefined;
  const id =
    explicitId ??
    `${context.embedIdPrefix ?? '__retikz-react-embed'}:${adapter.kind}:${context.nextAnonymousEmbedIndex++}`;
  const { paintOnly, pointerEvents, authoring, ...domainProps } = props;
  const authoredProps = createInputEmbedProps(element.type, domainProps, { id, kind: adapter.kind });
  return embed({
    adapter,
    id,
    props: authoredProps as never,
    ...(paintOnly === true ? { paintOnly } : {}),
    ...(pointerEvents === 'none' ? { pointerEvents } : {}),
    ...(authoring === undefined ? {} : { authoring }),
  });
};

/** 收集 JSX child 为 Vanilla Input，不解析 Core authoring grammar */
const readSceneChildren = (
  children: ReactNode,
  context: SceneCollectContext,
  collectHandlers = context.handlerRegistry !== undefined,
  initialForwarded: ReadonlyArray<CollectedElementHandlers> = [],
): Array<InputChild> => {
  const output: Array<InputChild> = [];
  const visit = (
    nodes: ReactNode,
    shouldCollectHandlers: boolean,
    forwarded: ReadonlyArray<CollectedElementHandlers>,
  ): void =>
    Children.forEach(nodes, child => {
      if (!isValidElement(child)) return;
      if (child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children, shouldCollectHandlers, forwarded);
        return;
      }

      const props = child.props as Record<string, unknown>;
      const collected =
        shouldCollectHandlers && context.handlerRegistry !== undefined
          ? collectElementHydrationHandlers(context.handlerRegistry, props, forwarded)
          : undefined;

      const displayName = getDisplayName(child);
      switch (displayName) {
        case KernelDisplayName.Node:
          output.push(convertNodeProps(child.props as NodeProps));
          return;
        case KernelDisplayName.Path:
          output.push(convertPathProps(child.props as PathProps));
          return;
        case KernelDisplayName.Coordinate:
          output.push(convertCoordinateProps(child.props as CoordinateProps));
          return;
        case KernelDisplayName.Scope: {
          const scopeProps = child.props as ScopeProps;
          output.push(
            convertScopeProps(
              scopeProps,
              readSceneChildren(scopeProps.children, context, shouldCollectHandlers, forwarded),
            ),
          );
          return;
        }
      }

      if (typeof child.type === 'function') {
        if (isClassComponent(child.type)) {
          throw new RetikzReactError(
            RetikzReactErrorCode.Kernel,
            `[retikz] <Layout> children 含类组件 <${componentLabel(child)}>。Kernel / Sugar 组件必须是函数组件`,
          );
        }

        const adapter = readInputEmbedAdapter(child.type);
        if (adapter !== null) {
          output.push(inputEmbedFromElement(child, adapter, context));
          return;
        }

        // 透传给子树已收集的包装事件引用：若展开后的底层元素按相同引用原样透传 `{...props}`，静默去重且不误拦其余子元素
        const nextForwarded = collected === undefined ? forwarded : [...forwarded, collected];
        visit((child.type as (props: unknown) => ReactNode)(child.props), shouldCollectHandlers, nextForwarded);

        return;
      }

      if (__DEV__) {
        console.warn(
          `[retikz] <Layout> children 含无法识别的元素 <${componentLabel(child)}>，已忽略。只有 Kernel、Sugar 与 React.Fragment 会被转换为 Input`,
        );
      }
    });
  visit(children, collectHandlers, initialForwarded);

  return output;
};

/** 单次遍历 React JSX 子树同时生成 `InputScene` 与水合事件注册表，供 `<Layout>` 复用以避免重复展开函数式包装组件 */
export const convertReactToInputSceneWithHandlers = (
  children: ReactNode,
): { scene: InputScene; handlers: HydrationHandlers } => {
  const handlerRegistry = new Map<string, ElementHandlers>();
  const context: SceneCollectContext = {
    nextAnonymousEmbedIndex: 0,
    handlerRegistry,
  };
  const scene: InputScene = { type: 'scene', children: readSceneChildren(children, context, true) };
  return {
    scene,
    handlers: handlerRegistry.size === 0 ? EMPTY_HYDRATION_HANDLERS : Object.fromEntries(handlerRegistry),
  };
};

/**
 * 将 React JSX 子树收集并转换为 Vanilla `InputScene`
 * @param children React 子节点树
 * @param options 场景收集选项（如匿名嵌入组件的 ID 前缀）
 * @returns 收集后的 `InputScene`
 * @throws {RetikzReactError} 子树包含不支持的类组件、非法图元结构或缺失适配器的可嵌入组件时抛出
 */
export const convertReactToInputScene = (children: ReactNode, options: InputSceneCreationOptions = {}): InputScene => {
  const context: SceneCollectContext = {
    ...(options.embedIdPrefix === undefined ? {} : { embedIdPrefix: options.embedIdPrefix }),
    nextAnonymousEmbedIndex: 0,
  };
  return { type: 'scene', children: readSceneChildren(children, context) };
};
