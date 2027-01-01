import type {
  ArcPathCommand,
  ClosePathCommand,
  CubicPathCommand,
  LinePathCommand,
  MovePathCommand,
} from '@retikz/core';
import { curve, curveMetrics, DEFAULT_EPSILON, intersect, point, vector2 } from '@retikz/math';
import type { CubicBezierCurveSegment, LineCurveSegment, Position, Vector2 } from '@retikz/math';

import { ribbonError } from '../shared';
import type { CanonicalRibbon, EndKey, RibbonCap, RibbonConnection } from '../types';
import { capSegments, contoursCross, hasChordWinding } from './crossing';
import { intervalAt } from './interval';
import { crossingError } from './section';
import type { RibbonGeometry, ResolvedEndSection } from './section';
import type { RibbonSpineSegment } from './spine';
import { chordControls, sampleSegment } from './spine';
import { parallelSections, sectionAxis, splitWidth, widthAt, widthInterval, widthSlope } from './width';

const FIT_TOLERANCE = 0.01;
const MAX_SUBDIVISIONS = 12;
const SECTION_CHECK_INTERVALS = 50;

type Edge = LineCurveSegment | CubicBezierCurveSegment;
type EdgeCommand = LinePathCommand | CubicPathCommand;
type OutlineCommand = MovePathCommand | EdgeCommand | ArcPathCommand | ClosePathCommand;

type EdgeSpan = {
  start: number;
  end: number;
  left: Edge;
  right: Edge;
  analytic?: boolean;
};

type SideSample = { at: Position; derivative: Vector2 };

type SectionSample = {
  distance: number;
  left: SideSample;
  right: SideSample;
};

type FitInterval = {
  geometry: RibbonGeometry;
  segment: RibbonSpineSegment;
  interval: number;
};

/** 解析侧边与中心线共用贝塞尔参数，拟合侧边按弧长分段 */
export type RibbonOutline = {
  commands: Array<OutlineCommand>;
  edges: Array<EdgeSpan>;
  caps: Record<EndKey, ResolvedEndSection>;
};

const lineEdge = (from: Position, to: Position): LineCurveSegment => ({ kind: 'line', from, to });

// ⚡单次反解参数并同步求三次曲线位置、单位切线与有向曲率，消除重复弧长二分查找
const sampleSpineAndCurvature = (
  segment: RibbonSpineSegment,
  distance: number,
  needCurvature: boolean,
): { at: Position; tangent: Vector2; curvature: number } => {
  const raw = segment.model.segment;
  if (raw.kind !== 'cubicBezier') {
    const { point: at, tangent } = sampleSegment(segment, distance);
    const curvature =
      needCurvature && raw.kind === 'arc' && raw.radius > DEFAULT_EPSILON
        ? (raw.endAngleDeg >= raw.startAngleDeg ? 1 : -1) / raw.radius
        : 0;
    return { at, tangent, curvature };
  }
  const t =
    distance <= segment.start
      ? 0
      : distance >= segment.end
        ? 1
        : curveMetrics.parameterAt(segment.model, distance - segment.start);
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  const { from, control1, control2, to } = raw;
  const at: Position = [
    u2 * u * from[0] + 3 * u2 * t * control1[0] + 3 * u * t2 * control2[0] + t2 * t * to[0],
    u2 * u * from[1] + 3 * u2 * t * control1[1] + 3 * u * t2 * control2[1] + t2 * t * to[1],
  ];
  const dx1 =
    3 * u2 * (control1[0] - from[0]) + 6 * u * t * (control2[0] - control1[0]) + 3 * t2 * (to[0] - control2[0]);
  const dy1 =
    3 * u2 * (control1[1] - from[1]) + 6 * u * t * (control2[1] - control1[1]) + 3 * t2 * (to[1] - control2[1]);
  const speedSq = dx1 * dx1 + dy1 * dy1;
  if (speedSq <= DEFAULT_EPSILON * DEFAULT_EPSILON) {
    const fallback = sampleSegment(segment, distance);
    return { at: fallback.point, tangent: fallback.tangent, curvature: 0 };
  }
  const speed = Math.sqrt(speedSq);
  const tangent: Vector2 = [dx1 / speed, dy1 / speed];
  if (!needCurvature) return { at, tangent, curvature: 0 };
  const dx2 = 6 * u * (control2[0] - 2 * control1[0] + from[0]) + 6 * t * (to[0] - 2 * control2[0] + control1[0]);
  const dy2 = 6 * u * (control2[1] - 2 * control1[1] + from[1]) + 6 * t * (to[1] - 2 * control2[1] + control1[1]);
  return { at, tangent, curvature: (dx1 * dy2 - dy1 * dx2) / (speedSq * speed) };
};

