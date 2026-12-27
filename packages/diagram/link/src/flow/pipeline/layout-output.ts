import {
  AnchorRefSchema,
  BendAngleSchema,
  BendInAngleSchema,
  BendLoosenessSchema,
  BendOutAngleSchema,
  SmoothTensionSchema,
} from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { BoundsInsets, BoundsRect, Position } from '@retikz/math';
import type { ZodType } from 'zod';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type {
  CanonicalFlowLayoutOptions,
  InputFlowLayoutContainer,
  InputFlowLayoutElement,
  FlowLayoutElementOutput,
  FlowLayoutExecutionContext,
  InputFlowLayoutComputation,
  FlowLayoutOutput,
  InputFlowLayoutPlacement,
  FlowLayoutPlacementOutput,
  InputFlowLayoutEdge,
  FlowLayoutRoute,
} from '../contract';
import {
  areFlowEndpointsCoincident,
  resolveFlowEndpointPosition,
  flowBendGeometryFailure,
  flowRouteLabelBounds,
} from '../providers';
import type { FlowEndpointTarget } from '../schemas';
import { FLOW_BEND_ANGLES, FlowRoutingKind, collapseFlowPoints } from '../shared';

/** 抛出可定位至布局输出字段路径的 `LINK_FLOW_LAYOUT_OUTPUT_INVALID` 错误 */
export const invalidOutput = (
  definitionName: string,
  path: ReadonlyArray<string | number>,
  reason: string,
  relatedIds?: ReadonlyArray<string>,
  cause?: unknown,
): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowLayoutOutputInvalid,
    message: `Flow Layout Definition '${definitionName}' returned invalid output: ${reason}`,
    details: {
      definition: definitionName,
      path,
      reason,
      ...(relatedIds === undefined ? {} : { relatedIds }),
    },
    cause,
  });
};

const roundLayoutPoint = (point: Readonly<Position>): Position => [
  point[0] === 0 ? 0 : point[0],
  point[1] === 0 ? 0 : point[1],
];

const requireFiniteNumber = (value: number, definitionName: string, path: ReadonlyArray<string | number>): number =>
  !Number.isFinite(value) ? invalidOutput(definitionName, path, 'expected a finite number.') : value;

/** 校验矩形坐标与尺寸均为有限数值且宽高非负 */
const canonicalizeLayoutBounds = (
  value: Readonly<BoundsRect>,
  definitionName: string,
  path: ReadonlyArray<string | number>,
): Readonly<BoundsRect> => {
  const bounds = {
    x: requireFiniteNumber(value.x, definitionName, [...path, 'x']),
    y: requireFiniteNumber(value.y, definitionName, [...path, 'y']),
    width: requireFiniteNumber(value.width, definitionName, [...path, 'width']),
    height: requireFiniteNumber(value.height, definitionName, [...path, 'height']),
  };
  if (bounds.width < 0 || bounds.height < 0) invalidOutput(definitionName, path, 'bounds size must be non-negative.');

  return bounds;
};

/** 按深度优先前序将嵌套的 Flow 布局元素树展开为扁平数组 */
export const flattenElements = (
  elements: ReadonlyArray<InputFlowLayoutElement>,
): ReadonlyArray<InputFlowLayoutElement> =>
  elements.flatMap(element => [element, ...(element.kind === 'leaf' ? [] : flattenElements(element.elements))]);

/** 按带尺度的浮点容差判断 `left <= right` */
const isLayoutLessThanOrEqual = (left: number, right: number): boolean =>
  left <= right + Math.max(1, Math.abs(left), Math.abs(right)) * Number.EPSILON * 64;

/** 按带尺度的浮点容差判断两布局标量是否相等 */
const isLayoutEqual = (left: number, right: number): boolean =>
  isLayoutLessThanOrEqual(left, right) && isLayoutLessThanOrEqual(right, left);

