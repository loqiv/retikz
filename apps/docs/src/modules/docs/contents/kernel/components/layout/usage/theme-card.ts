import type { CssColorValue, IRNode } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, ThemeMode } from '@retikz/core';
import { z } from 'zod';

/** 主题卡片的输入属性 */
export type ThemeCardProps = { label: string };

const cardFills = {
  default: {
    [ThemeMode.Light]: '#e2e8f0',
    [ThemeMode.Dark]: '#334155',
  },
  academic: {
    [ThemeMode.Light]: '#dbeafe',
    [ThemeMode.Dark]: '#1e3a8a',
  },
  vibrant: {
    [ThemeMode.Light]: '#fae8ff',
    [ThemeMode.Dark]: '#701a75',
  },
  clean: {
    [ThemeMode.Light]: '#f8fafc',
    [ThemeMode.Dark]: '#0f172a',
  },
} as const;

const isCardFillStyle = (style: string | undefined): style is keyof typeof cardFills =>
  style !== undefined && style in cardFills;

const resolveCardFill = (style: string | undefined, mode: ThemeMode): CssColorValue => {
  const fills = isCardFillStyle(style) ? cardFills[style] : cardFills.default;
  return fills[mode];
};

/** 主题配置示例使用的局部 CompositeDefinition */
export const themeCardComposite = defineComposite({
  namespace: 'theme-demo',
  type: 'card',
  schema: CompositeBaseSchema.extend({
    namespace: z.literal('theme-demo').describe('Identifies the composite namespace used by the theme demo.'),
    type: z.literal('card').describe('Selects the theme-aware card composite variant.'),
    label: z.string().describe('Provides the text rendered inside the theme-aware card.'),
  }),
  prepare: (node, context) =>
    context.getOrCreateChild('card', () => {
      const tokens = context.theme.tokens;
      const visibleCategorical = tokens.palette.categorical.slice(0, 3);
      const swatchStartX = -((visibleCategorical.length - 1) * 18) / 2;
      const card: IRNode = {
        type: 'node',
        position: [0, -8],
        text: node.label,
        shape: { type: 'rectangle', params: { cornerRadius: 10 } },
        style: {
          fill: resolveCardFill(context.theme.name, context.theme.mode),
          stroke: tokens.color.status.warning,
          strokeWidth: 2,
          textColor: tokens.color.status.error,
        },
        layout: { minimumSize: { width: 132, height: 54 }, padding: 8 },
      };
      const swatches = visibleCategorical.map((color, index): IRNode => ({
        type: 'node',
        position: [swatchStartX + index * 18, 32],
        shape: 'circle',
        style: { fill: color, stroke: 'none' },
        layout: { minimumSize: 12, padding: 0 },
      }));

      return { type: 'scope', children: [card, ...swatches] };
    }),
  layout: (child, request, context) => {
    if (request.kind === 'contribution') {
      const size = context.tryMeasureChild(child, request.proposal, request.axis);
      if (size.kind === 'failed') return context.raise(size.failure);
      return { kind: 'contribution', contribution: size.result };
    }
    const answer = context.tryLayoutChild(child, request.proposal);
    if (answer.kind === 'failed') return context.raise(answer.failure);
    const selected = answer.result;
    return {
      kind: 'layout',
      layout: {
        allocationBounds: context.getAllocationBounds(selected),
        alignmentGuides: context.getAlignmentGuides(selected),
        placements: [{ layout: selected }],
        outputInput: selected,
      },
    };
  },
  compose: (_, { outputInput }, context) => ({
    children: [context.placeChild(outputInput)],
  }),
});