/** 通过单位轴的局部转速求偏移点对弧长的导数。投影到轴的正交方向，端点不产生差分横漂 */
const sampleSection = ({ geometry, segment, interval }: FitInterval, distance: number): SectionSample => {
  const { spine, widths } = geometry;
  const { at, tangent, curvature } = sampleSpineAndCurvature(segment, distance, widths.crossSection !== 'section');
  const axis = sectionAxis(spine, widths, distance, tangent);
  const offsets = splitWidth(widths, widthAt(widths, distance, interval));
  const slopes = splitWidth(widths, widthSlope(widths, distance, interval));

  const angularSpeed = widths.crossSection === 'section' ? widths.sectionSweep / spine.length : curvature;
  const turn = vector2.scale(vector2.normal(axis), angularSpeed);
  const side = (offset: number, slope: number): SideSample => ({
    at: point.along(at, axis, offset),
    derivative: point.along(point.along(tangent, turn, offset), axis, slope),
  });
  return { distance, left: side(offsets.left, slopes.left), right: side(-offsets.right, -slopes.right) };
};

const hermite = (a: SideSample, b: SideSample, length: number): CubicBezierCurveSegment => ({
  kind: 'cubicBezier',
  from: a.at,
  to: b.at,
  control1: point.along(a.at, a.derivative, length / 3),
  control2: point.against(b.at, b.derivative, length / 3),
});

// ⚡内联三次贝塞尔求点并直接与目标比较平方距离，避免 fitSpan 热点构造切线与临时对象
const cubicDeviates = (c: CubicBezierCurveSegment, t: number, target: Position): boolean => {
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  const u3 = u2 * u;
  const b1 = 3 * u2 * t;
  const b2 = 3 * u * t2;
  const t3 = t2 * t;
  const dx = u3 * c.from[0] + b1 * c.control1[0] + b2 * c.control2[0] + t3 * c.to[0] - target[0];
  const dy = u3 * c.from[1] + b1 * c.control1[1] + b2 * c.control2[1] + t3 * c.to[1] - target[1];
  return dx * dx + dy * dy > FIT_TOLERANCE * FIT_TOLERANCE;
};

/** 两侧同步细分，四分点检查可识别中点恰好对称的 S 形误差 */
const fitSpan = (
  input: FitInterval,
  a: SectionSample,
  b: SectionSample,
  edges: Array<EdgeSpan>,
  depth: number,
  knownMid?: SectionSample,
) => {
  const start = a.distance;
  const end = b.distance;
  const left = hermite(a.left, b.left, end - start);
  const right = hermite(a.right, b.right, end - start);
  if (depth < MAX_SUBDIVISIONS) {
    // ⚡复用父级已采样的中点与四分点，避免细分后重复求值同一弧长位置
    const middle = knownMid ?? sampleSection(input, (start + end) * 0.5);
    if (cubicDeviates(left, 0.5, middle.left.at) || cubicDeviates(right, 0.5, middle.right.at)) {
      fitSpan(input, a, middle, edges, depth + 1);
      fitSpan(input, middle, b, edges, depth + 1);
      return;
    }
    const q1 = sampleSection(input, start + (end - start) * 0.25);
    if (cubicDeviates(left, 0.25, q1.left.at) || cubicDeviates(right, 0.25, q1.right.at)) {
      fitSpan(input, a, middle, edges, depth + 1, q1);
      fitSpan(input, middle, b, edges, depth + 1);
      return;
    }
    const q3 = sampleSection(input, start + (end - start) * 0.75);
    if (cubicDeviates(left, 0.75, q3.left.at) || cubicDeviates(right, 0.75, q3.right.at)) {
      fitSpan(input, a, middle, edges, depth + 1, q1);
      fitSpan(input, middle, b, edges, depth + 1, q3);
      return;
    }
  }
  edges.push({ start, end, left, right });
};

/** 截口接点优先于理想法向偏移点，移动相邻控制柄保持边界切向 */
const attach = (edge: Edge, key: 'from' | 'to', at: Position) => {
  if (edge.kind === 'cubicBezier') {
    const handle = key === 'from' ? 'control1' : 'control2';
    edge[handle] = vector2.add(at, vector2.sub(edge[handle], edge[key]));
  }
  edge[key] = at;
};

