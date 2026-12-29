import { AnimationProperty, calculateArrowMarkerTransforms, getPathArrowPlacement } from '@retikz/core';
import type {
  CanonicalAnimationTrack,
  CompiledArrowEnd,
  PaintValue,
  PathPrimitive,
  ScenePrimitive,
} from '@retikz/core';

import { evaluateTrack, isAutoplayTrigger } from '../../../_animation';
import type { SvgAttrs, SvgNode } from '../_shared';
import { buildTransform } from './transform';

type ColorAnimationTrack = Extract<
  CanonicalAnimationTrack,
  { property: typeof AnimationProperty.Fill | typeof AnimationProperty.Stroke }
>;

/** 路径端头箭头构建配置 */
type PathArrowBuildOptions = {
  /** 外层资源上下文继承的描边值 */
  contextStroke?: PaintValue;
  /** 是否启用实时动画投影 */
  animate: boolean;
  /** 是否处于独立静态输出模式；开启后仅向箭头投影自动播放描边轨道，避免交互轨道产生重复告警 */
  isStatic?: boolean;
  /** 静态截帧时刻（毫秒）；指定后优先按该时刻求值描边颜色与线宽 */
  snapshotAt?: number;
  /** 将标头内单个子图元构建为 SVG 节点的回调 */
  buildMarkerNode: (child: ScenePrimitive, stroke: PaintValue) => SvgNode;
};

const syncArrowAnimations = (
  child: ScenePrimitive,
  liveStrokeTracks: ReadonlyArray<ColorAnimationTrack>,
): ScenePrimitive => {
  if (child.type === 'group') {
    return { ...child, children: child.children.map(item => syncArrowAnimations(item, liveStrokeTracks)) };
  }
  if (child.type === 'text') return child;
  const inherited: Array<CanonicalAnimationTrack> = [];
  if (typeof child.fill === 'object' && child.fill.kind === 'contextStroke') {
    for (const track of liveStrokeTracks) {
      inherited.push({ ...track, property: AnimationProperty.Fill });
    }
  }
  if (typeof child.stroke === 'object' && child.stroke.kind === 'contextStroke') {
    inherited.push(...liveStrokeTracks);
  }
  if (inherited.length === 0) return child;
  return { ...child, animations: [...(child.animations ?? []), ...inherited] };
};

const buildSingleArrowNode = (
  primitive: PathPrimitive,
  spec: CompiledArrowEnd,
  end: 'start' | 'end',
  effectiveStrokeWidth: number,
  effectiveStroke: PaintValue,
  liveStrokeTracks: ReadonlyArray<ColorAnimationTrack> | undefined,
  buildMarkerNode: PathArrowBuildOptions['buildMarkerNode'],
): SvgNode | undefined => {
  const placement = getPathArrowPlacement(primitive.commands, end);
  if (!placement) return undefined;

  // ⚡条件直写 attrs 替代 compactSvgAttrs，并在无实时描边动画时跳过 syncArrowAnimations 与 marker.map 闭包
  const attrs: SvgAttrs = {};
  const transform = buildTransform(calculateArrowMarkerTransforms(spec, placement, effectiveStrokeWidth));
  if (transform !== undefined) attrs.transform = transform;
  if (spec.opacity !== undefined && spec.opacity !== 1) attrs.opacity = spec.opacity;

  const marker = spec.marker;
  const markerChildren: Array<SvgNode> = new Array<SvgNode>(marker.length);
  for (let index = 0; index < marker.length; index++) {
    const child = marker[index];
    markerChildren[index] = buildMarkerNode(
      liveStrokeTracks !== undefined ? syncArrowAnimations(child, liveStrokeTracks) : child,
      effectiveStroke,
    );
  }

  return {
    tag: 'g',
    attrs,
    children: markerChildren,
  };
};

/** 为带端头箭头的路径构建箭头描述节点，并同步静态截帧或实时描边动画到使用 `contextStroke` 的标头图元 */
export const buildPathArrowNodes = (primitive: PathPrimitive, options: PathArrowBuildOptions): Array<SvgNode> => {
  const children: Array<SvgNode> = [];
  let effectiveStrokeWidth = primitive.strokeWidth ?? 1;
  let effectiveStroke: PaintValue | undefined =
    typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke'
      ? options.contextStroke
      : primitive.stroke;

  // 静态截帧时与 Canvas 一致：先求值路径的 stroke / strokeWidth 轨道，使箭头颜色与缩放同步
  if (options.snapshotAt !== undefined && primitive.animations?.length) {
    for (const track of primitive.animations) {
      if (!isAutoplayTrigger(track)) continue;
      if (track.property !== AnimationProperty.Stroke && track.property !== AnimationProperty.StrokeWidth) continue;
      const evaluated = evaluateTrack(track, options.snapshotAt);
      if (!evaluated) continue;
      if (track.property === AnimationProperty.Stroke) effectiveStroke = String(evaluated.value);
      else effectiveStrokeWidth = Number(evaluated.value);
    }
  }

  // 与 Canvas 一致：线宽非正时箭头缩放退化为零或倒置，直接省略箭头绘制
  if (!(effectiveStrokeWidth > 0)) return children;

  // 实时动画时将路径的 stroke 动画同步投影到使用 contextStroke 的箭头图元；静态模式仅投影自动播放轨道
  let liveStrokeTracks: Array<ColorAnimationTrack> | undefined;
  if (options.snapshotAt === undefined && options.animate && primitive.animations?.length) {
    const filtered = primitive.animations.filter(
      (track): track is ColorAnimationTrack =>
        track.property === AnimationProperty.Stroke && (!options.isStatic || isAutoplayTrigger(track)),
    );
    if (filtered.length > 0) liveStrokeTracks = filtered;
  }

  const resolvedStroke = effectiveStroke ?? 'none';
  if (primitive.arrowStart !== undefined) {
    const node = buildSingleArrowNode(
      primitive,
      primitive.arrowStart,
      'start',
      effectiveStrokeWidth,
      resolvedStroke,
      liveStrokeTracks,
      options.buildMarkerNode,
    );
    if (node !== undefined) children.push(node);
  }
  if (primitive.arrowEnd !== undefined) {
    const node = buildSingleArrowNode(
      primitive,
      primitive.arrowEnd,
      'end',
      effectiveStrokeWidth,
      resolvedStroke,
      liveStrokeTracks,
      options.buildMarkerNode,
    );
    if (node !== undefined) children.push(node);
  }
  return children;
};
