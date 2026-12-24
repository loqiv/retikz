import type { IRStep } from '@retikz/core';
import type { NumericRange, Position, Vector2 } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber, lerp, point, pointAtArcAngle, vector2 } from '@retikz/math';

import type { DimensionRole, PositionScale } from '../../../../contract';
import {
  contourCellGeometry,
  createProjectionValidator,
  DEFAULT_CURVE_SAMPLES,
  requireCellInterval,
} from '../../../../contract';
import {
  BuiltinPlotCoordinate,
  Polar2DCellProjectionSchema,
  Polar2DSegmentProjectionSchema,
  PolarInterpolation,
} from '../../../../schemas';
import type { Polar1DCoordinateFrame, PolarCoordinateFrame } from './types';

/** 将极坐标输出空间点转为屏幕点；角度或半径非有限时返回 null 供 mark lowering 跳过 */
const polarPoint = (center: Position, angleDeg: number, radius: number): Position | null =>
  isFiniteNumber(angleDeg) && isFiniteNumber(radius) ? pointAtArcAngle(center, radius, angleDeg) : null;

/** 创建二维极坐标运行时坐标帧所需的已解析参数 */
export type InputPolarCoordinate = {
  /** 圆心（屏幕坐标） */
  center: Position;
  /** 内半径（user units） */
  innerRadius: number;
  /** 外半径（user units） */
  outerRadius: number;
  /** 角向起始角（度） */
  startAngle: number;
  /** 角向终止角（度） */
  endAngle: number;
  /** 固定半径边界与插值敏感 mark 共用的已解析连接空间 */
  interpolation: PolarInterpolation;
  /** 固定半径 chord 边界使用的有序角向结构骨架，单位为度 */
  angularSkeleton: ReadonlyArray<number>;
  /** angle 位置 scale */
  primary: PositionScale;
  /** radius 位置 scale */
  secondary: PositionScale;
};

/** 截取映射范围内的骨架并保留端点；按参数方向遍历，不推断最短跨缝路径 */
const polarSegmentAngles = (skeleton: ReadonlyArray<number>, start: number, end: number): Array<number> => {
  const low = Math.min(start, end);
  const high = Math.max(start, end);
  const middle = [...new Set(skeleton)].filter(angle => angle > low && angle < high);
  middle.sort((a, b) => (start <= end ? a - b : b - a));
  return [start, ...middle, end];
};

/** 判断两个角度（度）在圆周上是否指向同一方向（余弦与正弦分量差均在 DEFAULT_EPSILON 内） */
export const isPolarDirectionEqual = (left: number, right: number): boolean => {
  const leftRadians = left * DEG_TO_RAD;
  const rightRadians = right * DEG_TO_RAD;

  return (
    Math.abs(Math.cos(leftRadians) - Math.cos(rightRadians)) <= DEFAULT_EPSILON &&
    Math.abs(Math.sin(leftRadians) - Math.sin(rightRadians)) <= DEFAULT_EPSILON
  );
};

/** 判断非零角向跨度的起止角度是否方向重合（形成闭合圆周） */
export const isClosedPolarSweep = (startAngle: number, endAngle: number): boolean =>
  Math.abs(endAngle - startAngle) > DEFAULT_EPSILON && isPolarDirectionEqual(startAngle, endAngle);

type PolarChordSegment = {
  startAngle: number;
  endAngle: number;
  ratio: number;
};

