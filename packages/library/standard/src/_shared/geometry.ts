import type { IRClip, IRPath } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import { rectOutline } from '@retikz/math';

/** 按指定偏移量平移矩形，保留宽高 */
export const translateBounds = (bounds: BoundsRect, offset: Pick<BoundsRect, 'x' | 'y'>): BoundsRect => ({
  x: bounds.x + offset.x,
  y: bounds.y + offset.y,
  width: bounds.width,
  height: bounds.height,
});

/** 构造 `[0, 0]` 到 `[width, height]` 的圆角矩形 `IRPath`，`cornerRadius` 为 `0` 时省略圆角字段 */
export const roundedRectPath = (
  width: number,
  height: number,
  cornerRadius: number,
  appearance: Omit<IRPath, 'type' | 'children'>,
): IRPath => ({
  ...appearance,
  type: 'path',
  children: [
    {
      type: 'step',
      kind: 'rectangle',
      from: [0, 0],
      to: [width, height],
      ...(cornerRadius === 0 ? {} : { cornerRadius }),
    },
  ],
});

/** 构造与 `[0, 0]` 到 `[width, height]` 圆角矩形外框一致的 `IRClip` 裁剪配置 */
export const roundedRectClip = (width: number, height: number, cornerRadius: number): IRClip => ({
  kind: 'path',
  params: {
    commands: rectOutline([0, 0], [width, height], cornerRadius).map(command =>
      command.kind === 'arc'
        ? {
            kind: 'arc',
            center: command.center,
            radius: command.radius,
            startAngle: command.startAngleDeg,
            endAngle: command.endAngleDeg,
          }
        : command,
    ),
  },
});
