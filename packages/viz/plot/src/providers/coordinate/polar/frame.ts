import type { PathCommand } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber, pointAtArcAngle } from '@retikz/math';

import type { PositionScale } from '../../../contract';
import {
  buildContourCellGeometry,
  pointsToLineCommands,
  requireCellInterval,
  sampleCurveCommands,
  stitchPathCommands,
} from '../../../geometry';
import { BuiltinPlotCoordinate, PolarInterpolation, ProjectionMode } from '../../../schemas';
import type { InputPolarCoordinate } from './chord';
import {
  isClosedPolarSweep,
  isPolarDirectionEqual,
  polarChordGlyphExtentInRoleUnits,
  polarChordOutwardNormal,
  polarChordSegmentOf,
  polarChordTangent,
  polarPoint,
  polarSegmentAngles,
  polarTangentAt,
  preparePolarSkeleton,
  projectPolarChord,
} from './chord';
import type { Polar1DCoordinateFrame, PolarCoordinateFrame } from './types';

export type { InputPolarCoordinate } from './chord';

/** 发射定半径极坐标圆弧段命令；扫角超过单圈时拆分为 ≤ 180° 有向弧段，防止单弧归一化截断多圈路径 */
const emitPolarArcSegmentCommands = (
  center: Position,
  radius: number,
  startAngle: number,
  endAngle: number,
): Array<PathCommand> | null => {
  const start = polarPoint(center, startAngle, radius);
  if (start === null) return null;
  const delta = endAngle - startAngle;
  const absDelta = Math.abs(delta);
  const cx = center[0];
  const cy = center[1];
  const counterClockwise = delta < 0 ? true : undefined;

  if (absDelta <= 360 + DEFAULT_EPSILON) {
    return [
      { kind: 'move', to: start },
      {
        kind: 'arc',
        center: [cx, cy],
        radius,
        startAngle,
        endAngle,
        ...(counterClockwise !== undefined ? { counterClockwise } : {}),
      },
    ];
  }

  const chunkCount = Math.ceil(absDelta / 180);
  const step = delta / chunkCount;
  const commands: Array<PathCommand> = [{ kind: 'move', to: start }];
  for (let index = 0; index < chunkCount; index += 1) {
    const chunkStart = startAngle + step * index;
    const chunkEnd = index === chunkCount - 1 ? endAngle : startAngle + step * (index + 1);
    commands.push({
      kind: 'arc',
      center: [cx, cy],
      radius,
      startAngle: chunkStart,
      endAngle: chunkEnd,
      ...(counterClockwise !== undefined ? { counterClockwise } : {}),
    });
  }
  return commands;
};

/** 以 O(1) 模运算计算闭合回连目标角，防止极大有限角死循环或多余整圈回绕 */
const calculatePolarClosureAngle = (firstAngle: number, lastAngle: number, increasing: boolean): number | null => {
  if (!Number.isFinite(firstAngle) || !Number.isFinite(lastAngle)) return null;
  if (isPolarDirectionEqual(firstAngle, lastAngle)) return lastAngle;

  if (increasing) {
    const turns = Math.floor((lastAngle - firstAngle + DEFAULT_EPSILON) / 360) + 1;
    const wrapped = firstAngle + turns * 360;
    return Number.isFinite(wrapped) && wrapped > lastAngle + DEFAULT_EPSILON ? wrapped : null;
  }

  const turns = Math.floor((firstAngle - lastAngle + DEFAULT_EPSILON) / 360) + 1;
  const wrapped = firstAngle - turns * 360;
  return Number.isFinite(wrapped) && wrapped < lastAngle - DEFAULT_EPSILON ? wrapped : null;
};

