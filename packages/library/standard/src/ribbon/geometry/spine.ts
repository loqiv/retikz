import { alignAngleSweep, curve, curveMetrics, DEFAULT_EPSILON, lerp, point, vector2 } from '@retikz/math';
import type { CubicSegment, CurveLengthModel, CurveSegment, Position, Vector2 } from '@retikz/math';

import { ribbonError, unitDirection } from '../shared';
import type { CanonicalRibbon, EndKey, RibbonConnection, RibbonEnd } from '../types';
import { intervalAt } from './interval';

/** 原始段号对应的弧长区间和可复用反解表 */
export type RibbonSpineSegment = {
  start: number;
  end: number;
  model: CurveLengthModel;
};

/** 截口轴已定向到流向左侧 */
export type RibbonSpine = {
  segments: Array<RibbonSpineSegment>;
  length: number;
  startAxis: Vector2;
  endAxis: Vector2;
};

type EndGuide = { axis?: Vector2; axisSource?: 'direction' | 'center'; tangent?: Vector2 };

type SegmentInput = {
  index: number;
  last: boolean;
  from: Position;
  to: Position;
  outgoing?: Vector2;
  incoming?: Vector2;
  spline?: CubicSegment;
};

const dominantAxis = (from: Position, to: Position): Vector2 => {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? [dx < 0 ? -1 : 1, 0] : [0, dy < 0 ? -1 : 1];
};

/** 屏幕 y 轴向下，左法线是顺时针法线的反向 */
const leftNormal = ([x, y]: Vector2): Vector2 => [y, -x];

const cutDirection = (direction: Exclude<RibbonEnd['direction'], 'auto'>): Vector2 => {
  switch (direction) {
    case 'vertical':
      return [0, 1];
    case 'horizontal':
      return [1, 0];
    default:
      return unitDirection(direction);
  }
};

/** 截口本身无向。圆心型断面指定带身所在的一侧，末端入射方向与之相反 */
const endGuide = (ribbon: CanonicalRibbon, key: EndKey): EndGuide => {
  const { cap, direction } = ribbon[key];
  const first = key === 'start';
  const index = first ? 0 : ribbon.points.length - 1;
  const { position, tangent } = ribbon.points[index];
  const neighbor = ribbon.points[first ? 1 : index - 1].position;
  let radial: Vector2 | undefined;
  if (cap.kind === 'arc' && 'center' in cap) {
    const unit = vector2.normalizeOrNull(vector2.sub(position, cap.center));
    if (!unit) throw ribbonError([key, 'cap', 'center'], 'The circle center must differ from the endpoint.');
    const inward = cap.side === 'inner' ? vector2.scale(unit, -1) : unit;
    const connection = ribbon.connections[first ? 0 : index - 1];
    if (connection.kind === 'chord' && vector2.dot(vector2.sub(connection.focus, position), inward) <= 0) {
      throw ribbonError([key, 'cap', 'side'], 'The chord focus must lie on the specified side of the circular cap.');
    }
    radial = first ? inward : vector2.scale(inward, -1);
  }
  if (direction === 'auto') {
    return {
      axis: radial && leftNormal(radial),
      axisSource: radial ? 'center' : undefined,
      tangent: tangent ?? radial,
    };
  }

  const axis = cutDirection(direction);
  const normal = vector2.normal(axis);
  const forward = first ? vector2.sub(neighbor, position) : vector2.sub(position, neighbor);
  return {
    axis,
    axisSource: 'direction',
    tangent: tangent ?? (vector2.dot(normal, forward) < 0 ? vector2.scale(normal, -1) : normal),
  };
};

const orientAxis = (guide: EndGuide, tangent: Vector2, key: EndKey): Vector2 => {
  const left = leftNormal(tangent);
  if (!guide.axis) return left;
  const projection = vector2.dot(guide.axis, left);
  if (Math.abs(projection) <= DEFAULT_EPSILON) {
    if (guide.axisSource === 'center') {
      throw ribbonError([key, 'cap', 'center'], 'The centered arc tangent must not be parallel to the spine.');
    }
    throw ribbonError([key, 'direction'], 'The cut axis must cross the local spine tangent.');
  }
  return projection < 0 ? vector2.scale(guide.axis, -1) : guide.axis;
};

/** 圆心在已知切线的法线与弦中垂线交点。无边界切线时用弦作直径 */
const arcSegment = ({ from, to, outgoing, incoming, index, last }: SegmentInput): CurveSegment => {
  const chord = vector2.sub(to, from);
  const length = vector2.length(chord);
  const guide = outgoing ?? incoming;
  let center = lerp(from, to, 0.5);
  let counterClockwise = false;
  if (guide) {
    const axis = vector2.normal(guide);
    const projection = vector2.dot(axis, chord) * (outgoing ? 1 : -1);
    if (Math.abs(projection) <= DEFAULT_EPSILON * length) {
      throw ribbonError(
        last ? ['end', 'curve'] : ['via', index, 'curve'],
        'An arc guide must not be parallel to its chord.',
      );
    }
    const signedRadius = (length * length) / (2 * projection);
    center = point.along(outgoing ? from : to, axis, signedRadius);
    counterClockwise = signedRadius < 0;
  }
  const { start, end } = alignAngleSweep(
    vector2.toAngleDegrees(vector2.sub(from, center)),
    vector2.toAngleDegrees(vector2.sub(to, center)),
    counterClockwise,
  );
  return { kind: 'arc', center, radius: point.distance(from, center), startAngleDeg: start, endAngleDeg: end };
};

