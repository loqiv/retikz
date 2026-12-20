import type { BoundsInsets, CenteredBox } from '@retikz/math';

import type { Transform } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRPosition } from '../../schemas';
import { applyScopeTransform, applyTransformChain, composeScopeTransform, inverseTransformChain } from '../_shared';
import type { ComposedScopeTransform } from '../_shared';
import type { CompiledBoundaryGeometry } from './types';

/** 按 rect 局部坐标系四边外扩，非对称外扩会移动外边界中心 */
export const calculateExpandedBoundaryRect = (rect: CenteredBox, margin: BoundsInsets): CenteredBox => {
  const isZeroInsets = (insets: BoundsInsets): boolean =>
    insets.top === 0 && insets.right === 0 && insets.bottom === 0 && insets.left === 0;

  if (isZeroInsets(margin)) return rect;

  const dx = (margin.right - margin.left) / 2;
  const dy = (margin.bottom - margin.top) / 2;
  const rotation = rect.rotate ?? 0;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);

  return {
    x: rect.x + dx * cos - dy * sin,
    y: rect.y + dx * sin + dy * cos,
    width: rect.width + margin.left + margin.right,
    height: rect.height + margin.top + margin.bottom,
    rotate: rect.rotate,
  };
};

/** 为可逆变换链构造等价逆变换链，零缩放轴时抛出非可逆错误 */
const invertTransformChain = (chain: ReadonlyArray<Transform>): Array<Transform> => {
  const inverted: Array<Transform> = [];
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const t = chain[index];
    switch (t.kind) {
      case 'translate':
        inverted.push({ kind: 'translate', x: -t.x, y: -t.y });
        break;
      case 'rotate':
        inverted.push({
          kind: 'rotate',
          degrees: -t.degrees,
          ...(t.cx === undefined ? {} : { cx: t.cx }),
          ...(t.cy === undefined ? {} : { cy: t.cy }),
        });
        break;
      case 'scale': {
        const sy = t.y ?? t.x;
        if (t.x === 0 || sy === 0) {
          throw new RetikzCoreError(RetikzCoreErrorCode.Compile, 'non-invertible scope transform');
        }
        inverted.push({ kind: 'scale', x: 1 / t.x, ...(t.y === undefined ? {} : { y: 1 / sy }) });
        break;
      }
    }
  }
  return inverted;
};

/** 依据完整仿射变换计算投影后的局部基向量尺度、朝向与外扩 */
const projectGeometryBox = (
  baseRect: CenteredBox,
  baseMargin: BoundsInsets,
  combined: ComposedScopeTransform,
): { rect: CenteredBox; margin: BoundsInsets } => {
  const [x, y] = applyScopeTransform([baseRect.x, baseRect.y], combined);
  const baseRotation = baseRect.rotate ?? 0;
  const cos = Math.cos(baseRotation);
  const sin = Math.sin(baseRotation);
  let ux0: number;
  let ux1: number;
  let uy0: number;
  let uy1: number;
  if (combined.canApplyForwardMatrix) {
    const [a, b, c, d] = combined.forward;
    ux0 = a * cos + c * sin;
    ux1 = b * cos + d * sin;
    uy0 = -a * sin + c * cos;
    uy1 = -b * sin + d * cos;
  } else {
    const px = applyScopeTransform([baseRect.x + cos, baseRect.y + sin], combined);
    const py = applyScopeTransform([baseRect.x - sin, baseRect.y + cos], combined);
    ux0 = px[0] - x;
    ux1 = px[1] - y;
    uy0 = py[0] - x;
    uy1 = py[1] - y;
  }
  const scaleX = Math.hypot(ux0, ux1);
  const scaleY = Math.hypot(uy0, uy1);
  const rotate = scaleX === 0 ? baseRotation : Math.atan2(ux1, ux0);

  return {
    rect: {
      ...baseRect,
      x,
      y,
      rotate,
      width: baseRect.width * scaleX,
      height: baseRect.height * scaleY,
    },
    margin: {
      top: baseMargin.top * scaleY,
      right: baseMargin.right * scaleX,
      bottom: baseMargin.bottom * scaleY,
      left: baseMargin.left * scaleX,
    },
  };
};

/** 判断复合变换是否为纯平移（不改变宽高、旋转与边距，可直接平移矩形避免建立 projected 帧） */
const isPureTranslationTransform = (transform: ComposedScopeTransform): boolean => {
  if (!transform.canApplyForwardMatrix) return false;
  const [a, b, c, d] = transform.forward;
  return a === 1 && b === 0 && c === 0 && d === 1;
};