/** 在 angular skeleton 中定位合成角度所属的直弦段 */
const polarChordSegmentOf = (input: InputPolarCoordinate, thetaDeg: number): PolarChordSegment | null => {
  if (!Number.isFinite(thetaDeg) || input.angularSkeleton.length < 2) return null;

  const sweep = input.endAngle - input.startAngle;
  if (Math.abs(sweep) <= DEFAULT_EPSILON) return null;

  const direction = Math.sign(sweep);
  const sweepSpan = Math.abs(sweep);
  const skeleton = input.angularSkeleton
    .map(angle => ({ angle, distance: direction * (angle - input.startAngle) }))
    .sort((left, right) => left.distance - right.distance);
  let targetDistance = direction * (thetaDeg - input.startAngle);
  if (isClosedPolarSweep(input.startAngle, input.endAngle)) {
    targetDistance = ((targetDistance % sweepSpan) + sweepSpan) % sweepSpan;
    const extended = [
      {
        angle: skeleton[skeleton.length - 1].angle - sweep,
        distance: skeleton[skeleton.length - 1].distance - sweepSpan,
      },
      ...skeleton,
      { angle: skeleton[0].angle + sweep, distance: skeleton[0].distance + sweepSpan },
    ];

    for (let index = 0; index < extended.length - 1; index += 1) {
      const start = extended[index];
      const end = extended[index + 1];
      if (targetDistance < start.distance - DEFAULT_EPSILON || targetDistance > end.distance + DEFAULT_EPSILON) {
        continue;
      }

      const span = end.distance - start.distance;
      if (span <= DEFAULT_EPSILON) return null;

      return { startAngle: start.angle, endAngle: end.angle, ratio: (targetDistance - start.distance) / span };
    }

    return null;
  }

  const first = skeleton[0];
  const last = skeleton[skeleton.length - 1];
  const startIndex =
    targetDistance <= first.distance
      ? 0
      : targetDistance >= last.distance
        ? skeleton.length - 2
        : skeleton.findIndex(
            (entry, index) => index < skeleton.length - 1 && targetDistance <= skeleton[index + 1].distance,
          );
  if (startIndex < 0) return null;

  const start = skeleton[startIndex];
  const end = skeleton[startIndex + 1];
  const span = end.distance - start.distance;
  if (span <= DEFAULT_EPSILON) return null;

  return { startAngle: start.angle, endAngle: end.angle, ratio: (targetDistance - start.distance) / span };
};

/** 直弦段沿数值角度增加方向的屏幕单位切向 */
const polarChordTangent = (input: InputPolarCoordinate, segment: PolarChordSegment): Position | null => {
  const start = polarPoint(input.center, segment.startAngle, 1);
  const end = polarPoint(input.center, segment.endAngle, 1);
  if (start === null || end === null) return null;

  const numericDirection = Math.sign(segment.endAngle - segment.startAngle);

  return vector2.normalizeOrNull(
    [(end[0] - start[0]) * numericDirection, (end[1] - start[1]) * numericDirection],
    DEFAULT_EPSILON,
  );
};

/** 极坐标投影在映射后参数处的局部切向，尖点不选择任意一侧 */
const polarTangentAt = (
  input: InputPolarCoordinate,
  role: DimensionRole,
  values: ReadonlyArray<number>,
): Position | null => {
  const [theta, radius] = values;
  if (!Number.isFinite(theta) || !Number.isFinite(radius)) return null;
  if (role === 'x' && Math.abs(radius) <= DEFAULT_EPSILON) return null;
  if (input.interpolation === PolarInterpolation.Chord && input.primary.step > 0) {
    const segment = polarChordSegmentOf(input, theta);
    if (segment) {
      if (role === 'y') {
        const start = pointAtArcAngle([0, 0], 1, segment.startAngle);
        const end = pointAtArcAngle([0, 0], 1, segment.endAngle);
        return lerp(start, end, segment.ratio);
      }
      if (role !== 'x') return null;
      const tangent = polarChordTangent(input, segment);
      if (!tangent) return null;
      if (Math.abs(segment.ratio) <= DEFAULT_EPSILON || Math.abs(segment.ratio - 1) <= DEFAULT_EPSILON) {
        const delta = Math.abs(segment.endAngle - segment.startAngle) * 1e-5;
        const before = polarChordSegmentOf(input, theta - delta);
        const after = polarChordSegmentOf(input, theta + delta);
        const left = before && polarChordTangent(input, before);
        const right = after && polarChordTangent(input, after);
        if (!left || !right || point.distance(left, right) > DEFAULT_EPSILON) return null;
      }
      return [tangent[0] * Math.sign(radius), tangent[1] * Math.sign(radius)];
    }
  }
  const radians = theta * DEG_TO_RAD;
  switch (role) {
    case 'x':
      return [-radius * Math.sin(radians), radius * Math.cos(radians)];
    case 'y':
      return [Math.cos(radians), Math.sin(radians)];
    default:
      return null;
  }
};