/** 按生效插值策略投影极坐标下两个映射角色端点之间的 `PathCommand` 曲线（`polar` 等半径走精确 `arc`、螺旋走拟合 `cubic`，`chord` 走保尖角骨架折线） */
const projectPolarSegmentWith = (
  input: InputPolarCoordinate,
  projectFor: (thetaDeg: number, radius: number, interpolation: PolarInterpolation) => Position | null,
  from: ReadonlyArray<number>,
  to: ReadonlyArray<number>,
  interpolation: PolarInterpolation,
): Array<PathCommand> | null => {
  const [theta0, r0] = from;
  const [theta1, r1] = to;
  if (!isFiniteNumber(theta0) || !isFiniteNumber(r0) || !isFiniteNumber(theta1) || !isFiniteNumber(r1)) {
    return null;
  }

  if (Math.abs(theta1 - theta0) <= DEFAULT_EPSILON) {
    const start = projectFor(theta0, r0, interpolation);
    const end = projectFor(theta1, r1, interpolation);
    return start && end
      ? [
          { kind: 'move', to: start },
          { kind: 'line', to: end },
        ]
      : null;
  }

  if (interpolation === PolarInterpolation.Chord) {
    const angles = polarSegmentAngles(input.angularSkeleton, theta0, theta1);
    const points: Array<Position> = [];
    for (const angle of angles) {
      const ratio = (angle - theta0) / (theta1 - theta0);
      const projected = projectFor(angle, r0 + (r1 - r0) * ratio, PolarInterpolation.Chord);
      if (projected === null) return null;
      points.push(projected);
    }
    return pointsToLineCommands(points, false);
  }

  if (Math.abs(r1 - r0) <= DEFAULT_EPSILON && r0 > DEFAULT_EPSILON) {
    return emitPolarArcSegmentCommands(input.center, r0, theta0, theta1);
  }

  const start = polarPoint(input.center, theta0, r0);
  const end = polarPoint(input.center, theta1, r1);
  if (start === null || end === null) return null;

  return sampleCurveCommands(t =>
    t === 0 ? start : t === 1 ? end : polarPoint(input.center, theta0 + (theta1 - theta0) * t, r0 + (r1 - r0) * t),
  );
};

