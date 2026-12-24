import type { ScaleDefinition } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { AnyChannelDefinition, ChannelOutputSpace, ChannelScaleResolution, ScaleDescriptor } from '../contract';
import { RetikzPlotError } from '../error';
import type { IRPlotLegendGuide, IRPlotScaleOperation } from '../schemas';
import { findChannelDefinition } from './channel';
import { requireScaleDefinition } from './scale';

/** 叠加分类颜色图例中的单层符号绑定 */
export type LegendColorOverlayLayer = Readonly<{
  symbol: NonNullable<IRPlotLegendGuide['symbols']>[number];
  colors: ChannelScaleResolution | undefined;
}>;

/** 图例解析后的绑定结果：颜色比例尺或普通非位置通道 */
export type LegendBindingResolution =
  | Readonly<{
      kind: 'color';
      descriptor: ScaleDescriptor;
      layers?: Array<LegendColorOverlayLayer>;
    }>
  | Readonly<{
      kind: 'channel';
      descriptor: ScaleDescriptor;
      legendForm: 'swatch' | 'ramp' | 'size' | 'symbol';
      channelOutput: ChannelOutputSpace | undefined;
      opacityColor: string;
    }>;

/** 解析图例的停靠方位与默认排列方向 */
export const resolveLegendPlacement = (guide: IRPlotLegendGuide) => {
  const position = guide.position ?? 'right';
  const direction = guide.direction ?? (position === 'top' || position === 'bottom' ? 'horizontal' : 'vertical');
  return { position, direction } as const;
};

/** 判断两个 descriptor 数组字段是否逐项一致 */
const isDescriptorValueEqual = (left: ReadonlyArray<JsonValue>, right: ReadonlyArray<JsonValue>): boolean =>
  left.length === right.length && left.every((value, index) => Object.is(value, right[index]));

/** 校验同一 size scale 标识的重复描述符是否等价；多个 mark 共享 size scale 时仅在映射完全一致时允许合并 */
const assertEquivalentSizeDescriptors = (descriptors: ReadonlyArray<ScaleDescriptor>): void => {
  if (descriptors.length < 2) return;

  const first = descriptors[0];
  const equivalent = descriptors
    .slice(1)
    .every(
      descriptor =>
        descriptor.channel === first.channel &&
        descriptor.scaleName === first.scaleName &&
        descriptor.scaleType === first.scaleType &&
        descriptor.field === first.field &&
        descriptor.fieldType === first.fieldType &&
        descriptor.colorScale === undefined &&
        first.colorScale === undefined &&
        isDescriptorValueEqual(descriptor.domain, first.domain) &&
        isDescriptorValueEqual(descriptor.range, first.range),
    );
  if (!equivalent) {
    throw new RetikzPlotError(
      `plot: legend channel "size" has conflicting size descriptors for scale "${first.scaleName ?? 'implicit'}"`,
    );
  }
};

/** 按图例目标通道与可选比例尺名称筛选唯一的活动通道描述符，存在多比例尺歧义时抛出错误 */
const selectLegendDescriptor = (
  guide: IRPlotLegendGuide,
  descriptors: ReadonlyArray<ScaleDescriptor>,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
  scaleRegistry: ReadonlyMap<string, ScaleDefinition>,
): ScaleDescriptor | undefined => {
  const matched = descriptors.filter(
    descriptor =>
      descriptor.channel === guide.channel && (guide.scale === undefined || descriptor.scaleName === guide.scale),
  );
  if (guide.channel === 'size') {
    const descriptorsByIdentity = new Map<string, Array<ScaleDescriptor>>();

    for (const descriptor of matched) {
      const identity =
        descriptor.scaleName ?? `${descriptor.channel}:${descriptor.field ?? ''}:${descriptor.scaleType}`;
      const group = descriptorsByIdentity.get(identity);
      if (group === undefined) descriptorsByIdentity.set(identity, [descriptor]);
      else group.push(descriptor);
    }

    for (const group of descriptorsByIdentity.values()) assertEquivalentSizeDescriptors(group);
  }

  if (guide.scale !== undefined) {
    if (matched.length === 0) {
      const scale = scaleByName.get(guide.scale);
      if (scale === undefined) throw new RetikzPlotError(`plot: legend references unknown scale "${guide.scale}"`);

      requireScaleDefinition(scale, { registry: scaleRegistry });

      throw new RetikzPlotError(`plot: legend channel "${guide.channel}" has no bound scale named "${guide.scale}"`);
    }

    return matched[0];
  }

  const signatures = new Set(
    matched.map(
      descriptor => descriptor.scaleName ?? `${descriptor.channel}:${descriptor.field ?? ''}:${descriptor.scaleType}`,
    ),
  );
  if (signatures.size > 1) {
    throw new RetikzPlotError(
      `plot: legend channel "${guide.channel}" is driven by multiple scales [${[...signatures].join(', ')}]; specify which via the legend "scale" field`,
    );
  }

  return matched[0];
};