/** 折线转角取两条偏移切线的交点，平滑接缝直接共享接点 */
const joinEdges = (previous: Edge, next: Edge) => {
  if (point.distance(previous.to, next.from) <= DEFAULT_EPSILON) {
    attach(next, 'from', previous.to);
    return;
  }
  const incoming = curve.sampleAt(previous, 1).tangent;
  const outgoing = curve.sampleAt(next, 0).tangent;
  const at = intersect.lineLine({
    a1: previous.to,
    a2: vector2.add(previous.to, incoming),
    b1: next.from,
    b2: vector2.add(next.from, outgoing),
  });
  // 近乎折返时用接点间的直线收口，避免尖角越过相邻段
  if (
    !at ||
    vector2.dot(vector2.sub(at, previous.from), incoming) < 0 ||
    vector2.dot(vector2.sub(next.to, at), outgoing) < 0
  )
    return;
  attach(previous, 'to', at);
  attach(next, 'from', at);
};

/** 平行等宽截面精确平移原始控制点 */
const translateCubic = (segment: CubicBezierCurveSegment, axis: Vector2, offset: number): CubicBezierCurveSegment => ({
  kind: 'cubicBezier',
  from: point.along(segment.from, axis, offset),
  to: point.along(segment.to, axis, offset),
  control1: point.along(segment.control1, axis, offset),
  control2: point.along(segment.control2, axis, offset),
});

/** 切向投影是二次 Bernstein 多项式，端点及内部极小值均须严格横切 */
const checkParallelCubic = (segment: CubicBezierCurveSegment, axis: Vector2) => {
  const d0 = vector2.sub(segment.control1, segment.from);
  const d1 = vector2.sub(segment.control2, segment.control1);
  const d2 = vector2.sub(segment.to, segment.control2);
  const a = vector2.cross(axis, d0);
  const b = vector2.cross(axis, d1);
  const c = vector2.cross(axis, d2);
  const len0 = vector2.length(d0);
  const len2 = vector2.length(d2);
  if (a <= DEFAULT_EPSILON * len0 || c <= DEFAULT_EPSILON * len2 || (b < 0 && b * b >= a * c)) {
    throw ribbonError(['crossSection'], 'The cut axis must stay transverse to the cubic spine.');
  }
  if (b < a && b < c) {
    const denom = a - 2 * b + c;
    if (denom > DEFAULT_EPSILON) {
      const tStar = (a - b) / denom;
      if (tStar > 0 && tStar < 1 && vector2.cross(axis, curve.sampleAt(segment, tStar).tangent) <= DEFAULT_EPSILON) {
        throw ribbonError(['crossSection'], 'The cut axis must stay transverse to the cubic spine.');
      }
    }
  }
};

