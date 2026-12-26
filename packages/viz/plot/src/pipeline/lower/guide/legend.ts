import type { IRGradientStop, IRNode, IRPaintValue, IRScope, IRShapeValue, IRTextBlock } from '@retikz/core';
import type { IRLegend, IRLegendItem, LegendDirection } from '@retikz/standard/presentation';
import { createLegend } from '@retikz/standard/presentation';

import type { CanonicalLegendGuideTokens } from '../../../resolve';
import type { IRPlotGuideTextStyle } from '../../../schemas';
import { LegendSymbolKind } from '../../../schemas';
import type { CompiledLegend, CompiledLegendSample } from '../../compile';
import { PlotLayerZIndex } from '../../layer';
import { buildGuideTextSourceProps } from './text';

/** 按 Plot 辅助文字令牌组装无边框、零内边距的图例标题或条目标签节点 */
const buildLegendTextNode = (text: IRTextBlock, tokens: IRPlotGuideTextStyle, fontSize: number): IRNode => {
  const props = buildGuideTextSourceProps(tokens, fontSize);
  return {
    type: 'node',
    text,
    ...props,
    style: { ...props.style, stroke: 'none', fill: 'none' },
    layout: { ...props.layout, padding: 0 },
  };
};

/** 组装图例色块、形状或梯度圆符号节点 */
const buildLegendGlyph = (
  shape: IRShapeValue,
  width: number,
  height: number,
  fill: IRPaintValue,
  opacity?: number,
): IRNode => ({
  type: 'node',
  shape,
  style: { fill, stroke: 'none', strokeWidth: 0, ...(opacity === undefined ? {} : { opacity: { fill: opacity } }) },
  layout: { minimumSize: { width, height }, padding: 0 },
});

const emitCompiledLegendSample = (sample: CompiledLegendSample): IRNode | IRScope =>
  sample.kind === 'glyph'
    ? buildLegendGlyph(sample.shape, sample.width, sample.height, sample.fill, sample.opacity)
    : {
        type: 'scope',
        children: sample.symbols.map(symbol =>
          symbol.kind === LegendSymbolKind.Line
            ? buildLegendGlyph('rectangle', sample.side, 2, symbol.paint)
            : buildLegendGlyph('circle', sample.side / 2, sample.side / 2, symbol.paint),
        ),
      };

const buildLegendRampSample = (
  direction: LegendDirection,
  stops: ReadonlyArray<IRGradientStop>,
  style: CanonicalLegendGuideTokens,
): IRNode => {
  const vertical = direction === 'vertical';
  return buildLegendGlyph(
    'rectangle',
    vertical ? style.rampThickness : style.rampLength,
    vertical ? style.rampLength : style.rampThickness,
    { kind: 'linearGradient', angle: vertical ? 90 : 0, stops: [...stops] },
  );
};

/** 将纯领域 `CompiledLegend` 下沉为 Standard `IRLegend` 与 Core `IRScope` */
export const emitCompiledLegendScope = (compiled: CompiledLegend): IRScope => {
  const { style, fontSize, content, band, title } = compiled;
  const standardContent: IRLegend['content'] =
    content.kind === 'items'
      ? {
          kind: 'items',
          direction: content.direction,
          gap: content.gap,
          sampleGap: content.sampleGap,
          items: content.items.map((item): IRLegendItem => ({
            sample: emitCompiledLegendSample(item.sample),
            ...(item.label === undefined ? {} : { label: buildLegendTextNode(item.label, style.label, fontSize) }),
          })),
        }
      : {
          kind: 'ramp',
          direction: content.direction,
          sampleGap: content.sampleGap,
          sample: buildLegendRampSample(content.direction, content.stops, style),
          ticks: content.ticks.map(tick => ({
            offset: tick.offset,
            label: buildLegendTextNode(tick.label, style.label, fontSize),
          })),
        };

  return {
    type: 'scope',
    ...(compiled.id === undefined ? {} : { id: compiled.id }),
    transforms: [{ kind: 'translate', x: band.x, y: band.y }],
    zIndex: compiled.zIndex ?? PlotLayerZIndex.Legend,
    meta: { source: 'plot', layer: 'legend', channel: compiled.channel },
    defaults: { node: { style: { strokeWidth: 0 }, layout: { padding: 0 } } },
    children: [
      createLegend({
        ...(title === undefined ? {} : { title: buildLegendTextNode(title, style.title, fontSize) }),
        titleGap: style.titleGap,
        content: standardContent,
      }),
    ],
  };
};
