import { boundsOf, centerOfBounds } from '@retikz/math';

import type { ScenePrimitive, Transform } from '../../contract';
import type { CanonicalPath } from '../../resolve';
import type { IRPathScale, IRPosition } from '../../schemas';
import { applyTransformChain, partitionGroupElementAnimations } from '../_shared';

/** path rotate / scale transform 构造输入 */
type InputPathTransforms = Readonly<{
  /** 绕路径包围盒中心旋转的角度，单位为度；未指定时不生成旋转 */
  rotate: number | undefined;
  /** 绕路径包围盒中心应用的统一或分轴缩放 */
  scale: IRPathScale | undefined;
  /** 旋转和缩放共用的路径包围盒中心 */
  center: IRPosition;
  /** 统一变换中心与平移量的数值精度 */
  round: (n: number) => number;
}>;

/** path emit 最终输出包装输入 */
type InputPathPrimitiveWrapping = Readonly<{
  /** 原始 IR path，用于读取 transform 与水合元数据 */
  path: CanonicalPath;
  /** 主体在首位，后续独立标签、箭头和标记不承接宿主身份 */
  bodyPrimitives: Array<ScenePrimitive>;
  /** 以本次布局的占位点计算的宿主变换 */
  transforms: Array<Transform>;
}>;

/** 把 path 的 rotate / scale 编译为绕 bbox 中心的 transforms */
const lowerPathTransforms = ({ rotate, scale, center, round }: InputPathTransforms): Array<Transform> => {
  const out: Array<Transform> = [];
  if (rotate !== undefined) {
    out.push({ kind: 'rotate', degrees: rotate, cx: round(center[0]), cy: round(center[1]) });
  }

  if (scale !== undefined) {
    const sx = typeof scale === 'number' ? scale : scale.x;
    const sy = typeof scale === 'number' ? undefined : scale.y;

    // 绕 bbox center 缩放：translate(center) ∘ scale ∘ translate(-center)
    const scaleT: Transform = { kind: 'scale', x: sx };
    if (sy !== undefined) scaleT.y = sy;
    out.push({ kind: 'translate', x: round(center[0]), y: round(center[1]) }, scaleT, {
      kind: 'translate',
      x: round(-center[0]),
      y: round(-center[1]),
    });
  }

  return out;
};

/** 绘制通道保留在主体路径图元上，变换与整体不透明度随外层宿主分组播放 */
const assignPathAnimations = (
  owner: ScenePrimitive,
  primitive: ScenePrimitive,
  animations: CanonicalPath['animations'],
): void => {
  if (animations === undefined) return;
  if (owner === primitive) {
    owner.animations = animations;
    return;
  }
  const { group, primitive: drawing } = partitionGroupElementAnimations(animations);
  if (drawing.length > 0) primitive.animations = drawing;
  if (group.length > 0) owner.animations = group;
};

/** 统一确定宿主变换与占位，空图元也不撤销已求几何 */
export const projectPathTransforms = (
  path: CanonicalPath,
  points: Array<IRPosition>,
  round: (value: number) => number,
): { transforms: Array<Transform>; boundsPoints: Array<IRPosition> } => {
  if (!points.length || (path.rotate === undefined && path.scale === undefined)) {
    return { transforms: [], boundsPoints: points };
  }
  const bounds = boundsOf(points);
  const center: IRPosition = bounds === undefined ? [Number.NaN, Number.NaN] : centerOfBounds(bounds);
  const transforms = lowerPathTransforms({ rotate: path.rotate, scale: path.scale, center, round });
  return {
    transforms,
    boundsPoints: transforms.length ? points.map(point => applyTransformChain(point, transforms)) : points,
  };
};

/** 包装路径最终输出：`rotate`/`scale` 与标记共用宿主分组，`id`/`meta` 与变换/整体不透明度归属宿主，绘制与描边通道归属主线 */
export const wrapPathPrimitiveOutput = ({
  path,
  bodyPrimitives,
  transforms,
}: InputPathPrimitiveWrapping): Array<ScenePrimitive> => {
  const needsGroup = transforms.length > 0 || Boolean(path.marks?.length);
  const hasHostMetadata =
    path.classes !== undefined || path.id !== undefined || path.meta !== undefined || path.animations !== undefined;
  if (!needsGroup && !hasHostMetadata) return bodyPrimitives;

  const primitive = { ...bodyPrimitives[0] };
  const wrappedPrimitives = [primitive, ...bodyPrimitives.slice(1)];
  const owner: ScenePrimitive = needsGroup
    ? { type: 'group', children: wrappedPrimitives, ...(transforms.length ? { transforms } : {}) }
    : primitive;
  if (path.classes !== undefined) owner.classes = path.classes;
  if (path.id !== undefined) owner.id = path.id;
  if (path.meta !== undefined) owner.meta = path.meta;
  assignPathAnimations(owner, primitive, path.animations);

  return owner === primitive ? wrappedPrimitives : [owner];
};
