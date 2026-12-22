import { FontSchema, NodeLabelSchema, PathLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { LabelChannelDefinition, LabelHost } from '../../../contract';
import { channelField, channelScale, defineLabelChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { booleanChannelValue, OPACITY_MIN, resolveNumericChannel } from '../_shared';
import { createColorChannelDefinition } from './paint';

/** 创建复用 Core 值约束的标签叶子通道 */
const labelChannel = (
  target: string,
  schemas: Partial<Record<LabelHost, ZodType>>,
  mapping: 'direct' | 'number' | 'color' | 'opacity' = 'direct',
): LabelChannelDefinition =>
  defineLabelChannel({
    channel: `label.${target}`,
    hosts: Object.keys(schemas) as Array<LabelHost>,
    resolve: (context, binding, host, mark) => {
      const field = channelField(binding);
      if (mapping === 'direct' && channelScale(binding) !== undefined)
        throw new RetikzPlotError(`Label ${target} only accepts a field binding`);
      // 标签行级告警由 resolve 层携带准确 labelIndex 统一上报，此处剥离 diagnostics 防止重复计数
      const silentContext = context.diagnostics === undefined ? context : { ...context, diagnostics: undefined };
      const numeric =
        mapping === 'opacity' || (mapping === 'number' && channelScale(binding) !== undefined)
          ? resolveNumericChannel(
              silentContext,
              binding,
              `label.${target}`,
              mapping === 'opacity' ? { range: [OPACITY_MIN, 1], clamp: true } : {},
            )
          : undefined;
      const color =
        mapping === 'color'
          ? createColorChannelDefinition({ channel: `label.${target}`, pick: () => binding }).resolve(
              silentContext,
              mark,
            )
          : undefined;
      return {
        resolver: row => {
          const value = color ? color.resolver(row) : numeric ? numeric.resolver(row) : readFieldPath(row, field);
          if (value === undefined || value === null) return undefined;
          const parsed = schemas[host]!.safeParse(
            target === 'sloped' || target === 'keepUpright' ? booleanChannelValue(value) : value,
          );
          if (!parsed.success || parsed.data === undefined) return undefined;
          return parsed.data as JsonValue;
        },
      };
    },
    deliver: (label, value) => {
      if (target.startsWith('font.')) {
        label.font = { ...label.font, [target.slice(5)]: value };
      } else Object.assign(label, { [target]: value });
    },
  });

const common = (schema: ZodType): Record<LabelHost, ZodType> => ({ node: schema, geometry: schema });

/** 内置标签通道，与扩展共用统一注册和宿主校验 */
export const LABEL_CHANNELS: ReadonlyArray<LabelChannelDefinition> = [
  ...(['size', 'weight', 'family', 'style'] as const).map(leaf =>
    labelChannel(
      `font.${leaf}`,
      common(FontSchema.shape[leaf]),
      leaf === 'size' || leaf === 'weight' ? 'number' : 'direct',
    ),
  ),
  labelChannel('textColor', common(NodeLabelSchema.shape.textColor), 'color'),
  labelChannel('opacity', common(NodeLabelSchema.shape.opacity), 'opacity'),
  ...(['position', 'distance', 'keepUpright'] as const).map(target =>
    labelChannel(target, {
      node: NodeLabelSchema.shape[target],
      geometry: PathLabelSchema.shape[target],
    }),
  ),
  ...(['placement', 'align', 'rotate'] as const).map(target =>
    labelChannel(target, { node: NodeLabelSchema.shape[target] }),
  ),
  ...(['side', 'sloped'] as const).map(target => labelChannel(target, { geometry: PathLabelSchema.shape[target] })),
];