/** 直弦段背离圆心的屏幕单位法向 */
const polarChordOutwardNormal = (input: InputPolarCoordinate, segment: PolarChordSegment): Readonly<Vector2> | null => {
  const start = polarPoint(input.center, segment.startAngle, 1);
  const end = polarPoint(input.center, segment.endAngle, 1);
  if (start === null || end === null) return null;

  const edge = [end[0] - start[0], end[1] - start[1]] as const;
  const candidate = vector2.normalizeOrNull([edge[1], -edge[0]], DEFAULT_EPSILON);
  if (candidate === null) return null;

  const midpoint = [(start[0] + end[0]) / 2 - input.center[0], (start[1] + end[1]) / 2 - input.center[1]] as const;
  const orientation = midpoint[0] * candidate[0] + midpoint[1] * candidate[1] >= 0 ? 1 : -1;

  return [candidate[0] * orientation, candidate[1] * orientation];
};

/** 取得角度顶点两侧可能参与 containment 的直弦段 */
const polarChordSegmentsAround = (input: InputPolarCoordinate, thetaDeg: number): ReadonlyArray<PolarChordSegment> => {
  const sampleOffset = Math.max(DEFAULT_EPSILON * 10, Math.abs(input.endAngle - input.startAngle) * 1e-9);
  const segments: Array<PolarChordSegment> = [];

  for (const sampleAngle of [thetaDeg, thetaDeg - sampleOffset, thetaDeg + sampleOffset]) {
    const segment = polarChordSegmentOf(input, sampleAngle);
    if (
      segment !== null &&
      !segments.some(
        existing =>
          Math.abs(existing.startAngle - segment.startAngle) <= DEFAULT_EPSILON &&
          Math.abs(existing.endAngle - segment.endAngle) <= DEFAULT_EPSILON,
      )
    ) {
      segments.push(segment);
    }
  }

  return segments;
};

/** 把 Point 的屏幕法向 extent 保守换算为离散 chord role 单位 */
const polarChordGlyphExtentInRoleUnits = (
  input: InputPolarCoordinate,
  role: DimensionRole,
  mappedRoles: ReadonlyArray<number>,
  screenExtent: number,
): number | null => {
  const [thetaDeg, radius] = mappedRoles;
  if (!Number.isFinite(thetaDeg) || !Number.isFinite(radius)) return null;

  const segments = polarChordSegmentsAround(input, thetaDeg);
  if (segments.length === 0) return null;

  const roleExtents = segments.flatMap(segment => {
    const start = polarPoint(input.center, segment.startAngle, role === 'x' ? radius : 1);
    const end = polarPoint(input.center, segment.endAngle, role === 'x' ? radius : 1);
    if (start === null || end === null) return [];
    if (role === 'x') {
      const chordLength = point.distance(start, end);
      const angleSpan = Math.abs(segment.endAngle - segment.startAngle);

      return chordLength <= DEFAULT_EPSILON || angleSpan <= DEFAULT_EPSILON
        ? []
        : [(screenExtent * angleSpan) / chordLength];
    }

    if (role === 'y') {
      const outwardNormal = polarChordOutwardNormal(input, segment);
      if (outwardNormal === null) return [];

      const radialVector = [start[0] - input.center[0], start[1] - input.center[1]] as const;
      const screenUnitsPerRoleUnit = Math.abs(radialVector[0] * outwardNormal[0] + radialVector[1] * outwardNormal[1]);

      return screenUnitsPerRoleUnit <= DEFAULT_EPSILON ? [] : [screenExtent / screenUnitsPerRoleUnit];
    }

    return [];
  });

  return roleExtents.length === 0 ? null : Math.max(...roleExtents);
};

/** 离散 chord 模式把类别间合成角度投影到相邻结构顶点的屏幕直线 */
const projectPolarChord = (input: InputPolarCoordinate, thetaDeg: number, radius: number): Position | null => {
  const segment = polarChordSegmentOf(input, thetaDeg);
  if (segment === null) return null;

  const start = polarPoint(input.center, segment.startAngle, radius);
  const end = polarPoint(input.center, segment.endAngle, radius);
  return start === null || end === null ? null : lerp(start, end, segment.ratio);
};