/** 断面内缩先裁掉消耗的弧长区间，宽度结点和骨架接缝始终是强制分段点 */
const fitEdges = (geometry: RibbonGeometry): Array<EdgeSpan> => {
  const { spine, widths, start, end } = geometry;
  const edges: Array<EdgeSpan> = [];
  const limit = spine.length - end.pullback;
  const fixedAxis = widths.crossSection === 'normal' || parallelSections(spine);
  for (const segment of spine.segments) {
    const centerline = segment.model.segment;
    const parallel = fixedAxis && widths.crossSection === 'section';
    if (parallel && centerline.kind === 'cubicBezier') {
      checkParallelCubic(centerline, spine.startAxis);
    } else if (widths.crossSection === 'section' && centerline.kind !== 'line') {
      const crossAt = (at: number) => {
        const tangent = sampleSegment(segment, at).tangent;
        const axis = sectionAxis(spine, widths, at, tangent);
        return vector2.cross(axis, tangent);
      };
      let minIndex = 0;
      let minValue = Infinity;
      for (let i = 0; i <= SECTION_CHECK_INTERVALS; i++) {
        const at = segment.start + segment.model.length * (i / SECTION_CHECK_INTERVALS);
        const value = crossAt(at);
        if (value < minValue) {
          minValue = value;
          minIndex = i;
        }
      }
      let low = segment.start + segment.model.length * (Math.max(0, minIndex - 1) / SECTION_CHECK_INTERVALS);
      let high =
        segment.start +
        segment.model.length * (Math.min(SECTION_CHECK_INTERVALS, minIndex + 1) / SECTION_CHECK_INTERVALS);
      for (let step = 0; step < 14; step++) {
        const m1 = low + (high - low) / 3;
        const m2 = high - (high - low) / 3;
        if (crossAt(m1) <= crossAt(m2)) high = m2;
        else low = m1;
      }
      crossAt((low + high) / 2);
    }
    let distance = Math.max(segment.start, start.pullback);
    const until = Math.min(segment.end, limit);
    if (distance >= until) continue;
    const stopTolerance = Math.max(DEFAULT_EPSILON, spine.length * 1e-12);
    let interval = widthInterval(widths, distance);
    while (distance < until) {
      const rawNext = widths.knots[interval + 1].distance;
      const next = rawNext >= until - stopTolerance ? until : rawNext;
      const input = { geometry, segment, interval };
      const previous = edges.at(-1);
      const index = edges.length;
      const linear =
        widths.interpolation !== 'smooth' || widths.knots[interval].width === widths.knots[interval + 1].width;
      if (
        parallel &&
        centerline.kind === 'cubicBezier' &&
        distance === segment.start &&
        next === segment.end &&
        widths.knots[interval].width === widths.knots[interval + 1].width
      ) {
        const { left, right } = splitWidth(widths, widths.knots[interval].width);
        edges.push({
          start: distance,
          end: next,
          analytic: true,
          left: translateCubic(centerline, spine.startAxis, left),
          right: translateCubic(centerline, spine.startAxis, -right),
        });
      } else {
        const a = sampleSection(input, distance);
        const b = sampleSection(input, next);
        if (centerline.kind === 'line' && fixedAxis) {
          // ⚡直线固定轴下线性宽为精确线段，三次平滑阶跃宽为精确单段三次 Hermite，无需自适应检验
          edges.push(
            linear
              ? {
                  start: distance,
                  end: next,
                  left: lineEdge(a.left.at, b.left.at),
                  right: lineEdge(a.right.at, b.right.at),
                }
              : {
                  start: distance,
                  end: next,
                  left: hermite(a.left, b.left, next - distance),
                  right: hermite(a.right, b.right, next - distance),
                },
          );
        } else {
          fitSpan(input, a, b, edges, 0);
        }
      }

      if (previous && distance === segment.start && widths.interpolation !== 'step') {
        joinEdges(previous.left, edges[index].left);
        joinEdges(previous.right, edges[index].right);
      }
      distance = next;
      interval++;
    }
  }

  const final = edges.at(-1);
  if (!final)
    return [
      {
        start: start.pullback,
        end: limit,
        left: lineEdge(start.leftAttachment, end.leftAttachment),
        right: lineEdge(start.rightAttachment, end.rightAttachment),
      },
    ];
  attach(edges[0].left, 'from', start.leftAttachment);
  attach(edges[0].right, 'from', start.rightAttachment);
  const before = widths.knots[widths.knots.length - 2];
  if (widths.interpolation === 'step' && end.pullback === 0 && before.width !== widths.knots.at(-1)?.width) {
    if (widths.crossSection === 'normal') {
      const { point: at, tangent } = sampleSegment(spine.segments[spine.segments.length - 1], limit);
      const axis = spine.endAxis;
      const { left, right } = splitWidth(widths, before.width / Math.abs(vector2.cross(axis, tangent)));
      attach(final.left, 'to', point.along(at, axis, left));
      attach(final.right, 'to', point.against(at, axis, right));
    }
    edges.push({
      start: limit,
      end: limit,
      left: lineEdge(final.left.to, end.leftAttachment),
      right: lineEdge(final.right.to, end.rightAttachment),
    });
  } else {
    attach(final.left, 'to', end.leftAttachment);
    attach(final.right, 'to', end.rightAttachment);
  }
  return edges;
};

/** 只对平截口和圆心型端面尝试和弦配对。反向闭合时必须同步反转端弧扫向 */
const reverseCap = (section: ResolvedEndSection): ResolvedEndSection => {
  const command = section.commands[0];
  return {
    ...section,
    leftAttachment: section.rightAttachment,
    rightAttachment: section.leftAttachment,
    commands: [
      command.kind === 'arc'
        ? { ...command, startAngle: command.endAngle, endAngle: command.startAngle }
        : { kind: 'line', to: section.leftAttachment },
    ],
  };
};