/** 和弦中心线和解析侧边共用焦点与张力 */
const chordControls = (
  from: Position,
  to: Position,
  connection: Extract<RibbonConnection, { kind: 'chord' }>,
): CubicSegment => ({
  control1: lerp(from, connection.focus, connection.tension),
  control2: lerp(to, connection.focus, connection.tension),
  to,
});

const buildSegment = (connection: RibbonConnection, input: SegmentInput): CurveSegment => {
  const { from, to, outgoing, incoming, spline } = input;
  switch (connection.kind) {
    case 'line':
      return { kind: 'line', from, to };
    case 'arc':
      return arcSegment(input);
    case 'chord':
      return { kind: 'cubicBezier', from, ...chordControls(from, to, connection) };
    case 'smooth':
    case 's-curve': {
      const length = point.distance(from, to) * connection.tension * (spline ? 1 / 3 : 1);
      // 仅在起止自由端点按主位移轴推导水平/竖直切线；中间无显式切线的途经点沿弦方向平滑通过，避免在多段斜带中突然折转 90°
      const outDir =
        outgoing ??
        (connection.kind === 's-curve' && input.index === 0
          ? dominantAxis(from, to)
          : vector2.normalize(vector2.sub(to, from)));
      const inDir =
        incoming ??
        (connection.kind === 's-curve' && input.last
          ? dominantAxis(from, to)
          : vector2.normalize(vector2.sub(to, from)));
      return {
        kind: 'cubicBezier',
        from,
        to,
        control1:
          spline && !outgoing ? lerp(from, spline.control1, connection.tension) : point.along(from, outDir, length),
        control2:
          spline && !incoming ? lerp(to, spline.control2, connection.tension) : point.against(to, inDir, length),
      };
    }
  }
};

/** 向心样条只依赖当前段及前后各一个相邻结点 */
const localSpline = (points: CanonicalRibbon['points'], index: number) => {
  const first = Math.max(0, index - 1);
  return curve.catmullRomToCubic(
    points.slice(first, index + 3).map(p => p.position),
    1,
  )[index - first];
};

export { chordControls, leftNormal };

/** 每段只建立一次长度模型，标签局部索引与原始入段一一对应 */
export const buildSpine = (ribbon: CanonicalRibbon): RibbonSpine => {
  const { points, connections } = ribbon;
  const start = endGuide(ribbon, 'start');
  const end = endGuide(ribbon, 'end');
  const segments: Array<RibbonSpineSegment> = [];
  let length = 0;
  let previous: Vector2 | undefined;
  for (const [index, connection] of connections.entries()) {
    const from = points[index];
    const to = points[index + 1];
    const last = index === connections.length - 1;
    const inherit =
      connection.kind === 'arc' ||
      connection.kind === 's-curve' ||
      (index > 0 && connections[index - 1].kind === 'line');
    // 穿点样条在首尾重复结点处控制柄趋近于零，默认按相邻弦方向夹持
    const boundary =
      connection.kind === 'smooth' && (index === 0 || last)
        ? vector2.normalize(vector2.sub(to.position, from.position))
        : undefined;
    const outgoing = index === 0 ? (start.tangent ?? boundary) : (from.tangent ?? (inherit ? previous : undefined));
    const nextLine = !last && connections[index + 1].kind === 'line';
    const incoming = last
      ? (end.tangent ?? boundary)
      : (to.tangent ??
        (nextLine ? vector2.normalize(vector2.sub(points[index + 2].position, to.position)) : undefined));
    const segment = buildSegment(connection, {
      index,
      last,
      from: from.position,
      to: to.position,
      outgoing,
      incoming,
      spline: connection.kind === 'smooth' ? localSpline(points, index) : undefined,
    });
    const model = curveMetrics.prepare(segment);
    if (!model || model.length === 0 || !Number.isFinite(length + model.length)) {
      throw ribbonError(
        last ? ['end'] : ['via', index],
        'The ribbon spine must have finite, positive segment lengths.',
      );
    }
    segments.push({ model, start: length, end: length + model.length });
    length += model.length;
    previous = curve.sampleAt(segment, 1).tangent;
  }

  return {
    segments,
    length,
    startAxis: orientAxis(start, curve.sampleAt(segments[0].model.segment, 0).tangent, 'start'),
    endAxis: orientAxis(end, previous!, 'end'),
  };
};

/** 按累计弧长取样，保留原始关键点的精确参数 */
export const sampleSegment = ({ model, start, end }: RibbonSpineSegment, distance: number) =>
  curve.sampleAt(
    model.segment,
    distance <= start ? 0 : distance >= end ? 1 : curveMetrics.parameterAt(model, distance - start),
  );

/** 全局位置恰好命中内部接缝时选择后段 */
export const segmentAt = ({ segments }: RibbonSpine, distance: number): RibbonSpineSegment =>
  segments[intervalAt(segments, distance, segment => segment.start)];
