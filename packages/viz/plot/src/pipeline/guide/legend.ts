import type { IRGradientStop, IRNode, IRScope, IRShapeValue } from '@retikz/core';
import type { BoundsRect } from '@retikz/math';
import type { IRLegend, LegendDirection } from '@retikz/standard/presentation';
import { createLegend } from '@retikz/standard/presentation';

import type { CanonicalLegendGuideTokens } from '../../resolve/theme';
import type { IRPlotLegendGuide } from '../../schemas';
import { PlotLayerZIndex } from '../../schemas';
import { guideTextSourceProps } from '../../shared';

/** 叠加分类图例符号层，每层以点或线图元叠加在同一样本盒内 */
export type LegendOverlaySymbol = Readonly<{
  /** 选择点状或线状图例符号 */
  kind: 'point' | 'line';
  /** 该符号与实际图元共用的绘制输入 */
  paint: NonNullable<NonNullable<IRNode['style']>['fill']>;
}>;

/** `createLegendLayerScope` 入参，将已构造的 Standard `IRLegend` 内容封装进 Plot 图例语义层 */
export type LegendLayerScopeOptions = Readonly<{
  /** 绑定通道名，写入图例层 `meta.channel` */
  channel: IRPlotLegendGuide['channel'];
  /** 图例标题；省略时不绘制标题 */
  title?: IRNode['text'];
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

/** 按 Plot 辅助文字令牌构造无边框、零内边距的图例标题或条目标签节点 */
export const createLegendTextNode = (
  text: IRNode['text'],
  tokens: CanonicalLegendGuideTokens['label'],
  fontSize: number,
): IRNode => {
  const props = guideTextSourceProps(tokens, fontSize);
  return {
    type: 'node',
    text,
    ...props,
    style: { ...props.style, stroke: 'none', fill: 'none' },
    layout: { ...props.layout, padding: 0 },
  };
};

/** 构造图例色块、形状或梯度圆符号节点 */
export const createLegendGlyph = (
  shape: IRShapeValue,
  width: number,
  height: number,
  fill: NonNullable<NonNullable<IRNode['style']>['fill']>,
  opacity?: number,
): IRNode => ({
  type: 'node',
  shape,
  style: { fill, stroke: 'none', strokeWidth: 0, ...(opacity === undefined ? {} : { opacity: { fill: opacity } }) },
  layout: { minimumSize: { width, height }, padding: 0 },
});

/** 构造分类复合图例的叠加符号样本作用域 */
export const createLegendOverlaySample = (symbols: ReadonlyArray<LegendOverlaySymbol>, side: number): IRScope => ({
  type: 'scope',
  children: symbols.map(symbol =>
    symbol.kind === 'line'
      ? createLegendGlyph('rectangle', side, 2, symbol.paint)
      : createLegendGlyph('circle', side / 2, side / 2, symbol.paint),
  ),
});

/** 构造连续色带图例的渐变矩形样本节点 */
export const createLegendRampSample = (
  direction: LegendDirection,
  stops: Array<IRGradientStop>,
  style: CanonicalLegendGuideTokens,
): IRNode => {
  const vertical = direction === 'vertical';
  return createLegendGlyph(
    'rectangle',
    vertical ? style.rampThickness : style.rampLength,
    vertical ? style.rampLength : style.rampThickness,
    { kind: 'linearGradient', angle: vertical ? 90 : 0, stops },
  );
};

/** 把已解析的 Standard `IRLegend` 内容封装为带定位、图层元信息与默认描边归零的 Plot 图例作用域 */
export const createLegendLayerScope = (options: LegendLayerScopeOptions): IRScope => {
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
        ...(title === undefined ? {} : { title: createLegendTextNode(title, style.title, fontSize) }),
        titleGap: style.titleGap,
        content,
      }),
    ],
  };
};