const chordSpan = (
  geometry: RibbonGeometry,
  connection: Extract<RibbonConnection, { kind: 'chord' }>,
  end: ResolvedEndSection,
  shorten?: 'left' | 'right',
) => {
  const { start, spine } = geometry;
  const edge = (side: 'left' | 'right', from: Position, to: Position): CubicBezierCurveSegment => ({
    kind: 'cubicBezier',
    from,
    ...chordControls(from, to, shorten === side ? { ...connection, tension: connection.tension / 2 } : connection),
  });
  return {
    start: 0,
    end: spine.length,
    analytic: true,
    left: edge('left', start.leftAttachment, end.leftAttachment),
    right: edge('right', start.rightAttachment, end.rightAttachment),
  };
};

const analyticChord = (ribbon: CanonicalRibbon, geometry: RibbonGeometry) => {
  const { start, end, widths } = geometry;
  const connection = ribbon.connections[0];
  if (ribbon.connections.length !== 1 || connection.kind !== 'chord' || widths.crossSection !== 'normal') return;
  if (widths.knots.length > 2) return;
  const constant = widths.knots[0].width === widths.knots[1].width;
  if (!constant && widths.interpolation === 'step') return;
  const eligible = (cap: RibbonCap) => cap.kind === 'flat' || (cap.kind === 'arc' && 'center' in cap);
  if (!eligible(ribbon.start.cap) || !eligible(ribbon.end.cap)) return;
  if (constant && widths.knots[0].width === 0) return { span: chordSpan(geometry, connection, end), end };

  const tensionPath = connection.tensionSource === 'local' ? ['end', 'tension'] : ['tension'];
  const endCapPath = ribbon.end.tuple ? ['end'] : ['end', 'cap'];
  // 两端控制柄同时越过焦点一倍时，中点成为驻点，继续增大张力会形成环
  if (connection.tension >= 2) throw ribbonError(tensionPath, 'Chord tension must be below 2 to avoid a loop.');
  const departure = capSegments(start, start.rightAttachment).at(0);
  const arrival = capSegments(end, end.leftAttachment).at(0);
  if (departure && arrival && contoursCross(departure, arrival)) {
    throw ribbonError(endCapPath, 'Chord caps must be disjoint.');
  }
  const simple = (span: ReturnType<typeof chordSpan>, arrivalCap: ResolvedEndSection) => {
    const { left, right } = span;
    if (!hasChordWinding(span, start, arrivalCap, connection.focus)) return false;
    const tips: Array<Position> = [];
    if (!departure) tips.push(left.from);
    if (!arrival) tips.push(left.to);
    if (contoursCross(left, right, tips)) return false;
    for (const side of [left, right]) {
      if (departure && contoursCross(departure, side, [side.from])) return false;
      if (arrival && contoursCross(arrival, side, [side.to])) return false;
    }
    return true;
  };
  const direct = chordSpan(geometry, connection, end);
  if (simple(direct, end)) return { span: direct, end };
  const reversed = reverseCap(end);
  const swapped = chordSpan(geometry, connection, reversed);
  if (simple(swapped, reversed)) return { span: swapped, end: reversed };
  if (connection.tensionSource !== undefined)
    throw ribbonError(
      tensionPath,
      'The chord sides cross at the requested tension. Choose a different tension or focus.',
    );

  // 半径相差很大时，交换配对仍可能穿过小端弧。仅收短发生折返的一侧，保留焦点切向
  for (const side of ['left', 'right'] as const) {
    const span = chordSpan(geometry, connection, end, side);
    if (simple(span, end)) return { span, end };
  }
  throw ribbonError(
    ['end'],
    'The chord attachments cannot form a simple contour. Separate the caps or change the focus.',
  );
};

/** 弧长预算无法识别转角内侧或窄腰处的穿透，还需与实际裁切后的带边求交 */
const checkCaps = (ribbon: CanonicalRibbon, geometry: RibbonGeometry, edges: Array<EdgeSpan>) => {
  const { start, end } = geometry;
  const segments = {
    start: capSegments(start, start.rightAttachment),
    end: capSegments(end, end.leftAttachment),
  };
  if (segments.start.some(a => segments.end.some(b => contoursCross(a, b)))) {
    if (end.inward) throw crossingError('end', ribbon.end, geometry);
    if (start.inward) throw crossingError('start', ribbon.start, geometry);
    throw ribbonError(ribbon.end.tuple ? ['end'] : ['end', 'cap'], 'The start and end caps must be disjoint.');
  }
  for (const key of ['start', 'end'] as const) {
    const section = geometry[key];
    if (!section.inward) continue;
    const { leftAttachment, rightAttachment } = section;
    for (const cap of segments[key]) {
      for (const side of ['left', 'right'] as const) {
        const allowed = [side === 'left' ? leftAttachment : rightAttachment];
        let previous: Position | undefined;
        for (const span of edges) {
          const edge = span[side];
          if (
            contoursCross(cap, edge, allowed) ||
            (previous &&
              !point.isEqual(previous, edge.from) &&
              contoursCross(cap, lineEdge(previous, edge.from), allowed))
          ) {
            throw crossingError(key, ribbon[key], geometry);
          }
          previous = edge.to;
        }
      }
    }
  }
};