/** 查找一对元素所在的最近公共布局作用域配置 */
const resolveCommonFlowLayoutOptions = (
  input: InputFlowLayoutComputation,
  sourceId: string,
  targetId: string,
): CanonicalFlowLayoutOptions => {
  const paths = new Map<string, ReadonlyArray<CanonicalFlowLayoutOptions>>();
  const visit = (
    items: ReadonlyArray<InputFlowLayoutElement>,
    ancestors: ReadonlyArray<CanonicalFlowLayoutOptions>,
  ): void => {
    for (const item of items) {
      paths.set(item.id, ancestors);
      if (item.kind !== 'leaf') visit(item.elements, [...ancestors, item.layout]);
    }
  };
  visit(input.elements, []);

  let layout = input.layout;
  const sourcePath = paths.get(sourceId) ?? [];
  const targetPath = paths.get(targetId) ?? [];
  for (
    let index = 0;
    index < Math.min(sourcePath.length, targetPath.length) && sourcePath[index] === targetPath[index];
    index += 1
  ) {
    layout = sourcePath[index];
  }

  return layout;
};

/** 校验显式 `turnPosition` 正交路由的通用几何不变量，不绑定内置 `layered` 候选实现 */
const assertOrthogonalTurnPositionInvariant = (
  definitionName: string,
  input: InputFlowLayoutComputation,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
  edgeIndex: number,
  points: ReadonlyArray<Readonly<Position>>,
): void => {
  const expected = input.edges[edgeIndex];
  if (expected.routing.kind !== 'orthogonal' || expected.routing.turnPosition === undefined) return;

  const source = points[0];
  const target = points.at(-1)!;
  if (isLayoutEqual(source[0], target[0]) || isLayoutEqual(source[1], target[1])) return;

  const layout = resolveCommonFlowLayoutOptions(input, expected.source.id, expected.target.id);
  const horizontal = layout.direction === 'right' || layout.direction === 'left';
  const axis = horizontal ? 0 : 1;
  const sign = layout.direction === 'right' || layout.direction === 'down' ? 1 : -1;
  const order = expected.direction === 'reverse' ? -1 : 1;
  const isFeedback =
    expected.direction !== 'none' && expected.direction !== 'both' && (target[axis] - source[axis]) * sign * order <= 0;
  if (isFeedback) return;

  // 仅校验主轴单折（4 点 Z 形）正交路由的转折位置；允许多折绕障自定义正交路由器输出合法轴对齐折线
  if (points.length !== 4 || !isLayoutEqual(points[1][axis], points[2][axis])) return;

  const sourceBounds = boundsById.get(expected.source.id);
  const targetBounds = boundsById.get(expected.target.id);
  if (sourceBounds === undefined || targetBounds === undefined) return;

  const authoredSign = target[axis] > source[axis] ? 1 : -1;
  const sourceSize = horizontal ? sourceBounds.width : sourceBounds.height;
  const targetSize = horizontal ? targetBounds.width : targetBounds.height;
  let start = source[axis] + (authoredSign * sourceSize) / 2;
  let end = target[axis] - (authoredSign * targetSize) / 2;
  if ((end - start) * authoredSign < 0) {
    start = source[axis];
    end = target[axis];
  }

  const lower = Math.min(start, end);
  const upper = Math.max(start, end);
  const turnCoord = points[1][axis];
  const parallelCount = input.edges.filter(
    other =>
      (other.source.id === expected.source.id && other.target.id === expected.target.id) ||
      (other.source.id === expected.target.id && other.target.id === expected.source.id),
  ).length;
  const expectedTurn = start + (end - start) * expected.routing.turnPosition;
  const isValid =
    parallelCount === 1
      ? Math.abs(turnCoord - expectedTurn) <= 1e-6
      : isLayoutLessThanOrEqual(lower, turnCoord) && isLayoutLessThanOrEqual(turnCoord, upper);
  if (!isValid) {
    invalidOutput(
      definitionName,
      ['edges', edgeIndex, 'route', 'points'],
      'orthogonal points must respect the requested turnPosition along the primary axis span.',
      [expected.source.id, expected.target.id],
    );
  }
};

const doesBoundsContain = (container: Readonly<BoundsRect>, child: Readonly<BoundsRect>): boolean =>
  isLayoutLessThanOrEqual(container.x, child.x) &&
  isLayoutLessThanOrEqual(container.y, child.y) &&
  isLayoutLessThanOrEqual(child.x + child.width, container.x + container.width) &&
  isLayoutLessThanOrEqual(child.y + child.height, container.y + container.height);

