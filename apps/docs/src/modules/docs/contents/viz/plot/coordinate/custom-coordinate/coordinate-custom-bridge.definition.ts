import { createCoordinateFrame, defineCoordinate } from '@retikz/plot';
import { z } from 'zod';

/** 自定义桥坐标系：x 沿抛物拱，y 保持竖直偏移 */
export const bridgeCoordinate = defineCoordinate({
  type: 'bridge',
  schema: z.strictObject({
    type: z.literal('bridge').describe('Discriminator: bridge custom coordinate operation'),
    archHeight: z.number().optional().describe('Arch height in user units'),
    horizontalScale: z.string().optional().describe('Named scale for the canonical x role'),
    verticalScale: z.string().optional().describe('Named scale for the canonical y role'),
  }),
  roles: ['x', 'y'],
  scaleBinding: {
    read: operation => ({ x: operation.horizontalScale, y: operation.verticalScale }),
    bind: (operation, scaleNames) => ({
      ...operation,
      ...(scaleNames.x === undefined ? {} : { horizontalScale: scaleNames.x }),
      ...(scaleNames.y === undefined ? {} : { verticalScale: scaleNames.y }),
    }),
  },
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

    const projectRoles = (values: ReadonlyArray<unknown>): [number, number] | null => {
      const screenX = xScale.coordinate(values[0]);
      const screenY = yScale.coordinate(values[1]);
      if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) return null;

      const t = screenX / width;

      return [screenX, screenY - archHeight * (1 - (2 * t - 1) ** 2)];
    };

    return createCoordinateFrame('bridge', ['x', 'y'], projectRoles, {
      roleScales: { x: xScale, y: yScale },
    });
  },
});