/** 按给定插值策略投影极坐标下两个映射角色端点之间的折线或圆弧采样点 */
const projectPolarSegmentWith = (
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null,
  angularSkeleton: ReadonlyArray<number>,
  from: ReadonlyArray<number>,
  to: ReadonlyArray<number>,
  interpolation: PolarInterpolation,
): Array<Position> | null => {
  if (from[0] === to[0]) {
    const start = projectMappedRoles(from);
    const end = projectMappedRoles(to);
    return start && end ? [start, end] : null;
  }
  const angles =
    interpolation === PolarInterpolation.Polar
      ? Array.from(
          { length: DEFAULT_CURVE_SAMPLES + 2 },
          (_, index) => from[0] + ((to[0] - from[0]) * index) / (DEFAULT_CURVE_SAMPLES + 1),
        )
      : polarSegmentAngles(angularSkeleton, from[0], to[0]);
  const points: Array<Position> = [];
  for (const angle of angles) {
    const ratio = (angle - from[0]) / (to[0] - from[0]);
    const projected = projectMappedRoles([angle, from[1] + (to[1] - from[1]) * ratio]);
    if (!projected) return null;
    points.push(projected);
  }
  return points;
};

/** Polar2D 伴生单元投影通道到 `projectCell` 参数键的映射表 */
export const POLAR_CELL_PROJECTION_CHANNELS: Readonly<Record<string, string>> = { 'polar.pull': 'pull' };

const validatePolarCellProjection = createProjectionValidator(
  Polar2DCellProjectionSchema,
  BuiltinPlotCoordinate.Polar2D,
  'cell',
);

const validatePolarSegmentProjection = createProjectionValidator(
  Polar2DSegmentProjectionSchema,
  BuiltinPlotCoordinate.Polar2D,
  'segment',
);