/** 解析图例绑定的颜色比例尺或非位置通道形态，并在多比例尺歧义或缺失绑定时报错 */
export const resolveLegendBinding = (
  guide: IRPlotLegendGuide,
  channelDescriptors: ReadonlyArray<ScaleDescriptor>,
  context: {
    scaleByName: ReadonlyMap<string, IRPlotScaleOperation>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    channelRegistry: ReadonlyMap<string, AnyChannelDefinition>;
  },
): LegendBindingResolution => {
  const { scaleByName, scaleRegistry, channelRegistry } = context;
  const descriptor = selectLegendDescriptor(guide, channelDescriptors, scaleByName, scaleRegistry);
  if (descriptor?.colorScale !== undefined) {
    if (guide.symbols === undefined) return { kind: 'color', descriptor } as const;
    const primary = descriptor.colorScale;
    if (primary.legendForm !== 'swatch' || primary.edges !== undefined) {
      throw new RetikzPlotError('Composite legend symbols require a categorical color scale');
    }

    const layers = guide.symbols.map(symbol => {
      if (symbol.paint !== undefined) return { symbol, colors: undefined };
      if (symbol.scale === undefined) throw new RetikzPlotError('Legend symbol requires paint or scale');

      const matches = channelDescriptors.filter(
        candidate => candidate.scaleName === symbol.scale && candidate.colorScale !== undefined,
      );
      if (matches.length === 0)
        throw new RetikzPlotError(`Composite legend references unknown scale or unbound color scale "${symbol.scale}"`);

      const colors = matches[0].colorScale;
      if (matches.some(candidate => !isDescriptorValueEqual(candidate.domain, primary.domain))) {
        throw new RetikzPlotError('Composite legend symbols must share the same ordered categorical domain');
      }

      if (
        colors === undefined ||
        colors.legendForm !== 'swatch' ||
        colors.edges !== undefined ||
        !isDescriptorValueEqual(primary.domain, colors.domain)
      ) {
        throw new RetikzPlotError('Composite legend symbols must share the same ordered categorical domain');
      }

      return { symbol, colors };
    });
    return { kind: 'color', descriptor, layers } as const;
  }
  if (guide.symbols !== undefined)
    throw new RetikzPlotError('Composite legend symbols require a categorical color scale');
  if (guide.channel === 'color') {
    throw new RetikzPlotError(
      'plot: legend channel "color" has no bound color scale; bind a color encoding with a scale or give the legend an explicit scale',
    );
  }

  // 非 color 通道：descriptor 提供 domain / range，definition.legend 决定可视形态
  if (!descriptor) {
    throw new RetikzPlotError(
      `plot: legend channel "${guide.channel}" has no bound scale or active channel descriptor; cannot derive a legend`,
    );
  }

  const channelDefinition = findChannelDefinition(guide.channel, { registry: channelRegistry });
  const legendForm =
    channelDefinition !== undefined && 'legend' in channelDefinition ? channelDefinition.legend : undefined;
  const channelOutput =
    channelDefinition !== undefined && 'output' in channelDefinition ? channelDefinition.output : undefined;
  if (legendForm === undefined) {
    throw new RetikzPlotError(`plot: channel "${guide.channel}" does not declare a legend form`);
  }

  // 共享透明度比例尺的所有 mark 颜色一致时才继承，避免取首个 mark 的颜色误导读者
  const opacityColors = new Set(
    guide.channel === 'opacity'
      ? channelDescriptors
          .filter(
            candidate =>
              candidate.channel === 'opacity' && (guide.scale === undefined || candidate.scaleName === guide.scale),
          )
          .map(candidate => candidate.defaultColor ?? 'currentColor')
      : [],
  );
  const opacityColor = opacityColors.size === 1 ? [...opacityColors][0] : 'currentColor';

  return { kind: 'channel', descriptor, legendForm, channelOutput, opacityColor } as const;
};