/** 右侧按反向绘制，阶跃断开的相邻边之间用直线连接 */
const appendEdges = (
  commands: Array<OutlineCommand>,
  edges: Array<EdgeSpan>,
  side: 'left' | 'right',
  open: boolean,
) => {
  const reverse = side === 'right';
  let cursor: Position | undefined;
  for (let index = 0; index < edges.length; index++) {
    const span = edges[reverse ? edges.length - 1 - index : index];
    if (open && span.start === span.end && edges.length > 1 && (index === 0 || index === edges.length - 1)) continue;
    const edge = span[side];
    const from = reverse ? edge.to : edge.from;
    const to = reverse ? edge.from : edge.to;
    if (!cursor) {
      if (open || !reverse) commands.push({ kind: 'move', to: from });
    } else if (!point.isEqual(cursor, from)) commands.push({ kind: 'line', to: from });
    commands.push(
      edge.kind === 'line'
        ? { kind: 'line', to }
        : {
            kind: 'cubic',
            to,
            control1: reverse ? edge.control2 : edge.control1,
            control2: reverse ? edge.control1 : edge.control2,
          },
    );
    cursor = to;
  }
};

/** 仅在实际描边时组装开放侧边，端面上的阶跃只留在填充轮廓中 */
export const edgeCommands = (edges: Array<EdgeSpan>, side: 'left' | 'right') => {
  const commands: Array<MovePathCommand | EdgeCommand> = [];
  appendEdges(commands, edges, side, true);
  return commands;
};

/** 仅在实际描边端帽时组装开放端帽路径，与闭合轮廓绕序一致并包含末端阶跃肩部 */
export const capCommands = (
  outline: RibbonOutline,
  key: EndKey,
): Array<MovePathCommand | ResolvedEndSection['commands'][number]> => {
  const section = outline.caps[key];
  if (key === 'start') return [{ kind: 'move', to: section.rightAttachment }, ...section.commands];
  const lastSpan = outline.edges.at(-1);
  if (outline.edges.length > 1 && lastSpan && lastSpan.start === lastSpan.end) {
    const commands: Array<MovePathCommand | ResolvedEndSection['commands'][number]> = [
      { kind: 'move', to: lastSpan.left.from },
    ];
    if (!point.isEqual(lastSpan.left.from, section.leftAttachment)) {
      commands.push({ kind: 'line', to: section.leftAttachment });
    }
    commands.push(...section.commands);
    if (!point.isEqual(lastSpan.right.from, section.rightAttachment)) {
      commands.push({ kind: 'line', to: lastSpan.right.from });
    }
    return commands;
  }
  return [{ kind: 'move', to: section.leftAttachment }, ...section.commands];
};

/** 拼成单一闭合轮廓，开放侧边不含端面命令 */
export const buildOutline = (ribbon: CanonicalRibbon, geometry: RibbonGeometry): RibbonOutline => {
  const chord = analyticChord(ribbon, geometry);
  const edges = chord ? [chord.span] : fitEdges(geometry);
  if (!chord) checkCaps(ribbon, geometry, edges);
  const endCap = chord?.end ?? geometry.end;
  const commands: Array<OutlineCommand> = [];
  appendEdges(commands, edges, 'left', false);
  commands.push(...endCap.commands);
  appendEdges(commands, edges, 'right', false);
  commands.push(...geometry.start.commands, { kind: 'close' });
  return { commands, edges, caps: { start: geometry.start, end: endCap } };
};

/** 沿带外侧标签沿实际侧边法线放置，解析边以中心线参数对应两侧接点 */
export const sampleEdge = (
  outline: RibbonOutline,
  segment: RibbonSpineSegment,
  distance: number,
  side: 'left' | 'right',
) => {
  const { edges } = outline;
  const span = edges[intervalAt(edges, distance, edge => edge.start)];
  const parameter = span.analytic
    ? curveMetrics.parameterAt(segment.model, distance - span.start)
    : span.end === span.start
      ? 1
      : (distance - span.start) / (span.end - span.start);
  return curve.sampleAt(span[side], parameter);
};