/** 使用完整仿射变换投影布局，并保留局部几何与累积变换以供精确锚点及边界查询 */
export const projectLayoutWithTransform = <
  TGeometry extends CompiledBoundaryGeometry & { geometry: { contentCenter?: IRPosition } },
>(
  layout: TGeometry,
  transform: ComposedScopeTransform,
): TGeometry => {
  // ⚡无变换时直接保留原对象引用，避免克隆布局并维持 BoundaryStore WeakMap 缓存身份
  if (transform.chain.length === 0) return layout;
  const prior = layout.geometry.projected;
  // ⚡纯平移不改变局部尺寸、旋转与边距，直接平移 rect 与 contentCenter，保留下游零分配标量路径
  if (prior === undefined && isPureTranslationTransform(transform)) {
    const dx = transform.forward[4];
    const dy = transform.forward[5];
    const { rect, contentCenter } = layout.geometry;
    return {
      ...layout,
      geometry: {
        ...layout.geometry,
        rect: { ...rect, x: rect.x + dx, y: rect.y + dy },
        ...(contentCenter === undefined ? {} : { contentCenter: [contentCenter[0] + dx, contentCenter[1] + dy] }),
      },
    };
  }
  const baseRect = prior?.rect ?? layout.geometry.rect;
  const baseMargin = prior?.margin ?? layout.geometry.margin;
  const combined = prior ? composeScopeTransform(prior.transform.chain, transform) : transform;
  const { rect, margin } = projectGeometryBox(baseRect, baseMargin, combined);

  return {
    ...layout,
    geometry: {
      ...layout.geometry,
      ...(layout.geometry.contentCenter === undefined
        ? {}
        : {
            contentCenter: applyScopeTransform(layout.geometry.contentCenter, transform),
          }),
      rect,
      margin,
      projected: { rect: baseRect, margin: baseMargin, transform: combined },
    },
  };
};

/** 将已按 parent ancestor chain 发布的 layout 投影并返回新布局，保留精确仿射复合顺序 */
export const projectPublishedCompileLayout = <
  TGeometry extends CompiledBoundaryGeometry & { geometry: { contentCenter?: IRPosition } },
>(
  layout: TGeometry,
  parentChain: ReadonlyArray<Transform>,
  ownChain: ReadonlyArray<Transform>,
): TGeometry => {
  if (ownChain.length === 0) return layout;

  const prior = layout.geometry.projected;
  const ownComposed = composeScopeTransform(ownChain);
  if (prior === undefined && parentChain.length === 0 && isPureTranslationTransform(ownComposed)) {
    return projectLayoutWithTransform(layout, ownComposed);
  }

  const baseRect = prior?.rect ?? layout.geometry.rect;
  const baseMargin = prior?.margin ?? layout.geometry.margin;
  const innerChain = prior?.transform.chain ?? [];

  let combined: ComposedScopeTransform;
  if (parentChain.length === 0) {
    combined = composeScopeTransform(innerChain, ownComposed);
  } else {
    const parentPrefixMatches =
      innerChain.length >= parentChain.length && parentChain.every((item, index) => innerChain[index] === item);
    const parentComposed = composeScopeTransform(parentChain);
    const parentAndOwn = composeScopeTransform(ownChain, parentComposed);
    combined = parentPrefixMatches
      ? composeScopeTransform(innerChain.slice(parentChain.length), parentAndOwn)
      : composeScopeTransform([...invertTransformChain(parentChain), ...innerChain], parentAndOwn);
  }

  const { rect, margin } = projectGeometryBox(baseRect, baseMargin, combined);
  const projectAcrossParent = (point: IRPosition): IRPosition => {
    const parentPoint = parentChain.length === 0 ? point : inverseTransformChain(point, parentChain);
    const transformedParent = applyTransformChain(parentPoint, ownChain);
    return parentChain.length === 0 ? transformedParent : applyTransformChain(transformedParent, parentChain);
  };

  return {
    ...layout,
    geometry: {
      ...layout.geometry,
      rect,
      margin,
      projected: { rect: baseRect, margin: baseMargin, transform: combined },
      ...(layout.geometry.contentCenter === undefined
        ? {}
        : {
            contentCenter: projectAcrossParent(layout.geometry.contentCenter),
          }),
    },
  };
};