const insetBounds = (bounds: Readonly<BoundsRect>, insets: Readonly<BoundsInsets>): Readonly<BoundsRect> => ({
  x: bounds.x + insets.left,
  y: bounds.y + insets.top,
  width: bounds.width - insets.left - insets.right,
  height: bounds.height - insets.top - insets.bottom,
});

const marginBounds = (bounds: Readonly<BoundsRect>, insets: Readonly<BoundsInsets>): Readonly<BoundsRect> => ({
  x: bounds.x - insets.left,
  y: bounds.y - insets.top,
  width: bounds.width + insets.left + insets.right,
  height: bounds.height + insets.top + insets.bottom,
});

const doBoundsOverlap = (left: Readonly<BoundsRect>, right: Readonly<BoundsRect>): boolean =>
  left.x < right.x + right.width &&
  left.x + left.width > right.x &&
  left.y < right.y + right.height &&
  left.y + left.height > right.y;

const assertElementGeometry = (
  elements: ReadonlyArray<InputFlowLayoutElement>,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
  definitionName: string,
): void => {
  for (const element of flattenElements(elements)) {
    const bounds = boundsById.get(element.id);
    if (bounds === undefined)
      return invalidOutput(definitionName, ['elements'], 'missing element bounds.', [element.id]);
    if (element.kind === 'leaf') {
      if (bounds.width !== element.size.width || bounds.height !== element.size.height) {
        invalidOutput(definitionName, ['elements'], 'leaf bounds must preserve measured size.', [element.id]);
      }
      continue;
    }

    if (
      element.allocatedWidth !== undefined &&
      Math.abs(bounds.width - element.allocatedWidth) >
        Number.EPSILON * 64 * Math.max(1, bounds.width, element.allocatedWidth)
    ) {
      invalidOutput(definitionName, ['elements'], 'Container bounds must preserve allocated width.', [element.id]);
    }

    if (
      element.kind === 'group' &&
      element.allocatedHeight !== undefined &&
      Math.abs(bounds.height - element.allocatedHeight) >
        Number.EPSILON * 64 * Math.max(1, bounds.height, element.allocatedHeight)
    ) {
      invalidOutput(definitionName, ['elements'], 'Group bounds must preserve allocated height.', [element.id]);
    }

    if (
      element.kind === 'group' &&
      (bounds.width < element.minimumSize.width || bounds.height < element.minimumSize.height)
    ) {
      invalidOutput(definitionName, ['elements'], 'Group bounds are smaller than the measured shell minimum.', [
        element.id,
      ]);
    }

    const contentInsets = element.kind === 'group' ? element.contentInsets : { top: 0, right: 0, bottom: 0, left: 0 };
    const contentBounds = insetBounds(bounds, contentInsets);
    if (contentBounds.width < 0 || contentBounds.height < 0) {
      invalidOutput(definitionName, ['elements'], 'Flow scope content insets exceed its bounds.', [element.id]);
    }

    const containedChildren = element.kind === 'group' ? flattenElements(element.elements) : element.elements;

    for (const child of containedChildren) {
      if (element.kind === 'layout' && element.placement.excludeFromBounds?.includes(child.id)) continue;

      const childBounds = boundsById.get(child.id);
      if (childBounds === undefined || !doesBoundsContain(contentBounds, childBounds)) {
        invalidOutput(definitionName, ['elements'], 'Flow scope content bounds must contain every direct child.', [
          element.id,
          child.id,
        ]);
      }
    }
  }

  const visitScope = (scopeElements: ReadonlyArray<InputFlowLayoutElement>): void => {
    for (let leftIndex = 0; leftIndex < scopeElements.length; leftIndex += 1) {
      const left = scopeElements[leftIndex];
      const leftBounds = boundsById.get(left.id);
      if (leftBounds === undefined) continue;

      const leftCollisionBounds = left.kind === 'leaf' ? marginBounds(leftBounds, left.margin) : leftBounds;

      for (let rightIndex = leftIndex + 1; rightIndex < scopeElements.length; rightIndex += 1) {
        const right = scopeElements[rightIndex];
        const rightBounds = boundsById.get(right.id);
        if (rightBounds === undefined) continue;

        const rightCollisionBounds = right.kind === 'leaf' ? marginBounds(rightBounds, right.margin) : rightBounds;
        if (doBoundsOverlap(leftCollisionBounds, rightCollisionBounds)) {
          invalidOutput(definitionName, ['elements'], 'non-ancestor sibling collision bounds must not overlap.', [
            left.id,
            right.id,
          ]);
        }
      }

      if (left.kind !== 'leaf') visitScope(left.elements);
    }
  };

  visitScope(elements);
};