/** 创建二维极坐标运行时坐标帧；按屏幕 y 向下、`0°` 指向 `+x`、`90°` 指向 `+y` 投影，并支持 `sector` 与直弦 `contour` 单元投影 */
export const createPolarCoordinate = (input: InputPolarCoordinate): PolarCoordinateFrame => {
  const projectPolar = (thetaDeg: number, radius: number): Position | null =>
    polarPoint(input.center, thetaDeg, radius);

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const theta = input.primary.coordinate(values[0]);
    const radius = input.secondary.coordinate(values[1]);
    return Number.isFinite(theta) && Number.isFinite(radius) ? [theta, radius] : null;
  };

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => {
    const [thetaDeg, radius] = values;
    if (input.interpolation === PolarInterpolation.Chord && input.primary.step > 0) {
      return projectPolarChord(input, thetaDeg, radius) ?? projectPolar(thetaDeg, radius);
    }

    return projectPolar(thetaDeg, radius);
  };

  const project = (angleValue: unknown, radiusValue: unknown): Position | null => {
    const mapped = mapRoles([angleValue, radiusValue]);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Polar2D,
    plotAreaGeometry: { position: input.center, shape: 'circle', minimumSize: input.outerRadius * 2 },
    roles: ['x', 'y'],
    center: input.center,
    innerRadius: input.innerRadius,
    outerRadius: input.outerRadius,
    startAngle: input.startAngle,
    endAngle: input.endAngle,
    interpolation: input.interpolation,
    angularSkeleton: input.angularSkeleton,
    primary: input.primary,
    secondary: input.secondary,
    roleScales: { x: input.primary, y: input.secondary },
    project,
    projectRoles: values => project(values[0], values[1]),
    mapRoles,
    projectMappedRoles,
    supportsClosedPath: true,
    defaultPathClosed: true,
    supportsAxisMonotoneCurve: false,
    validateCellProjection: validatePolarCellProjection,
    validateSegmentProjection: validatePolarSegmentProjection,
    cellProjectionChannels: POLAR_CELL_PROJECTION_CHANNELS,
    projectSegment: (from, to, options) => {
      const interpolation =
        (options?.projection?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      return projectPolarSegmentWith(projectMappedRoles, input.angularSkeleton, from, to, interpolation);
    },
    projectPolyline: (vertices, options) => {
      const interpolation =
        (options?.projection?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      if (interpolation !== PolarInterpolation.Polar) {
        const out: Array<Position> = [];
        for (const vertex of vertices) {
          const projected = projectMappedRoles(vertex);
          if (projected !== null) out.push(projected);
        }
        return out;
      }

      if (vertices.length < 2) {
        const out: Array<Position> = [];
        for (const vertex of vertices) {
          const projected = projectPolar(vertex[0], vertex[1]);
          if (projected !== null) out.push(projected);
        }
        return out;
      }

      const points: Array<Position> = [];
      const first = vertices[0];
      const firstProjected = projectPolar(first[0], first[1]);
      if (firstProjected !== null) points.push(firstProjected);

      const sampleSegment = (fromTheta: number, fromRadius: number, toTheta: number, toRadius: number): void => {
        for (let step = 1; step <= DEFAULT_CURVE_SAMPLES + 1; step += 1) {
          const t = step / (DEFAULT_CURVE_SAMPLES + 1);
          const projected = projectPolar(
            fromTheta + (toTheta - fromTheta) * t,
            fromRadius + (toRadius - fromRadius) * t,
          );
          if (projected !== null) points.push(projected);
        }
      };

      for (let i = 1; i < vertices.length; i += 1) {
        const a = vertices[i - 1];
        const b = vertices[i];
        sampleSegment(a[0], a[1], b[0], b[1]);
      }

      if (options?.closed) {
        const last = vertices[vertices.length - 1];
        let closureTheta = first[0];
        if (isClosedPolarSweep(input.startAngle, input.endAngle)) {
          const [angleStart, angleEnd] = input.primary.range();
          if (angleEnd > angleStart) {
            while (closureTheta <= last[0] + DEFAULT_EPSILON) closureTheta += 360;
          } else {
            while (closureTheta >= last[0] - DEFAULT_EPSILON) closureTheta -= 360;
          }
        }
        sampleSegment(last[0], last[1], closureTheta, first[1]);
      }

      return points;
    },
    tangentAt: (role, values) => polarTangentAt(input, role, values),
    placementBoundary: {
      isCyclic: role => role === 'x' && isClosedPolarSweep(input.startAngle, input.endAngle),
      unitNormal: (role, mappedRoles) => {
        const theta = mappedRoles[0];
        if (!Number.isFinite(theta)) return null;
        if (input.interpolation === PolarInterpolation.Chord && input.primary.step > 0) {
          const segment = polarChordSegmentOf(input, theta);
          if (segment !== null) {
            switch (role) {
              case 'x':
                return polarChordTangent(input, segment);
              case 'y':
                return polarChordOutwardNormal(input, segment);
              default:
                return null;
            }
          }
        }

        const radians = theta * DEG_TO_RAD;
        switch (role) {
          case 'x':
            return [-Math.sin(radians), Math.cos(radians)];
          case 'y':
            return [Math.cos(radians), Math.sin(radians)];
          default:
            return null;
        }
      },
      glyphExtentInRoleUnits: (role, mappedRoles, screenExtent) => {
        if (input.interpolation === PolarInterpolation.Chord && input.primary.step > 0) {
          const chordExtent = polarChordGlyphExtentInRoleUnits(input, role, mappedRoles, screenExtent);
          if (chordExtent !== null) return chordExtent;
        }

        if (role === 'y') return screenExtent;
        if (role !== 'x') return null;

        const radius = Math.abs(mappedRoles[1]);
        return !Number.isFinite(radius) || radius <= screenExtent
          ? null
          : (Math.asin(screenExtent / radius) * 180) / Math.PI;
      },
    },
    projectPolar,
    projectCell: (cell, options) => {
      const [rawStartAngle, rawEndAngle] = requireCellInterval(cell, 'x');
      const [r0, r1] = requireCellInterval(cell, 'y');
      if (Math.abs(rawEndAngle - rawStartAngle) < DEFAULT_EPSILON || Math.abs(r1 - r0) < DEFAULT_EPSILON) {
        return null;
      }

      let startAngle = rawStartAngle;
      let endAngle = rawEndAngle;
      const padAngle = options?.projection?.padAngle;
      if (isFiniteNumber(padAngle) && padAngle > 0) {
        const sweep = endAngle - startAngle;
        const maxInset = Math.max(0, Math.abs(sweep) - 1e-6);
        const inset = Math.min(padAngle, maxInset);
        if (inset > 0) {
          const direction = sweep >= 0 ? 1 : -1;
          startAngle += (direction * inset) / 2;
          endAngle -= (direction * inset) / 2;
        }
      }

      const [innerRadius, outerRadius] = r0 <= r1 ? [r0, r1] : [r1, r0];
      const rawPull = options?.projection?.pull;
      const pull = isFiniteNumber(rawPull) && rawPull > 0 ? rawPull : 0;
      const center = pull === 0 ? input.center : pointAtArcAngle(input.center, pull, (startAngle + endAngle) / 2);
      const interpolation =
        (options?.projection?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      if (options?.connection !== 'straight' && interpolation === PolarInterpolation.Polar) {
        const [sectorStart, sectorEnd] = startAngle <= endAngle ? [startAngle, endAngle] : [endAngle, startAngle];
        const midAngle = (sectorStart + sectorEnd) / 2;
        const midRadius = (innerRadius + outerRadius) / 2;
        const params: {
          innerRadius: number;
          outerRadius: number;
          startAngle: number;
          endAngle: number;
          cornerRadius?: number;
        } = {
          innerRadius,
          outerRadius,
          startAngle: sectorStart,
          endAngle: sectorEnd,
        };
        if (options?.cornerRadius !== undefined) params.cornerRadius = options.cornerRadius;
        return {
          position: center,
          anchor: pointAtArcAngle(center, midRadius, midAngle),
          shape: {
            type: 'sector',
            params,
          },
        };
      }

      const fullSweep = options?.connection !== 'straight' && isClosedPolarSweep(startAngle, endAngle);
      const angles =
        options?.connection === 'straight'
          ? [startAngle, endAngle]
          : fullSweep
            ? [...input.angularSkeleton].sort((a, b) => (startAngle <= endAngle ? a - b : b - a))
            : polarSegmentAngles(input.angularSkeleton, startAngle, endAngle);
      if ((fullSweep && angles.length < 3) || (!fullSweep && angles.length < 2)) {
        return null;
      }

      const collapsedInnerBoundary = Math.abs(innerRadius) <= DEFAULT_EPSILON;
      const projectBoundary = (angle: number, radius: number): Position | null => {
        const projected = projectMappedRoles([angle, radius]);
        return projected
          ? [projected[0] + center[0] - input.center[0], projected[1] + center[1] - input.center[1]]
          : null;
      };
      const innerPoints = collapsedInnerBoundary
        ? fullSweep
          ? []
          : [center]
        : angles.map(angle => projectBoundary(angle, innerRadius));
      const points = [
        ...innerPoints,
        ...[...angles].reverse().map(angle => projectBoundary(angle, outerRadius)),
      ].filter((candidate): candidate is Position => candidate !== null);
      return contourCellGeometry(points, options?.cornerRadius);
    },
  };
};

/** 将固定半径的极坐标边界下沉为 Core Path 步骤序列；`polar` 模式生成圆或圆弧，`chord` 模式沿角向骨架生成折线，顶点数不足时返回 `null` */
export const polarFixedRadiusSteps = (
  frame: PolarCoordinateFrame,
  radius: number,
  interpolation: PolarInterpolation = frame.interpolation,
  angleSpan: NumericRange = [frame.startAngle, frame.endAngle],
): Array<IRStep> | null => {
  const [startAngle, endAngle] = angleSpan;
  if (interpolation === PolarInterpolation.Polar) {
    if (isClosedPolarSweep(startAngle, endAngle)) {
      return [
        { type: 'step', kind: 'move', to: frame.center },
        { type: 'step', kind: 'circlePath', radius },
      ];
    }

    const start = frame.projectPolar(startAngle, radius);
    if (start === null) return null;

    return [
      { type: 'step', kind: 'move', to: start },
      {
        type: 'step',
        kind: 'arc',
        startAngle,
        endAngle,
        radius,
        center: frame.center,
      },
    ];
  }

  const closed = isClosedPolarSweep(startAngle, endAngle);
  const angles = frame.angularSkeleton.filter(angle =>
    endAngle >= startAngle
      ? angle >= startAngle - DEFAULT_EPSILON && angle <= endAngle + DEFAULT_EPSILON
      : angle <= startAngle + DEFAULT_EPSILON && angle >= endAngle - DEFAULT_EPSILON,
  );
  if ((closed && angles.length < 3) || (!closed && angles.length < 2)) return null;

  const points = angles
    .map(angle => frame.projectPolar(angle, radius))
    .filter((candidate): candidate is Position => candidate !== null);
  if ((closed && points.length < 3) || (!closed && points.length < 2)) return null;

  const steps: Array<IRStep> = [
    { type: 'step', kind: 'move', to: points[0] },
    ...points.slice(1).map((position): IRStep => ({ type: 'step', kind: 'line', to: position })),
  ];
  if (closed) steps.push({ type: 'step', kind: 'cycle' });

  return steps;
};

/** 创建一维极坐标运行时坐标帧所需的已解析参数 */
export type InputPolar1DCoordinate = {
  /** 圆心（屏幕坐标） */
  center: Position;
  /** 固定圆周半径（user units） */
  radius: number;
  /** 角向起始角（度） */
  startAngle: number;
  /** 角向终止角（度） */
  endAngle: number;
  /** 角向 scale 是否连续 */
  continuousAngle: boolean;
  /** angle 位置 scale */
  primary: PositionScale;
};

/** 创建一维极坐标运行时坐标帧；将单一 `x` 角色映射为角向并投影到固定半径圆周，不提供 `projectCell` */
export const createPolar1DCoordinate = (input: InputPolar1DCoordinate): Polar1DCoordinateFrame => {
  const projectPolar = (thetaDeg: number, radius: number): Position | null =>
    polarPoint(input.center, thetaDeg, radius);

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const theta = input.primary.coordinate(values[0]);
    return Number.isFinite(theta) ? [theta] : null;
  };

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => projectPolar(values[0], input.radius);

  const projectRoles = (values: ReadonlyArray<unknown>): Position | null => {
    const mapped = mapRoles(values);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Polar1D,
    supportsPlotArea: false,
    roles: ['x'],
    center: input.center,
    radius: input.radius,
    startAngle: input.startAngle,
    endAngle: input.endAngle,
    continuousAngle: input.continuousAngle,
    primary: input.primary,
    roleScales: { x: input.primary },
    projectPolar,
    project: primaryValue => projectRoles([primaryValue]),
    projectRoles,
    mapRoles,
    projectMappedRoles,
    projectSegment: (from, to) => {
      const angles = input.continuousAngle
        ? Array.from(
            { length: DEFAULT_CURVE_SAMPLES + 2 },
            (_, index) => from[0] + ((to[0] - from[0]) * index) / (DEFAULT_CURVE_SAMPLES + 1),
          )
        : polarSegmentAngles(
            input.primary.domain().map(value => input.primary.coordinate(value)),
            from[0],
            to[0],
          );
      const points: Array<Position> = [];
      for (const angle of angles) {
        const projected = projectMappedRoles([angle]);
        if (!projected) return null;
        points.push(projected);
      }
      return points;
    },
    tangentAt: (role, values) => {
      if (role !== 'x' || !Number.isFinite(values[0]) || Math.abs(input.radius) <= DEFAULT_EPSILON) return null;
      const radians = values[0] * DEG_TO_RAD;
      return [-input.radius * Math.sin(radians), input.radius * Math.cos(radians)];
    },
    placementBoundary: {
      isCyclic: role => role === 'x' && isClosedPolarSweep(input.startAngle, input.endAngle),
      unitNormal: (role, mappedRoles) => {
        if (role !== 'x' || !Number.isFinite(mappedRoles[0])) return null;
        const radians = mappedRoles[0] * DEG_TO_RAD;
        return [-Math.sin(radians), Math.cos(radians)];
      },
      glyphExtentInRoleUnits: (role, _mappedRoles, screenExtent) =>
        role !== 'x' || input.radius <= screenExtent ? null : (Math.asin(screenExtent / input.radius) * 180) / Math.PI,
    },
  };
};
