import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition, PathChannelDefinition } from '../../../contract';
import { ChannelDefinitionKind, markChannelEncoding, channelScale, definePathChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark, IRPlotChannel } from '../../../schemas';
import { LinkMarkKind, PlotMark } from '../../../schemas';
import {
  dashPatternValue,
  OPACITY_MIN,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
  createMarkValueResolver,
  resolveNumericChannel,
} from '../_shared';

const integerNumber = (value: unknown): number | undefined => (isFiniteNumber(value) ? Math.trunc(value) : undefined);

const defineSimplePathChannel = <T extends JsonValue>(
  channel: string,
  output: PathChannelDefinition<T>['output'],
  parse: (value: unknown) => T | undefined,
  deliver: PathChannelDefinition<T>['deliver'],
): PathChannelDefinition<T> =>
  definePathChannel<T>({
    channel,
    output,
    resolve: (ctx, mark) => {
      const encoding = markChannelEncoding(mark, channel);
      if (encoding !== undefined && channelScale(encoding) !== undefined && output.outputKind === 'number') {
        const resolution = resolveNumericChannel(ctx, encoding, channel, {
          validateValue: value => parse(value) !== undefined,
        });
        if (resolution === undefined) return undefined;
        return {
          ...resolution,
          resolver: row => {
            const value = resolution.resolver(row);
            return value === undefined ? undefined : parse(value);
          },
        };
      }
      return createMarkValueResolver<T>(encoding, ctx.model, {
        channelName: channel,
        parse,
        diagnostics: ctx.diagnostics,
      });
    },
    deliver,
  });

const pickPathStrokeWidth = (mark: IRPlotMark): IRPlotChannel | undefined => markChannelEncoding(mark, 'strokeWidth');

const pickPathOpacity = (mark: IRPlotMark): IRPlotChannel | undefined => markChannelEncoding(mark, 'opacity');

const pickPathFillOpacity = (mark: IRPlotMark): IRPlotChannel | undefined => markChannelEncoding(mark, 'fillOpacity');

const pickPathStrokeOpacity = (mark: IRPlotMark): IRPlotChannel | undefined =>
  markChannelEncoding(mark, 'strokeOpacity');

const pathNumericChannels: {
  strokeWidth: PathChannelDefinition<number>;
  opacity: PathChannelDefinition<number>;
  fillOpacity: PathChannelDefinition<number>;
  strokeOpacity: PathChannelDefinition<number>;
} = {
  strokeWidth: definePathChannel<number>({
    channel: 'strokeWidth',
    output: { outputKind: 'number', range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, pickPathStrokeWidth(mark), 'strokeWidth', {
        range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
        clamp: true,
      }),
    deliver: (path, value) => {
      path.style = { ...path.style, strokeWidth: value };
    },
  }),
  opacity: definePathChannel<number>({
    channel: 'opacity',
    output: { outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true },
    legend: 'ramp',
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, pickPathOpacity(mark), 'opacity', {
        range: [OPACITY_MIN, 1],
        clamp: true,
      }),
    deliver: (path, value) => {
      path.style = {
        ...path.style,
        opacity: {
          ...(typeof path.style?.opacity === 'number' ? { overall: path.style.opacity } : path.style?.opacity),
          overall: value,
        },
      };
    },
  }),
  fillOpacity: definePathChannel<number>({
    channel: 'fillOpacity',
    output: { outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, pickPathFillOpacity(mark), 'fillOpacity', {
        range: [OPACITY_MIN, 1],
        clamp: true,
      }),
    deliver: (path, value) => {
      path.style = {
        ...path.style,
        opacity: {
          ...(typeof path.style?.opacity === 'number' ? { overall: path.style.opacity } : path.style?.opacity),
          fill: value,
        },
      };
    },
  }),
  strokeOpacity: definePathChannel<number>({
    channel: 'strokeOpacity',
    output: { outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true },
    resolve: (ctx, mark) =>
      resolveNumericChannel(ctx, pickPathStrokeOpacity(mark), 'strokeOpacity', {
        range: [OPACITY_MIN, 1],
        clamp: true,
      }),
    deliver: (path, value) => {
      path.style = {
        ...path.style,
        opacity: {
          ...(typeof path.style?.opacity === 'number' ? { overall: path.style.opacity } : path.style?.opacity),
          stroke: value,
        },
      };
    },
  }),
};

const directPathChannels = {
  zIndex: defineSimplePathChannel<number>(
    'zIndex',
    { outputKind: 'number', range: [0, 0] },
    integerNumber,
    (path, value) => {
      path.zIndex = value;
    },
  ),
  dashPattern: defineSimplePathChannel<Array<number>>(
    'dashPattern',
    { outputKind: 'array' },
    dashPatternValue,
    (path, value) => {
      path.style = { ...path.style, dashPattern: value };
    },
  ),
};

/** 允许直接交付到 core Path 的内置通道名集合 */
export const BUILTIN_PATH_CHANNELS = {
  ...pathNumericChannels,
  ...directPathChannels,
};

/** 内置 Path / Link 通道 definition 集合 */
export const PATH_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  ...Object.values(BUILTIN_PATH_CHANNELS),
  ...(['width', 'endWidth'] as const).map((target): AnyChannelDefinition => ({
    channel: `ribbon.${target}`,
    kind: ChannelDefinitionKind.Mark,
    resolve: (context, mark) => {
      if (mark.type !== PlotMark.Link || mark.properties?.kind !== LinkMarkKind.Ribbon) return undefined;
      const binding = mark.encodings.ribbon?.[target];
      if (binding === undefined) return undefined;
      const resolution = resolveNumericChannel(context, binding, `ribbon.${target}`);
      if (resolution === undefined) throw new RetikzPlotError(`Link ribbon.${target} cannot resolve its field`);
      return resolution;
    },
  })),
];
