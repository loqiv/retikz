import type { IRFont, IRNodeLabel, IRPathLabel, NodeLabelPlacement } from '@retikz/core';
import { FontSchema, NodeLabelSchema, PathLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { ZodType } from 'zod';

import type { AnyChannelDefinition } from '../../../contract';
import { getChannelField, getChannelScale, ChannelTarget, defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { resolveNumericChannel } from '../_shared';

type LabelValueValidator = (value: unknown) => JsonValue | undefined;

const schemaValidatorOf =
  (schema: ZodType): LabelValueValidator =>
  value => {
    const parsed = schema.safeParse(value);
    return parsed.success && parsed.data !== undefined ? (parsed.data as JsonValue) : undefined;
  };

const validateFontSize: LabelValueValidator = value => (isFiniteNumber(value) && value > 0 ? value : undefined);
const validateFontWeight: LabelValueValidator = schemaValidatorOf(FontSchema.shape.weight);
const validateNodePosition: LabelValueValidator = schemaValidatorOf(NodeLabelSchema.shape.position);
const validatePathPosition: LabelValueValidator = schemaValidatorOf(PathLabelSchema.shape.position);
const validateNodePlacement = (value: unknown): NodeLabelPlacement | undefined => {
  const parsed = NodeLabelSchema.shape.placement.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

const deliverFontLeaf =
  <TKey extends keyof IRFont>(leaf: TKey) =>
  (label: IRNodeLabel | IRPathLabel, value: JsonValue): void => {
    label.font = { ...label.font, [leaf]: value };
  };

/** 仅面向附属标签宿主的内置视觉通道（复用统一 `defineChannel` 契约，不带 `label.` 前缀） */
export const LABEL_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<JsonValue>({
    channel: 'font.size',
    resolve: (ctx, binding) => {
      const silentCtx = ctx.diagnostics === undefined ? ctx : { ...ctx, diagnostics: undefined };
      const numeric =
        getChannelScale(binding) !== undefined
          ? resolveNumericChannel(silentCtx, binding, 'label.font.size')
          : undefined;
      const field = getChannelField(binding);
      return {
        resolver: row => {
          const value = numeric ? numeric.resolver(row) : readFieldPath(row, field);
          return value === undefined || value === null ? undefined : validateFontSize(value);
        },
      };
    },
    deliver: {
      nodeLabel: deliverFontLeaf('size'),
      pathLabel: deliverFontLeaf('size'),
    },
  }),
  defineChannel<JsonValue>({
    channel: 'font.weight',
    resolve: (ctx, binding) => {
      const silentCtx = ctx.diagnostics === undefined ? ctx : { ...ctx, diagnostics: undefined };
      const numeric =
        getChannelScale(binding) !== undefined
          ? resolveNumericChannel(silentCtx, binding, 'label.font.weight')
          : undefined;
      const field = getChannelField(binding);
      return {
        resolver: row => {
          const value = numeric ? numeric.resolver(row) : readFieldPath(row, field);
          return value === undefined || value === null ? undefined : validateFontWeight(value);
        },
      };
    },
    deliver: {
      nodeLabel: deliverFontLeaf('weight'),
      pathLabel: deliverFontLeaf('weight'),
    },
  }),
  defineChannel<JsonValue>({
    channel: 'position',
    resolve: (_ctx, binding, target) => {
      if (getChannelScale(binding) !== undefined) {
        throw new RetikzPlotError('Label position only accepts a field binding');
      }
      const field = getChannelField(binding);
      const validate = target === ChannelTarget.NodeLabel ? validateNodePosition : validatePathPosition;
      return {
        resolver: row => {
          const value = readFieldPath(row, field);
          return value === undefined || value === null ? undefined : validate(value);
        },
      };
    },
    deliver: {
      nodeLabel: (label, value) => {
        label.position = value as IRNodeLabel['position'];
      },
      pathLabel: (label, value) => {
        label.position = value as IRPathLabel['position'];
      },
    },
  }),
  defineChannel<NodeLabelPlacement>({
    channel: 'placement',
    resolve: (_ctx, binding) => {
      if (getChannelScale(binding) !== undefined) {
        throw new RetikzPlotError('Label placement only accepts a field binding');
      }
      const field = getChannelField(binding);
      return {
        resolver: row => {
          const value = readFieldPath(row, field);
          return value === undefined || value === null ? undefined : validateNodePlacement(value);
        },
      };
    },
    deliver: {
      nodeLabel: (label, value) => {
        label.placement = value;
      },
    },
  }),
];
