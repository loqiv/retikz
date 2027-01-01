import { RAD_TO_DEG } from '@retikz/math';

import type {
  PathArrowPlacement,
  CompiledArrowEnd,
  GroupPrimitive,
  PaintValue,
  ScenePrimitive,
  Transform,
} from '../../contract';
import { combineOpacity } from '../../resolve';

/** 箭头标记放置变换的可选覆盖项 */
export type ArrowMarkerTransformOptions = {
  /**
   * 固定旋转角度（度）或 `'auto'` 沿路径切线方向
   * @default 'auto'
   */
  rotate?: 'auto' | number;
  /**
   * 附加缩放倍率
   * @default 1
   */
  scale?: number;
  /** 可选数值舍入函数，省略时保留原精度 */
  round?: (n: number) => number;
};

/** marker 放置所需上下文 */
export type MarkerPlacementContext = {
  /** 标记的固定角度或切线定向 */
  rotate?: 'auto' | number;
  /** 标记放置缩放 */
  scale?: number;
  /** 用于将标记宽高倍率换算为场景尺寸的路径线宽 */
  strokeWidth: number;
  /** 舍入标记放置变换中的数值 */
  round: (n: number) => number;
  /** 替换标记内部继承描边色占位的 CSS 颜色 */
  contextStroke: PaintValue;
  /** 与标记自身及其绘制图元透明度相乘的宿主因子 */
  hostOpacity?: number;
};

/**
 * 计算将箭头 marker 从局部 `baseSize` 坐标系放置到路径采样点的结构化变换序列
 * @description 返回按外层到内层排列的 4 步左乘复合变换（对局部点先作用末项 `translate(-refX, -baseSize / 2)` 对齐参考点，再按 `(markerWidth * strokeWidth * scale / baseSize, markerHeight * strokeWidth * scale / baseSize)` 非等比缩放、绕原点旋转至切线或指定角度、最后平移至顶点）；调用方须保证 `spec.baseSize > 0`
 * @param spec 箭头标记的尺寸与参考点定义（`baseSize` 须为正数）
 * @param placement 路径端点的顶点位置与切线弧度
 * @param strokeWidth 宿主路径线宽，用于换算两轴缩放比例
 * @param options 可选角度覆盖、附加缩放与数值舍入配置
 * @returns 新建的 4 步结构化变换数组
 */
export const calculateArrowMarkerTransforms = (
  spec: Pick<CompiledArrowEnd, 'markerWidth' | 'markerHeight' | 'baseSize' | 'refX'>,
  placement: PathArrowPlacement,
  strokeWidth: number,
  options?: ArrowMarkerTransformOptions,
): Array<Transform> => {
  const rotate = options?.rotate;
  const scale = options?.scale ?? 1;
  const round = options?.round;
  const format = round ?? ((n: number) => n);
  const angleDeg = typeof rotate === 'number' ? rotate : placement.angle * RAD_TO_DEG;
  const scaleX = (spec.markerWidth * strokeWidth * scale) / spec.baseSize;
  const scaleY = (spec.markerHeight * strokeWidth * scale) / spec.baseSize;
  const refY = spec.baseSize / 2;

  return [
    { kind: 'translate', x: format(placement.vertex[0]), y: format(placement.vertex[1]) },
    { kind: 'rotate', degrees: format(angleDeg) },
    { kind: 'scale', x: format(scaleX), y: format(scaleY) },
    { kind: 'translate', x: format(-spec.refX), y: format(-refY) },
  ];
};

/** 端点箭头有自己的绘制上下文，只隔离变换，不替换描边色或叠加宿主透明度。 */
const cloneMarkerTransforms = (primitive: ScenePrimitive): ScenePrimitive => {
  if (primitive.type === 'group') {
    const group = { ...primitive, children: primitive.children.map(cloneMarkerTransforms) };
    if (group.transforms) group.transforms = group.transforms.map(transform => ({ ...transform }));
    return group;
  }
  if (primitive.type === 'path' && (primitive.arrowStart || primitive.arrowEnd)) {
    const path = { ...primitive };
    if (path.arrowStart) path.arrowStart = cloneArrowMarker(path.arrowStart);
    if (path.arrowEnd) path.arrowEnd = cloneArrowMarker(path.arrowEnd);
    return path;
  }
  return primitive;
};

const cloneArrowMarker = (arrow: CompiledArrowEnd): CompiledArrowEnd => ({
  ...arrow,
  marker: arrow.marker.map(cloneMarkerTransforms),
});

/** 保留标记结构，递归解析宿主描边色并将透明度因子应用到绘制图元 */
export const materializeMarkerPrimitive = (
  primitive: ScenePrimitive,
  contextStroke: PaintValue,
  hostOpacity?: number,
): ScenePrimitive => {
  // 一次排除宿主标识，后续仅更新新副本
  const { id: _id, meta: _meta, ...content } = primitive;
  if (content.type === 'group') {
    if (content.transforms) content.transforms = content.transforms.map(transform => ({ ...transform }));
    content.children = content.children.map(c => materializeMarkerPrimitive(c, contextStroke, hostOpacity));
    return content;
  }

  const opacity = combineOpacity(content.opacity, hostOpacity);
  if (opacity !== undefined) content.opacity = opacity;
  if (content.type === 'text') return content;
  if (content.type === 'path') {
    if (content.arrowStart) content.arrowStart = cloneArrowMarker(content.arrowStart);
    if (content.arrowEnd) content.arrowEnd = cloneArrowMarker(content.arrowEnd);
  }

  if (typeof content.fill === 'object' && content.fill.kind === 'contextStroke') content.fill = contextStroke;
  if (typeof content.stroke === 'object' && content.stroke.kind === 'contextStroke') content.stroke = contextStroke;
  return content;
};

/** 将已物化的局部 `baseSize` 坐标系箭头 marker（参考点 `(refX, baseSize / 2)`、尖端朝 `+x`）按路径切线定向放到采样点 */
export const buildMarkerGroup = (
  spec: CompiledArrowEnd,
  placement: PathArrowPlacement,
  context: MarkerPlacementContext,
): GroupPrimitive => {
  const { strokeWidth, round, contextStroke, rotate, scale, hostOpacity } = context;
  const transforms = calculateArrowMarkerTransforms(spec, placement, strokeWidth, { rotate, scale, round });

  return {
    type: 'group',
    transforms,
    children: spec.marker.map(p =>
      materializeMarkerPrimitive(p, contextStroke, combineOpacity(spec.opacity, hostOpacity)),
    ),
  };
};