/** 单次 `context.placeLayout` 调用的输入与输出快照记录 */
export type PlacementRecord = Readonly<{
  /** 传给 `placeLayout` 的容器排列输入 */
  input: InputFlowLayoutPlacement;
  /** `placeLayout` 返回并校验完成的排列输出 */
  output: FlowLayoutPlacementOutput;
}>;

/** 校验布局回调传给 `placeLayout` 的容器参数与直接子项顺序是否与输入完全一致。配置、排除列表或顺序不匹配时抛出 `RetikzLinkError` */
export const assertPlacementInput = (
  definitionName: string,
  expected: InputFlowLayoutContainer,
  input: InputFlowLayoutPlacement,
): void => {
  if (input.layout.id !== expected.id || input.layout.kind !== expected.placement.kind) {
    invalidOutput(
      definitionName,
      ['layouts', expected.id, 'layout'],
      'Layout placement configuration must match input.',
      [expected.id],
    );
  }

  const actual = input.layout;
  const placement = expected.placement;
  if (JSON.stringify(actual.excludeFromBounds) !== JSON.stringify(placement.excludeFromBounds)) {
    invalidOutput(
      definitionName,
      ['layouts', expected.id, 'layout', 'excludeFromBounds'],
      'Layout exclusion must match input.',
      [expected.id],
    );
  }

  const matches =
    actual.kind === 'linear' && placement.kind === 'linear'
      ? actual.direction === placement.direction && actual.gap === placement.gap && actual.align === placement.align
      : actual.kind === 'grid' &&
        placement.kind === 'grid' &&
        actual.gap.row === placement.gap.row &&
        actual.gap.column === placement.gap.column &&
        isJsonStructurallyEqual(actual.placements, placement.placements);
  if (!matches)
    invalidOutput(
      definitionName,
      ['layouts', expected.id, 'layout'],
      'Layout placement configuration must match input.',
      [expected.id],
    );

  if (
    input.elements.length !== expected.elements.length ||
    input.elements.some((element, index) => element.id !== expected.elements[index]?.id)
  ) {
    invalidOutput(
      definitionName,
      ['layouts', expected.id, 'elements'],
      'Layout direct child ids and order must match input.',
      [expected.id],
    );
  }
};

/** 校验 `placeLayout` 返回的容器与直接子项边界，确保子项顺序完整且保留测量尺寸。不满足时抛出 `RetikzLinkError` */
export const canonicalizePlacementOutput = (
  definitionName: string,
  input: InputFlowLayoutPlacement,
  value: FlowLayoutPlacementOutput,
): FlowLayoutPlacementOutput => {
  const path = ['layouts', input.layout.id] as const;
  if (value.elements.length !== input.elements.length) {
    invalidOutput(definitionName, [...path, 'elements'], 'Layout placement coverage must match direct children.', [
      input.layout.id,
    ]);
  }

  const elements = value.elements.map((element, index) => {
    const elementPath = [...path, 'elements', index] as const;
    const expected = input.elements[index];
    if (element.id !== expected.id) {
      return invalidOutput(definitionName, elementPath, 'Layout placement child ids and order must match input.', [
        expected.id,
      ]);
    }

    const bounds = canonicalizeLayoutBounds(element.bounds, definitionName, [...elementPath, 'bounds']);
    if (bounds.width !== expected.size.width || bounds.height !== expected.size.height) {
      invalidOutput(definitionName, [...elementPath, 'bounds'], 'Layout placement must preserve measured child size.', [
        expected.id,
      ]);
    }

    return { id: expected.id, bounds };
  });

  return { bounds: canonicalizeLayoutBounds(value.bounds, definitionName, [...path, 'bounds']), elements };
};

