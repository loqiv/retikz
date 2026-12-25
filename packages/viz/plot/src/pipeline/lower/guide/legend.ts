import type { IRGradientStop, IRNode, IRPaintValue, IRScope, IRShapeValue, IRTextBlock } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import type { IRLegend, IRLegendItem, LegendDirection } from '@retikz/standard/presentation';
import { createLegend } from '@retikz/standard/presentation';

import type { CanonicalLegendGuideTokens } from '../../../resolve';
import type { IRPlotGuideTextStyle, IRPlotLegendGuide } from '../../../schemas';
import { LegendSymbolKind } from '../../../schemas';
import type { CompiledLegend, CompiledLegendSample } from '../../compile';
import { PlotLayerZIndex } from '../../layer';
import { buildGuideTextSourceProps } from './text';

/** 叠加分类图例符号层，每层以点或线图元叠加在同一样本盒内 */
export type LegendOverlaySymbol = Readonly<{
  /** 选择点状或线状图例符号 */
  kind: LegendSymbolKind;
  /** 该符号与实际图元共用的绘制输入 */
  paint: IRPaintValue;
}>;

/** `buildLegendLayerScope` 入参，将已构造的 Standard `IRLegend` 内容封装进 Plot 图例语义层 */
export type LegendLayerScopeOptions = Readonly<{
  /** 绑定通道名，写入图例层 `meta.channel` */
  channel: IRPlotLegendGuide['channel'];
  /** 图例标题；省略时不绘制标题 */
  title?: IRTextBlock;
  /** 标签与标题基准字号 */
  fontSize: number;
  /** 绘图区旁的预留带矩形，图例从左上角起排布 */
  band: BoundsRect;
  /** 图例作用域 ID，用于锚点与识别 */
  id?: string;
  /** 图例语义图层的 Core `zIndex` */
  zIndex?: number;
  /** 已合并主题默认值与局部覆盖的图例视觉令牌 */
  style: CanonicalLegendGuideTokens;
  /** 已组装好的 Standard `IRLegend` 正文内容（`items` 或 `ramp`） */
  content: IRLegend['content'];
}>;

/** 按 Plot 辅助文字令牌组装无边框、零内边距的图例标题或条目标签节点 */
export const buildLegendTextNode = (text: IRTextBlock, tokens: IRPlotGuideTextStyle, fontSize: number): IRNode => {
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
export const buildLegendGlyph = (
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

/** 组装分类复合图例的叠加符号样本作用域 */
export const buildLegendOverlaySample = (symbols: ReadonlyArray<LegendOverlaySymbol>, side: number): IRScope => ({
  type: 'scope',
  children: symbols.map(symbol =>
    symbol.kind === LegendSymbolKind.Line
      ? buildLegendGlyph('rectangle', side, 2, symbol.paint)
      : buildLegendGlyph('circle', side / 2, side / 2, symbol.paint),
  ),
});

/** 组装连续色带图例的渐变矩形样本节点 */
export const buildLegendRampSample = (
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

/** 将已解析的 Standard `IRLegend` 内容组装为带定位、图层元信息与默认描边归零的 Plot 图例作用域 */
export const buildLegendLayerScope = (options: LegendLayerScopeOptions): IRScope => {
  const { band, style, fontSize, title, content } = options;
  return {
    type: 'scope',
    ...(options.id === undefined ? {} : { id: options.id }),
    transforms: [{ kind: 'translate', x: band.x, y: band.y }],
    zIndex: options.zIndex ?? PlotLayerZIndex.Legend,
    meta: { source: 'plot', layer: 'legend', channel: options.channel },
    defaults: { node: { style: { strokeWidth: 0 }, layout: { padding: 0 } } },
    children: [
      createLegend({
        ...(title === undefined ? {} : { title: buildLegendTextNode(title, style.title, fontSize) }),
        titleGap: style.titleGap,
        content,
      }),
    ],
  };
};

const emitCompiledLegendSample = (sample: CompiledLegendSample): IRNode | IRScope =>
  sample.kind === 'glyph'
    ? buildLegendGlyph(sample.shape, sample.width, sample.height, sample.fill, sample.opacity)
    : buildLegendOverlaySample(sample.symbols, sample.side);

/** 将纯领域 `CompiledLegend` 下沉为 Standard `IRLegend` 与 Core `IRScope` */
export const emitCompiledLegendScope = (compiled: CompiledLegend): IRScope => {
  const { style, fontSize, content } = compiled;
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

  return buildLegendLayerScope({
    channel: compiled.channel,
    ...(compiled.title === undefined ? {} : { title: compiled.title }),
    fontSize,
    band: compiled.band,
    ...(compiled.id === undefined ? {} : { id: compiled.id }),
    ...(compiled.zIndex === undefined ? {} : { zIndex: compiled.zIndex }),
    style,
    content: standardContent,
  });
};
