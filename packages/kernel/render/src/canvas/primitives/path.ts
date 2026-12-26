import type { PathCommand, SceneClipPath, Transform } from '@retikz/core';
import { commandArcStart, commandArcSweep } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';

/** 把一条场景路径命令追加到当前 Canvas 路径，角度统一换算为弧度 */
const appendPathCommand = (ctx: CanvasRenderingContext2D, command: PathCommand): void => {
  switch (command.kind) {
    case 'move':
      ctx.moveTo(command.to[0], command.to[1]);
      break;
    case 'line':
      ctx.lineTo(command.to[0], command.to[1]);
      break;
    case 'quad':
      ctx.quadraticCurveTo(command.control[0], command.control[1], command.to[0], command.to[1]);
      break;
    case 'cubic':
      ctx.bezierCurveTo(
        command.control1[0],
        command.control1[1],
        command.control2[0],
        command.control2[1],
        command.to[0],
        command.to[1],
      );
      break;
    case 'close':
      ctx.closePath();
      break;
    case 'arc': {
      const { start, end, direction } = commandArcSweep(command);
      ctx.arc(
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
      const { start, end, direction } = commandArcSweep(command);
      ctx.ellipse(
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
};

/** 重建当前 Canvas 路径为矩形或圆角矩形（不执行填充与描边）；`cornerRadius` 省略时为 0，上限取宽高绝对值的一半 */
export const buildRectPath = (
  ctx: CanvasRenderingContext2D,
  rect: Readonly<{ x: number; y: number; width: number; height: number; cornerRadius?: number }>,
): void => {
  const { x, y, width, height, cornerRadius } = rect;
  const r = Math.min(cornerRadius ?? 0, Math.abs(width) / 2, Math.abs(height) / 2);
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, width, height);
    return;
  }

  const right = x + width;
  const bottom = y + height;
  ctx.moveTo(x + r, y);
  ctx.lineTo(right - r, y);
  ctx.arc(right - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(right, bottom - r);
  ctx.arc(right - r, bottom - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, bottom);
  ctx.arc(x + r, bottom - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, (Math.PI * 3) / 2);
  ctx.closePath();
};

/** 重建当前 Canvas 路径为椭圆（不执行填充与描边）；`includeRotation` 为 `true` 时直接将 `rotate` 写入椭圆旋转角 */
export const buildEllipsePath = (
  ctx: CanvasRenderingContext2D,
  ellipse: Readonly<{ cx: number; cy: number; rx: number; ry: number; rotate?: number }>,
  includeRotation = false,
): void => {
  ctx.beginPath();
  ctx.ellipse(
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
export const buildCommandPath = (ctx: CanvasRenderingContext2D, commands: ReadonlyArray<PathCommand>): void => {
  ctx.beginPath();
  let activeSubpath = false;

  for (const command of commands) {
    if ((command.kind === 'arc' || command.kind === 'ellipseArc') && !activeSubpath) {
      const start = commandArcStart(command);
      ctx.moveTo(start[0], start[1]);
    }

    appendPathCommand(ctx, command);
    activeSubpath = command.kind !== 'close';
  }
};

/** 在当前 Canvas 变换上叠加平移、旋转或缩放，不保存或恢复上下文 */
export const applyTransform = (ctx: CanvasRenderingContext2D, transform: Transform): void => {
  switch (transform.kind) {
    case 'translate':
      ctx.translate(transform.x, transform.y);
      break;
    case 'rotate':
      if (transform.cx !== undefined || transform.cy !== undefined) {
        const cx = transform.cx ?? 0;
        const cy = transform.cy ?? 0;
        ctx.translate(cx, cy);
        ctx.rotate(transform.degrees * DEG_TO_RAD);
        ctx.translate(-cx, -cy);
      } else {
        ctx.rotate(transform.degrees * DEG_TO_RAD);
      }
      break;
    case 'scale':
      ctx.scale(transform.x, transform.y ?? transform.x);
      break;
  }
};

/** 按顺序在当前 Canvas 变换上叠加一组变换 */
export const applyTransforms = (
  ctx: CanvasRenderingContext2D,
  transforms: ReadonlyArray<Transform> | undefined,
): void => {
  if (transforms === undefined) return;
  for (const transform of transforms) applyTransform(ctx, transform);
};

/** 用指定填充规则将裁剪路径与当前 Canvas 裁剪区域相交 */
export const applyClip = (ctx: CanvasRenderingContext2D, path: SceneClipPath): void => {
  buildCommandPath(ctx, path.commands);
  ctx.clip(path.fillRule);
};
