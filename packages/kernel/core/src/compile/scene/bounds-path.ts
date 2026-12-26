import type { BoundsRect, Position } from '@retikz/math';
import { boundsToRect, curve, curveMetrics, point } from '@retikz/math';

import type { PathCommand, ScenePrimitive } from '../../contract';
import { commandArcStart, commandEndpoint } from '../../contract';
import { toPathCurveSegment } from '../_shared';

/** 计算路径实际绘制段的局部几何边界，不含描边和箭头；无绘制段时返回 undefined */
export const calculatePathBounds = (commands: ReadonlyArray<PathCommand>): BoundsRect | undefined => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let cursor: Position | undefined;
  let subpathStart: Position | undefined;
  let hasActiveSubpath = false;
  const include = ([x, y]: Position): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const command of commands) {
    if (command.kind === 'move') {
      cursor = subpathStart = command.to;
      hasActiveSubpath = true;
      continue;
    }
    if (command.kind === 'close') {
      // 闭合直线的两端已在已绘制段中；孤立 move 后的 close 不贡献边界
      cursor = subpathStart;
      hasActiveSubpath = false;
      continue;
    }
    if (command.kind === 'arc' || command.kind === 'ellipseArc') {
      const start = commandArcStart(command);
      if (!hasActiveSubpath) subpathStart = start;
      else if (cursor) include(cursor); // 当前点到弧起点的隐式连线
      cursor = start;
    } else {
      cursor ??= command.kind === 'quad' ? command.control : command.kind === 'cubic' ? command.control1 : command.to;
      subpathStart ??= cursor;
    }
    hasActiveSubpath = true;
    if (command.kind === 'line') {
      include(cursor);
      include(command.to);
      cursor = command.to;
    } else {
      const segment = toPathCurveSegment(command, cursor);
      const x = curve.projectedRange(segment, [1, 0]);
      const y = curve.projectedRange(segment, [0, 1]);
      include([x.min, y.min]);
      include([x.max, y.max]);
      cursor = commandEndpoint(command) ?? undefined;
    }
  }
  return minX === Infinity ? undefined : boundsToRect({ minX, minY, maxX, maxY });
};

/**
 * 计算结构化路径命令序列的绘制总弧长
 * @description 直线段、闭合段（`close`）与圆弧按解析长度累加，二次/三次贝塞尔与椭圆弧采用 `curveMetrics` 有限容差自适应数值求积近似（单段建表失败时回退为端点弦长）；空路径与孤立 `move` 返回 `0`
 * @param commands 结构化路径命令数组
 * @returns 路径绘制总弧长（绘图坐标单位，非负数）
 */
export const calculatePathLength = (commands: ReadonlyArray<PathCommand>): number => {
  let total = 0;
  let cursor: Position | undefined;
  let subpathStart: Position | undefined;
  let hasActiveSubpath = false;

  for (const command of commands) {
    if (command.kind === 'move') {
      cursor = subpathStart = command.to;
      hasActiveSubpath = true;
      continue;
    }

    if (command.kind === 'close') {
      if (hasActiveSubpath && cursor !== undefined && subpathStart !== undefined) {
        total += point.distance(cursor, subpathStart);
      }
      cursor = subpathStart;
      hasActiveSubpath = false;
      continue;
    }

    if (command.kind === 'arc' || command.kind === 'ellipseArc') {
      const start = commandArcStart(command);
      if (!hasActiveSubpath) subpathStart = start;
      else if (cursor !== undefined) total += point.distance(cursor, start);
      cursor = start;
    } else {
      cursor ??= command.kind === 'quad' ? command.control : command.kind === 'cubic' ? command.control1 : command.to;
      subpathStart ??= cursor;
    }

    hasActiveSubpath = true;
    if (command.kind === 'line') {
      total += point.distance(cursor, command.to);
      cursor = command.to;
    } else {
      const segment = toPathCurveSegment(command, cursor);
      const end = commandEndpoint(command) ?? cursor;
      const metrics = curveMetrics.prepare(segment);
      total += metrics ? metrics.length : point.distance(cursor, end);
      cursor = end;
    }
  }

  return total;
};

/**
 * 计算场景图元描边轮廓的几何总长度
 * @description `rect`（含圆角扣除）与等轴 `ellipse`（圆）返回解析周长；非等轴 `ellipse` 通过 `curveMetrics` 数值求积近似（建表失败时回退 Ramanujan 周长近似）；`path` 委托 `calculatePathLength`；`text` 与 `group` 无单一描边轮廓，返回 `0`
 * @param primitive 待测量的场景图元
 * @returns 图元轮廓总长度（绘图坐标单位，非负数）
 */
export const calculatePrimitiveLength = (primitive: ScenePrimitive): number => {
  switch (primitive.type) {
    case 'rect': {
      const width = Math.abs(primitive.width);
      const height = Math.abs(primitive.height);
      const radius = Math.max(0, Math.min(primitive.cornerRadius ?? 0, width / 2, height / 2));
      return 2 * (width + height) - radius * (8 - 2 * Math.PI);
    }
    case 'ellipse': {
      const rx = Math.abs(primitive.rx);
      const ry = Math.abs(primitive.ry);
      if (rx === 0 && ry === 0) return 0;
      if (rx === ry) return 2 * Math.PI * rx;
      return (
        curveMetrics.prepare({
          kind: 'ellipseArc',
          center: [primitive.cx, primitive.cy],
          radiusX: rx,
          radiusY: ry,
          startAngleDeg: 0,
          endAngleDeg: 360,
        })?.length ?? Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)))
      );
    }
    case 'path':
      return calculatePathLength(primitive.commands);
    case 'text':
    case 'group':
      return 0;
  }
};
