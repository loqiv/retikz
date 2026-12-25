import type { IRFont, NodeLabelPlacement } from '@retikz/core';
import { FontSchema, NodeLabelSchema, PathLabelSchema } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import type { infer as ZodInfer, ZodType } from 'zod';

import type { AnyChannelDefinition } from '../../../contract';
import { getChannelField, getChannelScale, ChannelTarget, defineChannel } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { resolveNumericChannel } from '../_shared';

type LabelValueParser = (value: unknown) => JsonValue | undefined;

const createSchemaParser =
  (schema: ZodType): LabelValueParser =>
  value => {
    const parsed = schema.safeParse(value);
    return parsed.success && parsed.data !== undefined ? (parsed.data as JsonValue) : undefined;
  };

const parseFontSize: LabelValueParser = value => (isFiniteNumber(value) && value > 0 ? value : undefined);
const parseFontWeight: LabelValueParser = createSchemaParser(FontSchema.shape.weight);
const parseNodePosition: LabelValueParser = createSchemaParser(NodeLabelSchema.shape.position);
const parsePathPosition: LabelValueParser = createSchemaParser(PathLabelSchema.shape.position);
const parseNodePlacement = (value: unknown): NodeLabelPlacement | undefined => {
  const parsed = NodeLabelSchema.shape.placement.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

type NodeLabelPositionValue = ZodInfer<typeof NodeLabelSchema.shape.position>;
type PathLabelPositionValue = ZodInfer<typeof PathLabelSchema.shape.position>;

const deliverFontLeaf =
  <TKey extends keyof IRFont>(leaf: TKey) =>
  (label: { font?: IRFont }, value: JsonValue): void => {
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
          return value === undefined || value === null ? undefined : parseFontSize(value);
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
          return value === undefined || value === null ? undefined : parseFontWeight(value);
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
      const parsePosition = target === ChannelTarget.NodeLabel ? parseNodePosition : parsePathPosition;
      return {
        resolver: row => {
          const value = readFieldPath(row, field);
          return value === undefined || value === null ? undefined : parsePosition(value);
        },
      };
    },
    deliver: {
      nodeLabel: (label, value) => {
        label.position = value as NodeLabelPositionValue;
      },
      pathLabel: (label, value) => {
        label.position = value as PathLabelPositionValue;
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
          return value === undefined || value === null ? undefined : parseNodePlacement(value);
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
