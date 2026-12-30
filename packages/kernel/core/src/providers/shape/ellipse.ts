import { ellipse } from '@retikz/math';

import type { ScenePrimitive } from '../../contract';
import { defineShape } from '../../contract';
import type { EllipseShapeParams } from '../../schemas';
import { BuiltinShape, EllipseShapeParamsSchema } from '../../schemas';
import { CenterAnchor, ellipseGeometry, isDirectionalAnchor } from '../../shared';
import { buildShapePrimitiveStyle } from './style';

/** 内置椭圆节点形状定义；`circumscribe` 支持按内容盒比例外接或等轴圆形外接，`circle` 预设编译时展开为等轴椭圆 */
export const ellipseShape = defineShape<EllipseShapeParams>({
  name: BuiltinShape.Ellipse,
  paramsSchema: EllipseShapeParamsSchema,
  computeCircumscribedGeometry: (hw, hh, params) =>
    ellipse.circumscribedHalfAxes({ halfWidth: hw, halfHeight: hh }, params.circumscribe),
  computeBoundaryPoint: (r, toward) => ellipse.boundaryPoint(ellipse.inscribedInBox(r), toward),
  resolveAnchor: (r, name) => {
    if (name === CenterAnchor.Center) return undefined;
    return isDirectionalAnchor(name) ? ellipseGeometry.anchor(ellipse.inscribedInBox(r), name) : undefined;
  },
  computeEdgePoint: (r, side, t) => ellipseGeometry.edgePoint(ellipse.inscribedInBox(r), side, t),
  computeConnectionEnvelope: (r, kind) => {
    const halfWidth = r.width / 2;
    const halfHeight = r.height / 2;
    if (!(halfWidth > 0 && halfHeight > 0)) return undefined;
    if (kind === 'circle') {
      const radius = Math.max(halfWidth, halfHeight);
      return { halfWidth: radius, halfHeight: radius };
    }

    return { halfWidth, halfHeight };
  },
  *emit(r, style, round): Iterable<ScenePrimitive> {
    yield {
      type: 'ellipse',
      cx: round(r.x),
      cy: round(r.y),
      rx: round(r.width / 2),
      ry: round(r.height / 2),
      ...buildShapePrimitiveStyle(style),
    };
  },
});
