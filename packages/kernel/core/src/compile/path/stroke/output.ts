import type { GroupPrimitive, ScenePrimitive, Transform } from '../../../contract';
import type { CanonicalPath } from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import { calculatePathBoundsCenter, lowerPathTransforms, applyPathTransforms } from './transform';

/** path emit 最终输出包装输入 */
type InputPathPrimitiveWrapping = {
  /** 原始 IR path，用于读取 transform 与水合元数据 */
  path: CanonicalPath;
  /** 主体 primitive；无整体 transform 时 id/meta/animations 会落在这里 */
  primitive: ScenePrimitive;
  /** 主体、label、mark primitives */
  bodyPrimitives: Array<ScenePrimitive>;
  /** 以本次布局的占位点计算的宿主变换 */
  transforms: Array<Transform>;
};

/** 路径绘制进度保留在主体上，其余动画随整个宿主输出播放 */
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
  const drawing = animations.filter(track => track.property === 'pathDraw');
  const remaining = animations.filter(track => track.property !== 'pathDraw');
  if (drawing.length > 0) primitive.animations = drawing;
  if (remaining.length > 0) owner.animations = remaining;
};

/** 统一确定宿主变换与占位，空图元也不撤销已求几何 */
export const projectPathHostTransforms = (
  path: CanonicalPath,
  points: Array<IRPosition>,
  round: (value: number) => number,
) => {
  const transforms =
    points.length && (path.rotate !== undefined || path.scale !== undefined)
      ? lowerPathTransforms({
          rotate: path.rotate,
          scale: path.scale,
          center: calculatePathBoundsCenter(points),
          round,
        })
      : [];
  return { transforms, boundsPoints: transforms.length ? applyPathTransforms(points, transforms) : points };
};

/** 包装路径最终输出：`rotate`/`scale` 与标记共用宿主分组，`id`/`meta` 和整体动画归属宿主，`pathDraw` 归属主线 */
export const wrapPathPrimitiveOutput = ({
  path,
  primitive,
  bodyPrimitives,
  transforms,
}: InputPathPrimitiveWrapping) => {
  const sourcePrimitive = primitive;
  primitive = { ...primitive };
  bodyPrimitives = bodyPrimitives.map(child => (child === sourcePrimitive ? primitive : child));
  if (transforms.length > 0) {
    const group: GroupPrimitive = { type: 'group', transforms, children: bodyPrimitives };
    if (path.id !== undefined) group.id = path.id;
    if (path.meta !== undefined) group.meta = path.meta;
    assignPathAnimations(group, primitive, path.animations);

    return [group];
  }

  const owner: ScenePrimitive = path.marks?.length ? { type: 'group', children: bodyPrimitives } : primitive;
  if (path.id !== undefined) owner.id = path.id;
  if (path.meta !== undefined) owner.meta = path.meta;
  assignPathAnimations(owner, primitive, path.animations);

  return owner === primitive ? bodyPrimitives : [owner];
};
