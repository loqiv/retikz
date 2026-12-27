import type { CenteredBox, ContourSegment, Position } from '@retikz/math';
import { DEFAULT_EPSILON, localToWorld, verticesToSegments, worldToLocal } from '@retikz/math';

import type { ScenePrimitive } from '../../contract';
import { defineShape } from '../../contract';
import type { RectangleShapeParams } from '../../schemas';
import { BuiltinShape, RectangleShapeParamsSchema } from '../../schemas';
import { CenterAnchor, boundaryFromContour, boundsConnectionEnvelope, isDirectionalAnchor, rect } from '../../shared';
import { rectPrimitiveStyle } from './style';

/** 按顺时针顺序（左上、右上、右下、左下）计算矩形四个角的世界坐标 */
const rectVertices = (bounds: CenteredBox): Array<Position> => {
  const halfW = bounds.width / 2;
  const halfH = bounds.height / 2;

  return [
    localToWorld(bounds, [-halfW, -halfH]),
    localToWorld(bounds, [halfW, -halfH]),
    localToWorld(bounds, [halfW, halfH]),
    localToWorld(bounds, [-halfW, halfH]),
  ];
};

/**
 * 内置矩形节点形状定义
 * @description 方位锚点与边取点使用矩形几何，`cornerRadius` 同时影响圆角渲染与射线边界求交；节点缩放时仅按几何均值缩放 `cornerRadius`
 */
export const rectangleShape = defineShape<RectangleShapeParams>({
  name: BuiltinShape.Rectangle,
  paramsSchema: RectangleShapeParamsSchema,
  computeCircumscribedGeometry: (hw, hh) => ({ halfWidth: hw, halfHeight: hh }),
  computeBoundaryPoint: (bounds: CenteredBox, toward: Position, params): Position => {
    const halfWidth = bounds.width / 2;
    const halfHeight = bounds.height / 2;
    if (halfWidth > DEFAULT_EPSILON && halfHeight > DEFAULT_EPSILON) {
      const localToward = worldToLocal(bounds, toward);
      // 只有两个分量都足够小时才需要精算到中心的距离
      if (Math.abs(localToward[0]) < 1e-12 && Math.abs(localToward[1]) < 1e-12 && Math.hypot(...localToward) < 1e-12)
        return [bounds.x, bounds.y];
      // 先按局部坐标最大分量归一化，避免超大坐标除以极小半轴产生 Infinity/NaN
      const maxLocal = Math.max(Math.abs(localToward[0]), Math.abs(localToward[1]));
      const normX = localToward[0] / maxLocal;
      const normY = localToward[1] / maxLocal;
      const directionX = normX / halfWidth;
      const directionY = normY / halfHeight;
      const absoluteX = Math.abs(directionX);
      const absoluteY = Math.abs(directionY);
      // ⚡单位矩形中最大绝对分量为 1 的方向已在边界上，不再与命中边重复求交
      const verticalEdge = absoluteX > absoluteY;
      const scale = verticalEdge ? absoluteX : absoluteY;
      const unitX = directionX / scale;
      const unitY = directionY / scale;
      if (Number.isFinite(unitX) && Number.isFinite(unitY)) {
        const localHit: Position = [unitX * halfWidth, unitY * halfHeight];
        const radius = params.cornerRadius ?? 0;
        if (radius === 0) return localToWorld(bounds, localHit);
        const cornerDistance = verticalEdge ? halfHeight - Math.abs(localHit[1]) : halfWidth - Math.abs(localHit[0]);
        if (cornerDistance > radius) return localToWorld(bounds, localHit);
      }
    }

    const verts = rectVertices(bounds);
    const segments: Array<ContourSegment> = verticesToSegments(verts);
    const center: Position = [bounds.x, bounds.y];
    const hit = boundaryFromContour(segments, params.cornerRadius, center, toward);

    return hit ?? center;
  },
  resolveAnchor: (r, name) => {
    if (name === CenterAnchor.Center) return undefined;
    return isDirectionalAnchor(name) ? rect.anchor(r, name) : undefined;
  },
  computeEdgePoint: (r, side, t) => rect.edgePoint(r, side, t),
  computeConnectionEnvelope: boundsConnectionEnvelope,
  *emit(r, style, round, params): Iterable<ScenePrimitive> {
    const halfW = r.width / 2;
    const halfH = r.height / 2;

    // 节点解析阶段已将顶层 cornerRadius 合并到 params 中，这里直接读取以保持与边界求交一致
    const cornerRadius = params.cornerRadius === undefined ? undefined : Math.min(params.cornerRadius, halfW, halfH);
    yield {
      type: 'rect',
      x: round(r.x - halfW),
      y: round(r.y - halfH),
      width: round(r.width),
      height: round(r.height),
      ...rectPrimitiveStyle(style, cornerRadius !== undefined ? round(cornerRadius) : undefined),
    };
  },
  scaleParams: (params, sx: number, sy: number) => {
    if (params.cornerRadius === undefined) return params;
    const scale = sx === sy ? sx : Number.isFinite(sx * sy) ? Math.sqrt(sx * sy) : Math.sqrt(sx) * Math.sqrt(sy);
    return { ...params, cornerRadius: params.cornerRadius * scale };
  },
});
