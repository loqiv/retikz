import type { IRAxisScale, IRBoxSize } from '@retikz/core';
import type { Vector2 } from '@retikz/math';

import type { PlotFieldCollector } from '../../../contract';
import { expandMarkInstances, formatMarkInstanceKey } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotPointMark } from '../../../schemas';
import { PointMarkSchema } from '../../../schemas';
import {
  collectCommonEncodingFields,
  getChannelValueResolver,
  getFixedRoleValue,
  readRoleValue,
  readRoleValues,
} from '../_shared';
import type { MarkDefinition } from '../types';

/** Point glyph 默认最终半径（user units） */
export const POINT_DEFAULT_RADIUS = 5;

/** 收集 point mark 独有的 mark-level 通道字段 */
const collectPointChannelFields = (mark: IRPlotPointMark, fields: PlotFieldCollector): void => {
  fields.addChannel(mark.encodings.color);
  fields.addChannel(mark.encodings.fill);
  fields.addChannel(mark.encodings.stroke);
  fields.addChannel(mark.encodings.text);
};

/** 计算 Core minimumSize 在任意法向上的保守半径；旋转不会扩大其外接圆 */
const calculateMinimumSizeRadius = (minimumSize: number | IRBoxSize): number => {
  if (typeof minimumSize === 'number') return minimumSize / Math.SQRT2;
  const fallback = minimumSize.default ?? 0;
  return Math.hypot(minimumSize.width ?? fallback, minimumSize.height ?? fallback) / 2;
};

/** 计算 Core axis scale 在任意法向上的保守放大倍数 */
const calculateMaximumAxisScale = (scale: number | IRAxisScale | undefined): number => {
  if (scale === undefined) return 1;
  if (typeof scale === 'number') return Math.abs(scale);

  const fallback = scale.default ?? 1;

  return Math.max(Math.abs(scale.x ?? fallback), Math.abs(scale.y ?? fallback));
};

/** 内置 point mark 纯领域 definition（Core IR 下沉归 `pipeline/mark`） */
export const pointMarkDefinition: MarkDefinition<IRPlotPointMark> = {
  schema: PointMarkSchema,
  domainPadding: (mark, instances, roles, channels) => {
    if (mark.encodings.text !== undefined || mark.properties?.text !== undefined)
      throw new RetikzPlotError('Text points do not provide size-only domain padding');

    const sizeOf = getChannelValueResolver(channels, 'size');
    const dx = mark.properties?.dx ?? 0;
    const dy = mark.properties?.dy ?? 0;
    const screenOffset: Readonly<Vector2> | undefined = dx === 0 && dy === 0 ? undefined : [dx, dy];

    return expandMarkInstances(instances).flatMap(instance => {
      const row = instance.kind === 'row' ? instance.row : undefined;
      if (roles.some(role => typeof getFixedRoleValue(mark, role) === 'object'))
        throw new RetikzPlotError('Edge positions do not provide data-domain padding');
      const radius =
        (sizeOf === undefined || row === undefined ? undefined : sizeOf(row)) ??
        mark.properties?.size ??
        POINT_DEFAULT_RADIUS;

      return [
        {
          key: formatMarkInstanceKey(instance),
          values: roles.map(role => readRoleValue(mark, role, row)),
          extent: roles.map(() => radius),
          ...(screenOffset === undefined ? {} : { screenOffset }),
        },
      ];
    });
  },
  host: 'node',
  collectFields: (mark, fields: PlotFieldCollector) => {
    collectCommonEncodingFields(mark, fields);
    collectPointChannelFields(mark, fields);
  },
  placement: {
    targets: (mark, instances, frame) =>
      expandMarkInstances(instances).map(instance => ({
        key: formatMarkInstanceKey(instance),
        instance,
        roleValues: readRoleValues(mark, instance.kind === 'row' ? instance.row : undefined, frame),
      })),
    normalExtent: (mark, target, unitNormal, channels) => {
      if (mark.encodings.text !== undefined || mark.properties?.text !== undefined) return undefined;

      const row = target.instance.kind === 'row' ? target.instance.row : undefined;
      const sizeOf = getChannelValueResolver(channels, 'size');
      const strokeWidthOf = getChannelValueResolver(channels, 'strokeWidth');
      const size = (row === undefined ? undefined : sizeOf?.(row)) ?? mark.properties?.size;
      const minimumSize = mark.properties?.minimumSize;
      const radius =
        size ?? (minimumSize === undefined ? POINT_DEFAULT_RADIUS : calculateMinimumSizeRadius(minimumSize));
      const scale = mark.properties?.scale;
      const strokeWidth = (row === undefined ? undefined : strokeWidthOf?.(row)) ?? mark.properties?.strokeWidth ?? 0;
      const offsetExtent = Math.abs(
        (mark.properties?.dx ?? 0) * unitNormal[0] + (mark.properties?.dy ?? 0) * unitNormal[1],
      );

      return radius * calculateMaximumAxisScale(scale) + strokeWidth / 2 + offsetExtent;
    },
  },
};
