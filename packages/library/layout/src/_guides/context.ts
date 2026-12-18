import { createCompositeContextKey, createContractViolationError } from '@retikz/core';
import type {
  CompositeStructureContext,
  CompositeOutputContext,
  CompositeContextKey,
  CompositeBoundChild,
} from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import type { InputLayoutGuides, LayoutGuides } from './contract';

/** 用于在子树范围内向后代布局容器传递辅助线绘制函数的复合组件上下文键 */
export const layoutGuideKey: CompositeContextKey<LayoutGuides> =
  createCompositeContextKey<LayoutGuides>('layout/guides');

/** 已解析的当前布局容器可视辅助线绘制器与配色索引 */
export type MergedLayoutGuides = Readonly<{
  /** 生效的辅助线绘制函数 */
  draw: LayoutGuides;
  /** 生效的分类配色索引 */
  colorIndex: number;
}>;

/** 读取并校验当前布局容器实例上的运行时辅助框输入配置（非对象返回 `undefined`）。`guides` 配置不合法时抛出契约违例错误 */
export const localLayoutGuides = (context: Pick<CompositeStructureContext, 'runtimeInput'>) => {
  const raw = context.runtimeInput;
  const input =
    typeof raw === 'object' && raw !== null ? (raw as { guides?: InputLayoutGuides; colorIndex?: number }) : undefined;
  const guides: unknown = input?.guides;
  if (
    guides !== undefined &&
    typeof guides !== 'function' &&
    (typeof guides !== 'object' ||
      guides === null ||
      !('draw' in guides) ||
      typeof guides.draw !== 'function' ||
      ('scope' in guides && guides.scope !== undefined && guides.scope !== 'self' && guides.scope !== 'subtree'))
  ) {
    throw createContractViolationError('Layout guides require a drawing function and a valid scope.');
  }
  return input;
};

/** 解析当前布局容器生效的辅助线配置，优先用本地 `guides`、缺省回退子树上下文。非法运行时输入抛出契约违例错误 */
export const resolveLayoutGuides = (context: CompositeOutputContext): MergedLayoutGuides | undefined => {
  const input = localLayoutGuides(context);
  const local = input?.guides;
  const draw = typeof local === 'function' ? local : (local?.draw ?? context.readContext(layoutGuideKey));
  return draw === undefined ? undefined : { draw, colorIndex: input?.colorIndex ?? 0 };
};

/** 按源数据路径绑定布局子项，并在子树模式开启时向下透传辅助线绘制函数。本地 `guides` 不合法时抛出契约违例错误 */
export const selectLayoutChild = (context: CompositeStructureContext, path: PropertyPath): CompositeBoundChild => {
  const child = context.selectSourceChild(path);
  const guides = localLayoutGuides(context)?.guides;
  return typeof guides === 'object' && guides.scope === 'subtree'
    ? context.provideContext(child, layoutGuideKey, guides.draw)
    : child;
};
