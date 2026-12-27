import type { PathCommand } from '@retikz/core';
import { commandArcStart, commandArcSweep } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

/** 重建当前 Canvas 路径为矩形或圆角矩形（不执行填充与描边）；`cornerRadius` 省略时为 0，上限取宽高绝对值的一半 */
export const buildRectPath = (
  context2d: CanvasRenderingContext2D,
  rect: Readonly<{ x: number; y: number; width: number; height: number; cornerRadius?: number }>,
): void => {
  const { x, y, width, height, cornerRadius } = rect;
  const r = Math.min(cornerRadius ?? 0, Math.abs(width) / 2, Math.abs(height) / 2);
  context2d.beginPath();
  if (r <= 0) {
    context2d.rect(x, y, width, height);
    return;
  }

  const right = x + width;
  const bottom = y + height;
  context2d.moveTo(x + r, y);
  context2d.lineTo(right - r, y);
  context2d.arc(right - r, y + r, r, -Math.PI / 2, 0);
  context2d.lineTo(right, bottom - r);
  context2d.arc(right - r, bottom - r, r, 0, Math.PI / 2);
  context2d.lineTo(x + r, bottom);
  context2d.arc(x + r, bottom - r, r, Math.PI / 2, Math.PI);
  context2d.lineTo(x, y + r);
  context2d.arc(x + r, y + r, r, Math.PI, (Math.PI * 3) / 2);
  context2d.closePath();
};

/** 重建当前 Canvas 路径为椭圆（不执行填充与描边）；`includeRotation` 为 `true` 时直接将 `rotate` 写入椭圆旋转角 */
export const buildEllipsePath = (
  context2d: CanvasRenderingContext2D,
  ellipse: Readonly<{ cx: number; cy: number; rx: number; ry: number; rotate?: number }>,
  includeRotation = false,
): void => {
  context2d.beginPath();
  context2d.ellipse(
    ellipse.cx,
    ellipse.cy,
    ellipse.rx,
    ellipse.ry,
    includeRotation ? (ellipse.rotate ?? 0) * DEG_TO_RAD : 0,
    0,
    Math.PI * 2,
  );
};

/** 清空当前 Canvas 路径并依次重放路径命令；无活动子路径的弧先定位到声明起点 */
export const buildCommandPath = (context2d: CanvasRenderingContext2D, commands: ReadonlyArray<PathCommand>): void => {
  context2d.beginPath();
  let activeSubpath = false;

  for (const command of commands) {
    switch (command.kind) {
      case 'move':
        context2d.moveTo(command.to[0], command.to[1]);
        break;
      case 'line':
        context2d.lineTo(command.to[0], command.to[1]);
        break;
      case 'quad':
        context2d.quadraticCurveTo(command.control[0], command.control[1], command.to[0], command.to[1]);
        break;
      case 'cubic':
        context2d.bezierCurveTo(
          command.control1[0],
          command.control1[1],
          command.control2[0],
          command.control2[1],
          command.to[0],
          command.to[1],
        );
        break;
      case 'close':
        context2d.closePath();
        break;
      case 'arc': {
        if (!activeSubpath) {
          const startPoint = commandArcStart(command);
          context2d.moveTo(startPoint[0], startPoint[1]);
        }
        const { start, end, direction } = commandArcSweep(command);
        context2d.arc(
          command.center[0],
          command.center[1],
          command.radius,
          start * DEG_TO_RAD,
          end * DEG_TO_RAD,
          direction === -1,
        );
        break;
      }
      case 'ellipseArc': {
        if (!activeSubpath) {
          const startPoint = commandArcStart(command);
          context2d.moveTo(startPoint[0], startPoint[1]);
        }
        const { start, end, direction } = commandArcSweep(command);
        context2d.ellipse(
          command.center[0],
          command.center[1],
          command.radiusX,
          command.radiusY,
          (command.rotation ?? 0) * DEG_TO_RAD,
          start * DEG_TO_RAD,
          end * DEG_TO_RAD,
          direction === -1,
        );
        break;
      }
    }
    activeSubpath = command.kind !== 'close';
  }
};
