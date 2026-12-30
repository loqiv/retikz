import type { ScenePrimitive, Transform } from '../../../contract';
import type { CanonicalPath } from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import { partitionGroupElementAnimations } from '../../_shared';
import { calculatePathBoundsCenter, lowerPathTransforms, applyPathTransforms } from './transform';

/** path emit 最终输出包装输入 */
type InputPathPrimitiveWrapping = {
  /** 原始 IR path，用于读取 transform 与水合元数据 */
  path: CanonicalPath;
  /** 主体在首位，后续独立标签、箭头和标记不承接宿主身份 */
  bodyPrimitives: Array<ScenePrimitive>;
  /** 以本次布局的占位点计算的宿主变换 */
  transforms: Array<Transform>;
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

/** 包装路径最终输出：`rotate`/`scale` 与标记共用宿主分组，`id`/`meta` 与变换/整体不透明度归属宿主，绘制与描边通道归属主线 */
export const wrapPathPrimitiveOutput = ({ path, bodyPrimitives, transforms }: InputPathPrimitiveWrapping) => {
  if (bodyPrimitives.length === 0) return bodyPrimitives;
  const sourcePrimitive = bodyPrimitives[0];
  const primitive = { ...sourcePrimitive };
  bodyPrimitives = bodyPrimitives.map(child => (child === sourcePrimitive ? primitive : child));
  const owner: ScenePrimitive =
    transforms.length > 0 || path.marks?.length
      ? { type: 'group', children: bodyPrimitives, ...(transforms.length ? { transforms } : {}) }
      : primitive;
  if (path.classes !== undefined) owner.classes = path.classes;
  if (path.id !== undefined) owner.id = path.id;
  if (path.meta !== undefined) owner.meta = path.meta;
  assignPathAnimations(owner, primitive, path.animations);

  return owner === primitive ? bodyPrimitives : [owner];
};
