import type { ScenePrimitive, ShapeAnchorName } from '@retikz/core';
import {
  CenterAnchor,
  boundaryFromContour,
  contourCommands,
  contourToPathCommands,
  contourToPathPrimitive,
  filletContour,
  isDirectionalAnchor,
  pointsConnectionEnvelope,
  rect,
} from '@retikz/core';
import { localToWorld, verticesToSegments } from '@retikz/math';
import type { BoundsHalfAxes, CenteredBox, Position } from '@retikz/math';

import { RetikzExtensionError, RetikzExtensionErrorCode } from '../../errors';

/** 根据最终外接半宽与半高生成闭合多边形局部顶点的函数签名 */
type PolygonVertices = (halfWidth: number, halfHeight: number) => Array<Position>;

/** 抛出 `GeometryInvalid` 异常，用于中断非有限数值产生的外接尺寸计算 */
const invalidGeometry = (shape: string, details: Readonly<Record<string, unknown>>): never => {
  throw new RetikzExtensionError({
    code: RetikzExtensionErrorCode.GeometryInvalid,
    message: `${shape}: derived geometry must be finite.`,
    details: { ...details, shape },
  });
};

/** 校验外接半轴及全部顶点坐标均为有限数值，否则抛出 `GeometryInvalid` 异常 */
const assertFiniteGeometry = (shape: string, halfAxes: BoundsHalfAxes, vertices: ReadonlyArray<Position>): void => {
  if (
    !Number.isFinite(halfAxes.halfWidth) ||
    !Number.isFinite(halfAxes.halfHeight) ||
    vertices.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))
  ) {
    invalidGeometry(shape, halfAxes);
  }
};

/** 判断应用圆角后的多边形轮廓是否完整包含内容矩形的四个角点 */
const containsContentCorners = (
  shape: string,
  innerHalfWidth: number,
  innerHalfHeight: number,
  halfAxes: BoundsHalfAxes,
  cornerRadius: number,
  verticesFor: PolygonVertices,
): boolean => {
  const vertices = verticesFor(halfAxes.halfWidth, halfAxes.halfHeight);
  assertFiniteGeometry(shape, halfAxes, vertices);
  const segments = verticesToSegments(vertices);
  // ⚡同一次外接候选轮廓的圆角只求解一次，供 4 个内容角点共享，避免 4x filletContour 重复计算
  const fillets = filletContour(segments, cornerRadius);
  const requiredDistance = Math.hypot(innerHalfWidth, innerHalfHeight);
  if (requiredDistance === 0) return true;
  const threshold = requiredDistance - 1e-9;
  const corners: ReadonlyArray<Position> = [
    [-innerHalfWidth, -innerHalfHeight],
    [innerHalfWidth, -innerHalfHeight],
    [innerHalfWidth, innerHalfHeight],
    [-innerHalfWidth, innerHalfHeight],
  ];

  for (const corner of corners) {
    const hit = boundaryFromContour(segments, cornerRadius, [0, 0], corner, fillets);
    if (hit === undefined || Math.hypot(hit[0], hit[1]) < threshold) return false;
  }
  return true;
};

/** 将尖角外接半轴等比扩张至能完整容纳内容矩形的最小圆角外接半轴。未设正圆角或尖角尺寸已满足时原样返回，非法顶点或上界溢出时抛出 `GeometryInvalid` 异常 */
export const circumscribeRoundedPolygon = (
  shape: string,
  innerHalfWidth: number,
  innerHalfHeight: number,
  sharpHalfAxes: BoundsHalfAxes,
  cornerRadius: number | undefined,
  verticesFor: PolygonVertices,
): BoundsHalfAxes => {
  const sharpVertices = verticesFor(sharpHalfAxes.halfWidth, sharpHalfAxes.halfHeight);
  assertFiniteGeometry(shape, sharpHalfAxes, sharpVertices);
  if (cornerRadius === undefined || cornerRadius <= 0) return sharpHalfAxes;

  const atScale = (scale: number): BoundsHalfAxes => ({
    halfWidth: sharpHalfAxes.halfWidth * scale,
    halfHeight: sharpHalfAxes.halfHeight * scale,
  });
  if (containsContentCorners(shape, innerHalfWidth, innerHalfHeight, sharpHalfAxes, cornerRadius, verticesFor)) {
    return sharpHalfAxes;
  }

  let lower = 1;
  let upper = 2;

  while (
    Number.isFinite(upper) &&
    !containsContentCorners(shape, innerHalfWidth, innerHalfHeight, atScale(upper), cornerRadius, verticesFor)
  ) {
    lower = upper;
    upper *= 2;
  }

  if (!Number.isFinite(upper)) invalidGeometry(shape, { ...sharpHalfAxes, cornerRadius });

  for (let iteration = 0; iteration < 48; iteration += 1) {
    if (upper - lower <= 1e-12 * upper) break;
    const middle = lower + (upper - lower) / 2;
    if (containsContentCorners(shape, innerHalfWidth, innerHalfHeight, atScale(middle), cornerRadius, verticesFor)) {
      upper = middle;
    } else {
      lower = middle;
    }
  }

  return atScale(upper);
};

/** 将多边形局部顶点按节点包围盒与旋转变换映射到世界坐标系 */
const polygonWorldVertices = (bounds: CenteredBox, verticesFor: PolygonVertices): Array<Position> =>
  verticesFor(bounds.width / 2, bounds.height / 2).map(vertex => localToWorld(bounds, vertex));

/** 计算节点中心指向目标点的射线与多边形（含可选圆角）轮廓的交点，无交点时回退到节点中心 */
export const polygonBoundaryPoint = (
  bounds: CenteredBox,
  toward: Position,
  cornerRadius: number | undefined,
  verticesFor: PolygonVertices,
): Position => {
  const center: Position = [bounds.x, bounds.y];
  return (
    boundaryFromContour(verticesToSegments(polygonWorldVertices(bounds, verticesFor)), cornerRadius, center, toward) ??
    center
  );
};

/** 解析多边形外接矩形的标准八方向锚点。中心锚点与非标准名称返回 `undefined`，交由 Core 默认逻辑处理 */
export const polygonAnchor = (bounds: CenteredBox, name: ShapeAnchorName): Position | undefined => {
  if (name === CenterAnchor.Center) return undefined;
  return isDirectionalAnchor(name) ? rect.anchor(bounds, name) : undefined;
};

/** 根据多边形局部顶点计算指定几何类型的规则连接包络半轴 */
export const polygonConnectionEnvelope = (
  bounds: CenteredBox,
  kind: 'circle' | 'ellipse' | 'rectangle',
  verticesFor: PolygonVertices,
): BoundsHalfAxes => pointsConnectionEnvelope(verticesFor(bounds.width / 2, bounds.height / 2), kind);

/** 发射与边界求解共享同一套顶点与圆角语义的闭合多边形路径图元 */
export const emitPolygon = function* (
  bounds: CenteredBox,
  style: Parameters<typeof contourToPathPrimitive>[1],
  round: (value: number) => number,
  cornerRadius: number | undefined,
  verticesFor: PolygonVertices,
): Iterable<ScenePrimitive> {
  const commands = contourToPathCommands(
    contourCommands(verticesToSegments(polygonWorldVertices(bounds, verticesFor)), cornerRadius),
    round,
  );
  yield contourToPathPrimitive(commands, style);
};