/** 核对输入树中每个固定排列容器均已恰好调用一次 `placeLayout` 且最终输出严格保留其相对几何。缺漏调用或篡改几何时抛出 `RetikzLinkError` */
export const assertRecordedPlacements = (
  definitionName: string,
  inputElements: ReadonlyArray<InputFlowLayoutElement>,
  outputElements: ReadonlyArray<FlowLayoutElementOutput>,
  records: ReadonlyMap<string, PlacementRecord>,
): void => {
  const boundsById = new Map(outputElements.map(element => [element.id, element.bounds]));

  for (const layout of flattenElements(inputElements).filter(
    (element): element is InputFlowLayoutContainer => element.kind === 'layout',
  )) {
    const record = records.get(layout.id);
    if (record === undefined) {
      return invalidOutput(
        definitionName,
        ['layouts', layout.id],
        'each authored Layout must call placeLayout exactly once.',
        [layout.id],
      );
    }

    const layoutBounds = boundsById.get(layout.id)!;
    if (
      !isLayoutEqual(layoutBounds.width, record.output.bounds.width) ||
      !isLayoutEqual(layoutBounds.height, record.output.bounds.height)
    ) {
      invalidOutput(definitionName, ['elements'], 'Layout bounds must match placeLayout output.', [layout.id]);
    }

    record.output.elements.forEach(child => {
      const childBounds = boundsById.get(child.id)!;
      const expectedX = layoutBounds.x + child.bounds.x - record.output.bounds.x;
      const expectedY = layoutBounds.y + child.bounds.y - record.output.bounds.y;
      if (
        !isLayoutEqual(childBounds.x, expectedX) ||
        !isLayoutEqual(childBounds.y, expectedY) ||
        !isLayoutEqual(childBounds.width, child.bounds.width) ||
        !isLayoutEqual(childBounds.height, child.bounds.height)
      ) {
        invalidOutput(definitionName, ['elements'], 'Layout direct child bounds must preserve placeLayout output.', [
          layout.id,
          child.id,
        ]);
      }
    });
  }
};

