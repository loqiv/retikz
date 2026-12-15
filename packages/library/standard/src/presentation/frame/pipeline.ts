import type {
  IRChild,
  CompositeCompileChild,
  CompositeCompileScopeProperties,
  CompositeEvaluationResult,
  IRNode,
  IRPath,
  LayoutChildResult,
  CompositeCompileContext,
} from '@retikz/core';
import { naturalLayoutProposal } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';
import { requireLayoutProbe } from '@retikz/layout';
import { mergeBoundsRects } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';

import { translateBounds } from '../../_shared';
import type { CanonicalFrame } from './resolve';
import { resolveFrame } from './resolve';
import { FrameHeaderDirection } from './schema';
import type { IRFrame, IRFrameDescription, IRFrameTitle } from './schema';

type InputFrameHeader = IRFrameTitle | IRFrameDescription;

type FrameHeaderOptions = {
  font: NonNullable<NonNullable<IRNode['style']>['font']>;
  opacity?: number;
};

type PlacedFrameChild = Readonly<{
  result: LayoutChildResult;
  bounds: BoundsRect;
  replay: CompositeCompileChild;
}>;

/**
 * 将画框主标题或辅助说明配置组装为可用于布局测量的无边框核心 `Node`
 * @description 默认移除描边、填充与内边距并应用传入的字号或透明度预设，同时保留作者显式指定的样式覆盖
 * @param header 主标题或辅助说明的输入配置
 * @param options 标题角色的默认字体与可选透明度
 * @returns 位于坐标原点、可独立参与布局测量的核心 `Node`
 */
const frameHeaderNodeOf = (header: InputFrameHeader, options: FrameHeaderOptions): IRNode => {
  const { text, style, layout, ...nodeFields } = header;
  return {
    type: 'node',
    shape: 'rectangle',
    zIndex: 1,
    ...mergeDefinedProperties([nodeFields]),
    text,
    position: [0, 0],
    style: {
      stroke: 'none',
      fill: 'none',
      ...(options.opacity === undefined ? {} : { opacity: options.opacity }),
      ...mergeDefinedProperties([style]),
      font: mergeDefinedProperties([options.font, style?.font]),
    },
    layout: { padding: 0, ...mergeDefinedProperties([layout]) },
  };
};

/**
 * 将已测量的子图元按指定角点对齐到目标坐标，并生成带平移变换的复用句柄
 * @param context 复合图元编译上下文
 * @param result 子图元的布局测量结果
 * @param target 锚点要对齐到的目标坐标
 * @param anchor 对齐所用的子图元角点（左上角或左下角）
 * @returns 包含平移后包围盒与复用子图元记录的放置结果
 */
const placeChild = (
  context: CompositeCompileContext,
  result: LayoutChildResult,
  target: Readonly<{ x: number; y: number }>,
  anchor: 'top-left' | 'bottom-left',
): PlacedFrameChild => {
  const sourceX = result.allocationBounds.x;
  const sourceY =
    anchor === 'top-left' ? result.allocationBounds.y : result.allocationBounds.y + result.allocationBounds.height;
  const translation = { x: target.x - sourceX, y: target.y - sourceY };

  return {
    result,
    bounds: translateBounds(result.allocationBounds, translation),
    replay: context.replay(result, {
      transforms: [{ kind: 'translate', x: translation.x, y: translation.y }],
    }),
  };
};

/**
 * 从规范化画框配置中剥离画框专属字段，提取透传给最外层 `Scope` 的核心作用域属性
 * @param frame 规范化后的画框配置
 * @returns 仅包含核心作用域属性的对象
 */
const authoredScopePropsOf = (frame: CanonicalFrame): CompositeCompileScopeProperties => {
  const {
    namespace: _namespace,
    type: _type,
    border: _border,
    padding: _padding,
    gap: _gap,
    headerDirection: _headerDirection,
    title: _title,
    description: _description,
    children: _children,
    ...scopeProps
  } = frame;
  void _namespace;
  void _type;
  void _border;
  void _padding;
  void _gap;
  void _headerDirection;
  void _title;
  void _description;
  void _children;

  return scopeProps;
};

/**
 * 测量并排布画框的正文、主标题与辅助说明，并生成包裹全部内容的矩形边框作用域
 * @description 先在当前作用域下分别测量正文与可选标题区的自然尺寸，再按 `headerDirection` 与 `gap` 将标题区排布在正文上方，
 * 合并三者包围盒并向外扩展 `padding` 作为最终边界与边框矩形尺寸
 * @param sourceFrame 持久化的画框复合图元输入
 * @param context 核心复合图元编译上下文，用于作用域派生、子图元测量与测量结果复用
 * @returns 包含最外层画框 `Scope` 及其最终分配包围盒的编译结果
 */
