import { createCoordinateFrame, defineCoordinate } from '@retikz/plot';
import { z } from 'zod';

/** 自定义桥坐标系：x 沿抛物拱，y 保持竖直偏移 */
export const bridgeCoordinate = defineCoordinate({
  type: 'bridge',
  schema: z.strictObject({
    type: z.literal('bridge').describe('Discriminator: bridge custom coordinate operation'),
    archHeight: z.number().optional().describe('Arch height in user units'),
    x: z.string().optional().describe('Named scale for the canonical x role'),
    y: z.string().optional().describe('Named scale for the canonical y role'),
  }),
  roles: ['x', 'y'],
  layout: (_operation, context) => ({
    plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
    ranges: {
      x: [0, context.size.width] as [number, number],
      y: [context.size.height - 30, 30] as [number, number],
    },
  }),
  createFrame: (operation, layout, context) => {
    const xScale = context.scales.x!;
    const yScale = context.scales.y!;
    const width = layout.plotArea.width;
    const archHeight = operation.archHeight ?? 60;

    return createCoordinateFrame(
      'bridge',
      {
        x: { scale: xScale },
        y: { scale: yScale },
      },
      {
        mapRoles: values => {
          const screenX = xScale.map(values[0]);
          const yOffset = yScale.map(values[1]);
          return Number.isFinite(screenX) && Number.isFinite(yOffset) ? [screenX, yOffset] : null;
        },
        projectPoint: ([screenX, yOffset]) => {
          if (!Number.isFinite(screenX) || !Number.isFinite(yOffset)) return null;

          const t = screenX / width;

          return [screenX, yOffset - archHeight * (1 - (2 * t - 1) ** 2)];
        },
      },
    );
  },
});