const assertRoute = (
  relation: InputFlowLayoutEdge,
  route: FlowLayoutRoute,
  labelBounds: Readonly<BoundsRect> | undefined,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
  definitionName: string,
  edgeIndex: number,
  endpoints: Readonly<{ source: FlowEndpointTarget; target: FlowEndpointTarget }>,
  elements: ReadonlyArray<FlowLayoutElementOutput>,
  context: FlowLayoutExecutionContext,
): void => {
  const points = route.points;
  const path = ['edges', edgeIndex] as const;
  const relatedIds = [relation.source.id, relation.target.id];
  if (route.kind !== relation.routing.kind)
    invalidOutput(definitionName, [...path, 'route', 'kind'], 'route kind must match input.', relatedIds);

  for (const [key, value] of Object.entries(relation.routing)) {
    // smooth.points 与 curve/cubic 控制点允许 Core Target，在 executeFlowLayout 中按最终布局重新查询逐项核对
    if (relation.routing.kind === 'smooth' && key === 'points') continue;
    if (relation.routing.kind === 'curve' && key === 'control') continue;
    if (relation.routing.kind === 'cubic' && (key === 'control1' || key === 'control2')) continue;
    if (
      value !== undefined &&
      (Array.isArray(value)
        ? JSON.stringify(Reflect.get(route, key)) !== JSON.stringify(value)
        : Reflect.get(route, key) !== value)
    )
      invalidOutput(
        definitionName,
        [...path, 'route', key],
        'route parameters must preserve effective input.',
        relatedIds,
      );
  }

  if (relation.routing.kind === 'bend' && route.kind === 'bend') {
    if ('outAngle' in relation.routing !== 'outAngle' in route)
      invalidOutput(
        definitionName,
        [...path, 'route'],
        'bend parameter family must preserve effective input.',
        relatedIds,
      );
    if (
      !('outAngle' in relation.routing) &&
      relation.routing.bendAngle === undefined &&
      'bendAngle' in route &&
      !FLOW_BEND_ANGLES.includes(route.bendAngle)
    )
      invalidOutput(
        definitionName,
        [...path, 'route', 'bendAngle'],
        'automatic bend angle must be 30, 45 or 60.',
        relatedIds,
      );
  }

  if (points.length < 2)
    invalidOutput(definitionName, [...path, 'points'], 'route must contain at least two distinct points.', relatedIds);
  if (relation.routing.kind === 'straight' && points.length !== 2) {
    invalidOutput(definitionName, [...path, 'points'], 'straight route must contain exactly two points.', relatedIds);
  }

  if ('cornerRadius' in relation.routing) {
    points.slice(1).forEach((point, index) => {
      const previous = points[index];
      if (!isLayoutEqual(point[0], previous[0]) && !isLayoutEqual(point[1], previous[1])) {
        invalidOutput(
          definitionName,
          [...path, 'points', index + 1],
          'orthogonal route segments must be axis-aligned.',
          relatedIds,
        );
      }
    });
  }

  const sourceBounds = boundsById.get(relation.source.id);
  const targetBounds = boundsById.get(relation.target.id);
  if (sourceBounds === undefined || targetBounds === undefined) {
    return invalidOutput(
      definitionName,
      [...path, 'points'],
      'route references an element without output bounds.',
      relatedIds,
    );
  }

  const source = resolveFlowEndpointPosition(endpoints.source, elements, context, { edgeIndex, end: 'source' });
  const target = resolveFlowEndpointPosition(endpoints.target, elements, context, { edgeIndex, end: 'target' });
  const curve = route.kind === 'bend' || route.kind === 'curve' || route.kind === 'cubic';
  const doesEndpointMatch = (
    endpoint: FlowEndpointTarget,
    expected: Readonly<Position>,
    point: Readonly<Position>,
    bounds: Readonly<BoundsRect>,
  ): boolean =>
    endpoint.anchor !== undefined || curve
      ? areFlowEndpointsCoincident(expected, point)
      : isLayoutLessThanOrEqual(bounds.x, point[0]) &&
        isLayoutLessThanOrEqual(point[0], bounds.x + bounds.width) &&
        isLayoutLessThanOrEqual(bounds.y, point[1]) &&
        isLayoutLessThanOrEqual(point[1], bounds.y + bounds.height);
  if (
    !doesEndpointMatch(endpoints.source, source, points[0], sourceBounds) ||
    !doesEndpointMatch(endpoints.target, target, points.at(-1)!, targetBounds)
  ) {
    invalidOutput(
      definitionName,
      [...path, 'route', 'points'],
      'route endpoints must match assigned endpoint positions.',
      relatedIds,
    );
  }

  if (
    relation.routing.kind === FlowRoutingKind.HorizontalThenVertical ||
    relation.routing.kind === FlowRoutingKind.VerticalThenHorizontal
  ) {
    const corner: Position =
      relation.routing.kind === FlowRoutingKind.HorizontalThenVertical
        ? [target[0], source[1]]
        : [source[0], target[1]];
    const expected = collapseFlowPoints([[...source], corner, [...target]]);
    if (
      points.length !== expected.length ||
      points.some((point, index) => point[0] !== expected[index][0] || point[1] !== expected[index][1])
    ) {
      invalidOutput(
        definitionName,
        [...path, 'points'],
        'single-elbow route must connect element centers in the requested axis order.',
        relatedIds,
      );
    }
  }

  if (relation.labelSize === undefined && labelBounds !== undefined) {
    invalidOutput(
      definitionName,
      [...path, 'labelBounds'],
      'unlabeled relation must not return label bounds.',
      relatedIds,
    );
  }

  if (relation.labelSize !== undefined) {
    if (labelBounds === undefined) {
      return invalidOutput(
        definitionName,
        [...path, 'labelBounds'],
        'labeled relation must return label bounds.',
        relatedIds,
      );
    }

    let expectedSize = relation.labelSize;
    if (relation.labelPlacement?.sloped) {
      try {
        expectedSize = flowRouteLabelBounds(route, relation) ?? expectedSize;
      } catch (cause) {
        return flowBendGeometryFailure(edgeIndex, relation, cause);
      }
    }

    if (
      !isLayoutLessThanOrEqual(labelBounds.width, expectedSize.width) ||
      !isLayoutLessThanOrEqual(expectedSize.width, labelBounds.width) ||
      !isLayoutLessThanOrEqual(labelBounds.height, expectedSize.height) ||
      !isLayoutLessThanOrEqual(expectedSize.height, labelBounds.height)
    ) {
      invalidOutput(definitionName, [...path, 'labelBounds'], 'label bounds must preserve measured size.', relatedIds);
    }
  }
};