export const compileFrame = (sourceFrame: IRFrame, context: CompositeCompileContext): CompositeEvaluationResult => {
  const frame = resolveFrame(sourceFrame);
  const scoped = context.withScope(frame);
  const measure = (child: IRChild) => requireLayoutProbe(scoped, child, naturalLayoutProposal);
  const bodyResult = measure({
    type: 'scope',
    localNamespace: false,
    boundingShape: 'rectangle',
    zIndex: 0,
    children: frame.children,
  });
  const bodyBounds = bodyResult.allocationBounds;

  const titleResult =
    frame.title === undefined
      ? undefined
      : measure(frameHeaderNodeOf(frame.title, { font: { size: 'sm', weight: 600 } }));
  const descriptionResult =
    frame.description === undefined
      ? undefined
      : measure(frameHeaderNodeOf(frame.description, { font: { size: 'xs' }, opacity: 0.7 }));

  const contentTop = { x: bodyBounds.x, y: bodyBounds.y - frame.gap };
  const isContribution = context.evaluation.kind === 'contribution';

  if (isContribution) {
    const placedBoundsOf = (result: LayoutChildResult, target: Readonly<{ x: number; y: number }>): BoundsRect =>
      translateBounds(result.allocationBounds, {
        x: target.x - result.allocationBounds.x,
        y: target.y - (result.allocationBounds.y + result.allocationBounds.height),
      });
    let titleBounds: BoundsRect | undefined;
    let descriptionBounds: BoundsRect | undefined;
    if (frame.headerDirection === FrameHeaderDirection.Horizontal) {
      if (titleResult !== undefined) titleBounds = placedBoundsOf(titleResult, contentTop);
      if (descriptionResult !== undefined) {
        descriptionBounds = placedBoundsOf(
          descriptionResult,
          titleBounds === undefined
            ? contentTop
            : { x: titleBounds.x + titleBounds.width + frame.gap, y: titleBounds.y + titleBounds.height },
        );
      }
    } else {
      if (descriptionResult !== undefined) descriptionBounds = placedBoundsOf(descriptionResult, contentTop);
      if (titleResult !== undefined) {
        titleBounds = placedBoundsOf(
          titleResult,
          descriptionBounds === undefined ? contentTop : { x: descriptionBounds.x, y: descriptionBounds.y - frame.gap },
        );
      }
    }
    const contentBounds = mergeBoundsRects(bodyBounds, titleBounds, descriptionBounds) ?? bodyBounds;
    const insets = frame.padding;
    const width = contentBounds.width + insets.left + insets.right;
    const height = contentBounds.height + insets.top + insets.bottom;
    const { axis } = context.evaluation;
    return {
      kind: 'contribution',
      contribution:
        axis === 'x' ? { axis: 'x', width } : axis === 'y' ? { axis: 'y', height } : { axis: 'both', width, height },
    };
  }

  const body = {
    result: bodyResult,
    bounds: bodyBounds,
    replay: context.replay(bodyResult),
  } satisfies PlacedFrameChild;
  let title: PlacedFrameChild | undefined;
  let description: PlacedFrameChild | undefined;

  if (frame.headerDirection === FrameHeaderDirection.Horizontal) {
    if (titleResult !== undefined) title = placeChild(context, titleResult, contentTop, 'bottom-left');
    if (descriptionResult !== undefined) {
      description = placeChild(
        context,
        descriptionResult,
        title === undefined
          ? contentTop
          : { x: title.bounds.x + title.bounds.width + frame.gap, y: title.bounds.y + title.bounds.height },
        'bottom-left',
      );
    }
  } else {
    if (descriptionResult !== undefined)
      description = placeChild(context, descriptionResult, contentTop, 'bottom-left');
    if (titleResult !== undefined) {
      title = placeChild(
        context,
        titleResult,
        description === undefined ? contentTop : { x: description.bounds.x, y: description.bounds.y - frame.gap },
        'bottom-left',
      );
    }
  }

  const contentBounds = mergeBoundsRects(body.bounds, title?.bounds, description?.bounds) ?? body.bounds;
  const insets = frame.padding;
  const allocationBounds = {
    x: contentBounds.x - insets.left,
    y: contentBounds.y - insets.top,
    width: contentBounds.width + insets.left + insets.right,
    height: contentBounds.height + insets.top + insets.bottom,
  };

  const { zIndex: borderZIndex, ...borderStyle } = frame.border.style;
  const border: IRPath = {
    style: borderStyle,
    type: 'path',
    zIndex: borderZIndex ?? -1,
    children: [
      {
        type: 'step',
        kind: 'rectangle',
        from: [allocationBounds.x, allocationBounds.y],
        to: [allocationBounds.x + allocationBounds.width, allocationBounds.y + allocationBounds.height],
        ...(frame.border.cornerRadius !== undefined ? { cornerRadius: frame.border.cornerRadius } : {}),
      },
    ],
  };

  const root = context.createScope(authoredScopePropsOf(frame), [
    border,
    body.replay,
    ...(title === undefined ? [] : [title.replay]),
    ...(description === undefined ? [] : [description.replay]),
  ]);

  return { children: [root], allocationBounds };
};