/** 创建二维极坐标运行时坐标帧；按屏幕 y 向下、`0°` 指向 `+x`、`90°` 指向 `+y` 投影，并支持 `sector` 与直弦 `contour` 单元投影 */
export const createPolarCoordinate = (input: InputPolarCoordinate): PolarCoordinateFrame => {
  const preparedSkeleton = preparePolarSkeleton(input);

  const projectPolar = (thetaDeg: number, radius: number): Position | null =>
    polarPoint(input.center, thetaDeg, radius);

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const theta = input.primary.map(values[0]);
    const radius = input.secondary.map(values[1]);
    return Number.isFinite(theta) && Number.isFinite(radius) ? [theta, radius] : null;
  };

  const projectForInterpolation = (
    thetaDeg: number,
    radius: number,
    interpolation: PolarInterpolation,
  ): Position | null =>
    interpolation === PolarInterpolation.Chord && input.primary.step > 0
      ? (projectPolarChord(input, thetaDeg, radius, preparedSkeleton) ?? projectPolar(thetaDeg, radius))
      : projectPolar(thetaDeg, radius);

  const projectPoint = (mappedValues: ReadonlyArray<number>): Position | null =>
    projectForInterpolation(mappedValues[0], mappedValues[1], input.interpolation);
  const cyclicAngle = isClosedPolarSweep(input.startAngle, input.endAngle);
  const isDiscreteChord = input.interpolation === PolarInterpolation.Chord && input.primary.step > 0;

  return {
    type: BuiltinPlotCoordinate.Polar2D,
    plotAreaGeometry: { position: input.center, shape: 'circle', minimumSize: input.outerRadius * 2 },
    roles: {
      x: {
        scale: input.primary,
        cyclic: cyclicAngle,
        tangentAt: mappedValues => polarTangentAt(input, 'x', mappedValues, preparedSkeleton),
        boundaryNormalAt: mappedValues => {
          const theta = mappedValues[0];
          if (!Number.isFinite(theta)) return null;
          if (isDiscreteChord) {
            const segment = polarChordSegmentOf(input.startAngle, theta, preparedSkeleton);
            if (segment !== null) return polarChordTangent(input.center, segment);
          }
          const radians = theta * DEG_TO_RAD;
          return [-Math.sin(radians), Math.cos(radians)];
        },
        screenExtentToRoleUnits: (mappedValues, screenExtent) => {
          if (isDiscreteChord) {
            const chordExtent = polarChordGlyphExtentInRoleUnits(
              input,
              'x',
              mappedValues,
              screenExtent,
              preparedSkeleton,
            );
            if (chordExtent !== null) return chordExtent;
          }
          const radius = Math.abs(mappedValues[1]);
          return !Number.isFinite(radius) || radius <= screenExtent
            ? null
            : (Math.asin(screenExtent / radius) * 180) / Math.PI;
        },
      },
      y: {
        scale: input.secondary,
        cyclic: false,
        tangentAt: mappedValues => polarTangentAt(input, 'y', mappedValues, preparedSkeleton),
        boundaryNormalAt: mappedValues => {
          const theta = mappedValues[0];
          if (!Number.isFinite(theta)) return null;
          if (isDiscreteChord) {
            const segment = polarChordSegmentOf(input.startAngle, theta, preparedSkeleton);
            if (segment !== null) return polarChordOutwardNormal(input.center, segment);
          }
          const radians = theta * DEG_TO_RAD;
          return [Math.cos(radians), Math.sin(radians)];
        },
        screenExtentToRoleUnits: isDiscreteChord
          ? (mappedValues, screenExtent) =>
              polarChordGlyphExtentInRoleUnits(input, 'y', mappedValues, screenExtent, preparedSkeleton) ?? screenExtent
          : (_mappedValues, screenExtent) => screenExtent,
      },
    },
    center: input.center,
    innerRadius: input.innerRadius,
    outerRadius: input.outerRadius,
    startAngle: input.startAngle,
    endAngle: input.endAngle,
    interpolation: input.interpolation,
    angularSkeleton: input.angularSkeleton,
    mapRoles,
    projectPoint,
    projectSegment: ({ from, to }, options) => {
      const interpolation = (options?.params?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      return projectPolarSegmentWith(input, projectForInterpolation, from, to, interpolation);
    },
    projectPolyline: (vertices, options) => {
      const interpolation = (options?.params?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      const closed = options?.closed === true;
      if (vertices.length < 2) return null;

      if (interpolation !== PolarInterpolation.Polar) {
        const out: Array<Position> = [];
        for (const vertex of vertices) {
          const projected = projectForInterpolation(vertex[0], vertex[1], interpolation);
          if (projected !== null) out.push(projected);
        }
        return pointsToLineCommands(out, closed);
      }

      const segments: Array<Array<PathCommand> | null> = [];
      for (let i = 1; i < vertices.length; i += 1) {
        segments.push(
          projectPolarSegmentWith(
            input,
            projectForInterpolation,
            vertices[i - 1],
            vertices[i],
            PolarInterpolation.Polar,
          ),
        );
      }

      if (closed) {
        const first = vertices[0];
        const last = vertices[vertices.length - 1];
        const alreadyCoincident =
          Math.abs(last[1] - first[1]) <= DEFAULT_EPSILON &&
          (cyclicAngle ? isPolarDirectionEqual(first[0], last[0]) : Math.abs(last[0] - first[0]) <= DEFAULT_EPSILON);
        if (!alreadyCoincident) {
          let closureTheta: number | null = first[0];
          if (cyclicAngle) {
            const [angleStart, angleEnd] = input.primary.range;
            closureTheta = calculatePolarClosureAngle(first[0], last[0], angleEnd > angleStart);
          }
          if (closureTheta !== null) {
            segments.push(
              projectPolarSegmentWith(
                input,
                projectForInterpolation,
                last,
                [closureTheta, first[1]],
                PolarInterpolation.Polar,
              ),
            );
          }
        }
      }

      return stitchPathCommands(segments, closed);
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
      const padAngle = options?.params?.padAngle;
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
      const rawPull = options?.params?.pull;
      const pull = isFiniteNumber(rawPull) && rawPull > 0 ? rawPull : 0;
      const center = pull === 0 ? input.center : pointAtArcAngle(input.center, pull, (startAngle + endAngle) / 2);
      const interpolation = (options?.params?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      const isScreen = options?.mode === ProjectionMode.Screen;
      if (!isScreen && interpolation === PolarInterpolation.Polar) {
        const [sectorStart, sectorEnd] = startAngle <= endAngle ? [startAngle, endAngle] : [endAngle, startAngle];
        const midAngle = (sectorStart + sectorEnd) / 2;
        const midRadius = (innerRadius + outerRadius) / 2;
        const cornerRadius = options?.cornerRadius;
        return {
          position: center,
          anchor: pointAtArcAngle(center, midRadius, midAngle),
          shape: {
            type: 'sector',
            params:
              cornerRadius === undefined
                ? { innerRadius, outerRadius, startAngle: sectorStart, endAngle: sectorEnd }
                : { innerRadius, outerRadius, startAngle: sectorStart, endAngle: sectorEnd, cornerRadius },
          },
        };
      }

      const fullSweep = !isScreen && isClosedPolarSweep(startAngle, endAngle);
      const angles = isScreen
        ? [startAngle, endAngle]
        : fullSweep
          ? [...input.angularSkeleton].sort((a, b) => (startAngle <= endAngle ? a - b : b - a))
          : polarSegmentAngles(input.angularSkeleton, startAngle, endAngle);
      if ((fullSweep && angles.length < 3) || (!fullSweep && angles.length < 2)) {
        return null;
      }

      const collapsedInnerBoundary = Math.abs(innerRadius) <= DEFAULT_EPSILON;
      const projectBoundary = (angle: number, radius: number): Position | null => {
        const projected = projectPoint([angle, radius]);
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
      return buildContourCellGeometry(points, options?.cornerRadius);
    },
  };
};

/** 将固定半径的极坐标边界转为 Core `PathCommand` 曲线；`polar` 模式生成精确圆/圆弧，`chord` 模式沿角向骨架生成保角折线，参数非有限、半径非正或顶点数不足时返回 `null` */
export const buildPolarFixedRadiusCurve = (
  frame: PolarCoordinateFrame,
  radius: number,
  interpolation: PolarInterpolation = frame.interpolation,
  angleSpan: NumericRange = [frame.startAngle, frame.endAngle],
): Array<PathCommand> | null => {
  const [startAngle, endAngle] = angleSpan;
  if (
    !isFiniteNumber(radius) ||
    radius <= 0 ||
    !isFiniteNumber(startAngle) ||
    !isFiniteNumber(endAngle) ||
    !isFiniteNumber(frame.center[0]) ||
    !isFiniteNumber(frame.center[1])
  ) {
    return null;
  }

  if (interpolation === PolarInterpolation.Polar) {
    if (isClosedPolarSweep(startAngle, endAngle)) {
      const start = pointAtArcAngle(frame.center, radius, 0);
      return [
        { kind: 'move', to: start },
        {
          kind: 'arc',
          center: [frame.center[0], frame.center[1]],
          radius,
          startAngle: 0,
          endAngle: 360,
        },
        { kind: 'close' },
      ];
    }

    return emitPolarArcSegmentCommands(frame.center, radius, startAngle, endAngle);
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

  return pointsToLineCommands(points, closed);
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
  /** 固定半径边界与线段投影共用的已解析连接空间 */
  interpolation: PolarInterpolation;
  /** 固定半径 chord 边界使用的有序角向结构骨架，单位为度 */
  angularSkeleton: ReadonlyArray<number>;
  /** angle 位置 scale */
  primary: PositionScale;
};

/** 创建一维极坐标运行时坐标帧；将单一 `x` 角色映射为角向并投影到固定半径圆周或直弦多边形，不提供 `projectCell` */
export const createPolar1DCoordinate = (input: InputPolar1DCoordinate): Polar1DCoordinateFrame => {
  const preparedSkeleton = preparePolarSkeleton(input);

  const projectPolar = (thetaDeg: number, radius: number): Position | null =>
    polarPoint(input.center, thetaDeg, radius);

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const theta = input.primary.map(values[0]);
    return Number.isFinite(theta) ? [theta] : null;
  };

  const projectForInterpolation = (thetaDeg: number, interpolation: PolarInterpolation): Position | null =>
    interpolation === PolarInterpolation.Chord && input.primary.step > 0
      ? (projectPolarChord(input, thetaDeg, input.radius, preparedSkeleton) ?? projectPolar(thetaDeg, input.radius))
      : projectPolar(thetaDeg, input.radius);

  const projectPoint = (mappedValues: ReadonlyArray<number>): Position | null =>
    projectForInterpolation(mappedValues[0], input.interpolation);
  const cyclicAngle = isClosedPolarSweep(input.startAngle, input.endAngle);
  const isDiscreteChord = input.interpolation === PolarInterpolation.Chord && input.primary.step > 0;

  return {
    type: BuiltinPlotCoordinate.Polar1D,
    plotAreaGeometry: null,
    roles: {
      x: {
        scale: input.primary,
        cyclic: cyclicAngle,
        tangentAt: mappedValues => polarTangentAt(input, 'x', [mappedValues[0], input.radius], preparedSkeleton),
        boundaryNormalAt: mappedValues => {
          const theta = mappedValues[0];
          if (!Number.isFinite(theta)) return null;
          if (isDiscreteChord) {
            const segment = polarChordSegmentOf(input.startAngle, theta, preparedSkeleton);
            if (segment !== null) return polarChordTangent(input.center, segment);
          }
          const radians = theta * DEG_TO_RAD;
          return [-Math.sin(radians), Math.cos(radians)];
        },
        screenExtentToRoleUnits: (mappedValues, screenExtent) => {
          if (isDiscreteChord) {
            const chordExtent = polarChordGlyphExtentInRoleUnits(
              input,
              'x',
              [mappedValues[0], input.radius],
              screenExtent,
              preparedSkeleton,
            );
            if (chordExtent !== null) return chordExtent;
          }
          return input.radius <= screenExtent ? null : (Math.asin(screenExtent / input.radius) * 180) / Math.PI;
        },
      },
    },
    center: input.center,
    radius: input.radius,
    startAngle: input.startAngle,
    endAngle: input.endAngle,
    interpolation: input.interpolation,
    angularSkeleton: input.angularSkeleton,
    projectPolar,
    mapRoles,
    projectPoint,
    projectSegment: ({ from, to }, options) => {
      const [theta0] = from;
      const [theta1] = to;
      if (!isFiniteNumber(theta0) || !isFiniteNumber(theta1)) return null;
      const interpolation = (options?.params?.interpolation as PolarInterpolation | undefined) ?? input.interpolation;
      if (
        interpolation === PolarInterpolation.Polar &&
        input.radius > DEFAULT_EPSILON &&
        Math.abs(theta1 - theta0) > DEFAULT_EPSILON
      ) {
        return emitPolarArcSegmentCommands(input.center, input.radius, theta0, theta1);
      }

      if (Math.abs(theta1 - theta0) <= DEFAULT_EPSILON) {
        const start = projectForInterpolation(theta0, interpolation);
        const end = projectForInterpolation(theta1, interpolation);
        return start && end
          ? [
              { kind: 'move', to: start },
              { kind: 'line', to: end },
            ]
          : null;
      }

      const skeleton =
        input.angularSkeleton.length > 0
          ? input.angularSkeleton
          : input.primary.domain.map(value => input.primary.map(value));
      const angles = polarSegmentAngles(skeleton, theta0, theta1);
      const points: Array<Position> = [];
      for (const angle of angles) {
        const projected = projectForInterpolation(angle, PolarInterpolation.Chord);
        if (projected === null) return null;
        points.push(projected);
      }
      return pointsToLineCommands(points, false);
    },
  };
};
