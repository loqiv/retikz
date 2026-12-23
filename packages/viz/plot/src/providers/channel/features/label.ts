import { FontSchema, NodeLabelSchema, PathLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { ZodType } from 'zod';

import type { LabelChannelDefinition, LabelHost } from '../../../contract';
import { channelField, channelScale, defineLabelChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { OPACITY_MIN, resolveNumericChannel } from '../_shared';
import { createColorChannelDefinition } from './paint';

type LabelValueValidator = (value: unknown) => JsonValue | undefined;

const schemaValidatorOf =
  (schema: ZodType): LabelValueValidator =>
  value => {
    const parsed = schema.safeParse(value);
    return parsed.success && parsed.data !== undefined ? (parsed.data as JsonValue) : undefined;
  };

const VALID_NODE_PLACEMENTS: ReadonlySet<string> = new Set(['inside', 'outside']);

/** 创建复用 Core 值约束的标签叶子通道 */
const labelChannel = (
  target: string,
  validators: Partial<Record<LabelHost, LabelValueValidator>>,
  mapping: 'direct' | 'number' | 'color' | 'opacity' = 'direct',
): LabelChannelDefinition =>
  defineLabelChannel({
    channel: `label.${target}`,
    hosts: Object.keys(validators) as Array<LabelHost>,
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
      const validate = validators[host]!;
      return {
        resolver: row => {
          const value = color ? color.resolver(row) : numeric ? numeric.resolver(row) : readFieldPath(row, field);
          if (value === undefined || value === null) return undefined;
          return validate(value);
        },
      };
    },
    deliver: (label, value) => {
      if (target.startsWith('font.')) {
        label.font = { ...label.font, [target.slice(5)]: value };
      } else Object.assign(label, { [target]: value });
    },
  });

const common = (validator: LabelValueValidator): Record<LabelHost, LabelValueValidator> => ({
  node: validator,
  geometry: validator,
});

/** 内置标签通道，与扩展共用统一注册和宿主校验 */
export const LABEL_CHANNELS: ReadonlyArray<LabelChannelDefinition> = [
  labelChannel(
    'font.size',
    common(value => (isFiniteNumber(value) && value > 0 ? value : undefined)),
    'number',
  ),
  labelChannel('font.weight', common(schemaValidatorOf(FontSchema.shape.weight)), 'number'),
  labelChannel('textColor', common(schemaValidatorOf(NodeLabelSchema.shape.textColor)), 'color'),
  labelChannel(
    'opacity',
    common(value => (isFiniteNumber(value) && value >= 0 && value <= 1 ? value : undefined)),
    'opacity',
  ),
  labelChannel('position', {
    node: schemaValidatorOf(NodeLabelSchema.shape.position),
    geometry: schemaValidatorOf(PathLabelSchema.shape.position),
  }),
  labelChannel('placement', {
    node: value => (typeof value === 'string' && VALID_NODE_PLACEMENTS.has(value) ? value : undefined),
  }),
  labelChannel('rotate', {
    node: value => (isFiniteNumber(value) ? value : undefined),
  }),
];