/** 全面校验并归一化 Flow 布局回调输出，核验元素覆盖、尺寸、包含关系、兄弟无重叠、端点约束、路由参数值域与标签尺寸。违反任一契约时抛出 `RetikzLinkError` */
export const canonicalizeFlowLayoutOutput = (
  definitionName: string,
  input: InputFlowLayoutComputation,
  value: FlowLayoutOutput,
  context: FlowLayoutExecutionContext,
): FlowLayoutOutput => {
  const inputElements = flattenElements(input.elements);
  if (value.elements.length !== inputElements.length) {
    invalidOutput(definitionName, ['elements'], 'element coverage must exactly match input order.');
  }

  const elements = value.elements.map((elementValue, index) => {
    const path = ['elements', index] as const;
    const expected = inputElements[index];
    if (elementValue.id !== expected.id) {
      return invalidOutput(definitionName, [...path, 'id'], 'element ids and order must exactly match input.', [
        expected.id,
      ]);
    }

    return {
      id: expected.id,
      bounds: canonicalizeLayoutBounds(elementValue.bounds, definitionName, [...path, 'bounds']),
    };
  });
  const boundsById = new Map(elements.map(element => [element.id, element.bounds]));
  assertElementGeometry(input.elements, boundsById, definitionName);

  if (value.edges.length !== input.edges.length) {
    invalidOutput(definitionName, ['edges'], 'edge coverage must exactly match input order.');
  }

  const edges = value.edges.map((relationValue, index) => {
    const path = ['edges', index] as const;
    const expected = input.edges[index];

    const parseFlowEndpointOutput = (end: 'source' | 'target'): FlowEndpointTarget => {
      const requested = expected[end];
      const actual = relationValue[end];
      if (actual.anchor !== undefined) {
        const result = AnchorRefSchema.safeParse(actual.anchor);
        if (!result.success)
          return invalidOutput(
            definitionName,
            [...path, end, 'anchor'],
            'expected a valid resolved anchor.',
            undefined,
            result.error,
          );
      }
      if (actual.id !== requested.id) invalidOutput(definitionName, [...path, end], 'endpoint id must match input.');
      if (
        requested.anchor !== undefined &&
        (typeof requested.anchor === 'object'
          ? typeof actual.anchor !== 'object' ||
            actual.anchor.side !== requested.anchor.side ||
            actual.anchor.fraction !== requested.anchor.fraction
          : actual.anchor !== requested.anchor)
      )
        invalidOutput(definitionName, [...path, end], 'explicit anchor must remain fixed.');

      if (requested.side !== undefined && (typeof actual.anchor !== 'object' || actual.anchor.side !== requested.side))
        invalidOutput(definitionName, [...path, end], 'endpoint must preserve requested side.');
      if (requested.overlap === 'separate' && actual.anchor === undefined)
        invalidOutput(definitionName, [...path, end], 'separate endpoint must have a resolved anchor.');

      return actual;
    };

    const endpoints = { source: parseFlowEndpointOutput('source'), target: parseFlowEndpointOutput('target') };
    const resolvedRoute = relationValue.route;
    // 直接复用 Core 标量 Schema 检查数值值域，保持单一真源并保留 Zod cause
    const assertNumericParameter = (parameter: number, schema: ZodType<number>, key: string): void => {
      const result = schema.safeParse(parameter);
      if (!result.success)
        invalidOutput(
          definitionName,
          [...path, 'route', key],
          'route parameter is outside its numeric domain.',
          undefined,
          result.error,
        );
    };
    if (resolvedRoute.kind === 'smooth') {
      assertNumericParameter(resolvedRoute.tension, SmoothTensionSchema.unwrap(), 'tension');
      if (resolvedRoute.points.length < 3)
        invalidOutput(definitionName, [...path, 'route', 'points'], 'smooth route must contain at least three knots.');
    } else if (resolvedRoute.kind === 'bend') {
      if ('outAngle' in resolvedRoute) {
        assertNumericParameter(resolvedRoute.outAngle, BendOutAngleSchema.unwrap(), 'outAngle');
        assertNumericParameter(resolvedRoute.inAngle, BendInAngleSchema.unwrap(), 'inAngle');
        assertNumericParameter(resolvedRoute.looseness, BendLoosenessSchema.unwrap(), 'looseness');
      } else assertNumericParameter(resolvedRoute.bendAngle, BendAngleSchema.unwrap(), 'bendAngle');
    }
    if (
      'cornerRadius' in resolvedRoute &&
      (!Number.isFinite(resolvedRoute.cornerRadius) || resolvedRoute.cornerRadius < 0)
    ) {
      invalidOutput(
        definitionName,
        [...path, 'route', 'cornerRadius'],
        'corner radius must be finite and non-negative.',
      );
    }
    const controlPoints =
      resolvedRoute.kind === 'curve'
        ? [resolvedRoute.control]
        : resolvedRoute.kind === 'cubic'
          ? [resolvedRoute.control1, resolvedRoute.control2]
          : [];
    [...resolvedRoute.points, ...controlPoints].forEach((point, pointIndex) => {
      point.forEach((coordinate, axis) =>
        requireFiniteNumber(coordinate, definitionName, [...path, 'route', 'points', pointIndex, axis]),
      );
    });
    const route: FlowLayoutRoute =
      resolvedRoute.kind === 'bend' || resolvedRoute.kind === 'curve' || resolvedRoute.kind === 'cubic'
        ? {
            ...resolvedRoute,
            points: [roundLayoutPoint(resolvedRoute.points[0]), roundLayoutPoint(resolvedRoute.points[1])],
          }
        : {
            ...resolvedRoute,
            points:
              resolvedRoute.kind === 'smooth'
                ? resolvedRoute.points.map(roundLayoutPoint)
                : collapseFlowPoints(resolvedRoute.points.map(roundLayoutPoint)),
          };

    const labelBounds =
      relationValue.labelBounds === undefined
        ? undefined
        : canonicalizeLayoutBounds(relationValue.labelBounds, definitionName, [...path, 'labelBounds']);
    assertRoute(expected, route, labelBounds, boundsById, definitionName, index, endpoints, elements, context);
    if (route.kind === 'orthogonal') {
      assertOrthogonalTurnPositionInvariant(definitionName, input, boundsById, index, route.points);
    }

    return { ...endpoints, route, ...(labelBounds === undefined ? {} : { labelBounds }) };
  });

  const hasSeparateEndpoint = input.edges.some(
    relation => relation.source.overlap === 'separate' || relation.target.overlap === 'separate',
  );
  if (hasSeparateEndpoint) {
    const endpoints = edges.flatMap((relation, index) =>
      (['source', 'target'] as const).map(end => ({
        target: relation[end],
        input: input.edges[index][end],
        index,
        end,
      })),
    );
    endpoints.forEach((endpoint, index) => {
      for (const other of endpoints.slice(0, index)) {
        if (
          endpoint.target.id !== other.target.id ||
          (endpoint.input.overlap !== 'separate' && other.input.overlap !== 'separate')
        )
          continue;

        if (endpoint.target.anchor === undefined || other.target.anchor === undefined)
          invalidOutput(
            definitionName,
            ['edges', endpoint.index, endpoint.end],
            'separation requires all incident endpoints to be resolved.',
          );

        if (
          areFlowEndpointsCoincident(
            resolveFlowEndpointPosition(endpoint.target, elements, context, {
              edgeIndex: endpoint.index,
              end: endpoint.end,
            }),
            resolveFlowEndpointPosition(other.target, elements, context, {
              edgeIndex: other.index,
              end: other.end,
            }),
          )
        )
          invalidOutput(
            definitionName,
            ['edges', endpoint.index, endpoint.end],
            'separate endpoints must not coincide.',
            [endpoint.target.id],
          );
      }
    });
  }

  return { elements, edges };
};
