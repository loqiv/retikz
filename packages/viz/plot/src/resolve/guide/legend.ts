import type { CssColorValue } from '@retikz/core';
import type { ScaleDefinition } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  ChannelScaleDescriptor,
  ColorChannelScaleDescriptor,
  ColorScale,
  ValueChannelScaleDescriptor,
} from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import type { IRPlotLegendGuide, IRPlotMark, IRPlotScaleOperation } from '../../schemas';
import { isValidCssColor } from '../../schemas';
import { LegendForm } from '../../shared';
import { requireScaleDefinition } from '../scale';

/** 图例收集阶段包装的通道描述符与所属图元的样本默认色 */
export type LegendChannelEntry = Readonly<{
  descriptor: ChannelScaleDescriptor;
  sampleColor?: CssColorValue;
}>;

/** 叠加分类颜色图例中的单层符号绑定 */
export type LegendColorOverlayLayer = Readonly<{
  symbol: NonNullable<IRPlotLegendGuide['symbols']>[number];
  colors: ColorScale | undefined;
}>;

/** 图例解析后的绑定结果：颜色比例尺或普通非位置通道 */
export type LegendBindingResolution =
  | Readonly<{
      kind: 'color';
      descriptor: ColorChannelScaleDescriptor;
      layers?: Array<LegendColorOverlayLayer>;
    }>
  | Readonly<{
      kind: 'channel';
      descriptor: ValueChannelScaleDescriptor;
      legendForm: LegendForm;
      sampleColor?: CssColorValue;
      opacityColor: CssColorValue;
    }>;

/** 解析图例的停靠方位与默认排列方向 */
export const resolveLegendPlacement = (guide: IRPlotLegendGuide) => {
  const position = guide.position ?? 'right';
  const direction = guide.direction ?? (position === 'top' || position === 'bottom' ? 'horizontal' : 'vertical');
  return { position, direction } as const;
};

/** 确定 opacity 图例的继承颜色：汇总同一图元的 paint 通道值域与静态 paint 属性 */
export const resolveOpacityLegendColor = (
  descriptors: ReadonlyArray<ChannelScaleDescriptor>,
  mark: IRPlotMark,
  defaultColor: CssColorValue,
): CssColorValue => {
  const colors = new Set<CssColorValue>();
  for (const channel of ['color', 'fill', 'stroke'] as const) {
    const paintDescriptor = descriptors.find(descriptor => descriptor.channel === channel);
    if (paintDescriptor !== undefined) {
      const range = 'colorScale' in paintDescriptor ? paintDescriptor.colorScale.range : paintDescriptor.range;
      for (const paint of range) {
        if (paint === 'none') continue;
        colors.add(isValidCssColor(paint) ? paint : 'currentColor');
      }
    } else {
      const staticPaint = mark.properties?.[channel];
      if (staticPaint !== undefined && staticPaint !== 'none') {
        colors.add(isValidCssColor(staticPaint) ? staticPaint : 'currentColor');
      }
    }
  }
  return colors.size === 0 ? defaultColor : colors.size === 1 ? [...colors][0] : 'currentColor';
};

/** 判断两个 descriptor 数组字段是否逐项一致 */
const isDescriptorValueEqual = (left: ReadonlyArray<JsonValue>, right: ReadonlyArray<JsonValue>): boolean =>
  left.length === right.length && left.every((value, index) => Object.is(value, right[index]));

const descriptorSignatureOf = (descriptor: ChannelScaleDescriptor): string =>
  descriptor.scaleName ??
  `${descriptor.channel}:${descriptor.field ?? ''}:${'colorScale' in descriptor ? descriptor.colorScale.scaleType : descriptor.scaleType}`;

/** 校验同一 size scale 标识的重复描述符是否等价；多个 mark 共享 size scale 时仅在映射完全一致时允许合并 */
const assertEquivalentSizeDescriptors = (descriptors: ReadonlyArray<ChannelScaleDescriptor>): void => {
  if (descriptors.length < 2) return;

  const first = descriptors[0];
  const equivalent =
    !('colorScale' in first) &&
    descriptors
      .slice(1)
      .every(
        descriptor =>
          !('colorScale' in descriptor) &&
          descriptor.channel === first.channel &&
          descriptor.scaleName === first.scaleName &&
          descriptor.scaleType === first.scaleType &&
          descriptor.field === first.field &&
          descriptor.fieldType === first.fieldType &&
          isDescriptorValueEqual(descriptor.domain, first.domain) &&
          isDescriptorValueEqual(descriptor.range, first.range),
      );
  if (!equivalent) {
    throw new RetikzPlotError(
      `plot: legend channel "size" has conflicting size descriptors for scale "${first.scaleName ?? 'implicit'}"`,
    );
  }
};

/** 按图例目标通道与可选比例尺名称筛选活动通道描述符列表，存在多比例尺歧义时抛出错误 */
const selectLegendEntries = (
  guide: IRPlotLegendGuide,
  entries: ReadonlyArray<LegendChannelEntry>,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
  scaleRegistry: ReadonlyMap<string, ScaleDefinition>,
): ReadonlyArray<LegendChannelEntry> => {
  const matched = entries.filter(
    ({ descriptor }) =>
      descriptor.channel === guide.channel && (guide.scale === undefined || descriptor.scaleName === guide.scale),
  );
  if (guide.channel === 'size') {
    const descriptorsByIdentity = new Map<string, Array<ChannelScaleDescriptor>>();

    for (const { descriptor } of matched) {
      const identity = descriptorSignatureOf(descriptor);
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

      requireScaleDefinition(scale, scaleRegistry);

      throw new RetikzPlotError(`plot: legend channel "${guide.channel}" has no bound scale named "${guide.scale}"`);
    }

    return matched;
  }

  const signatures = new Set(matched.map(({ descriptor }) => descriptorSignatureOf(descriptor)));
  if (signatures.size > 1) {
    throw new RetikzPlotError(
      `plot: legend channel "${guide.channel}" is driven by multiple scales [${[...signatures].join(', ')}]; specify which via the legend "scale" field`,
    );
  }

  return matched;
};

/** 解析图例绑定的颜色比例尺或非位置通道形态，并在多比例尺歧义、形态冲突或缺失绑定时报错 */
export const resolveLegendBinding = (
  guide: IRPlotLegendGuide,
  entries: ReadonlyArray<LegendChannelEntry>,
  context: {
    scaleByName: ReadonlyMap<string, IRPlotScaleOperation>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
  },
): LegendBindingResolution => {
  const { scaleByName, scaleRegistry } = context;
  const matched = selectLegendEntries(guide, entries, scaleByName, scaleRegistry);
  const selected = matched.at(0);
  const descriptor = selected?.descriptor;
  if (descriptor !== undefined && 'colorScale' in descriptor) {
    if (guide.symbols === undefined) return { kind: 'color', descriptor } as const;
    const primary = descriptor.colorScale;
    if (primary.legendForm !== LegendForm.Swatch || primary.thresholds !== undefined) {
      throw new RetikzPlotError('Composite legend symbols require a categorical color scale');
    }

    const layers = guide.symbols.map(symbol => {
      if (symbol.paint !== undefined) return { symbol, colors: undefined };
      if (symbol.scale === undefined) throw new RetikzPlotError('Legend symbol requires paint or scale');

      const matches = entries
        .map(entry => entry.descriptor)
        .filter(
          (candidate): candidate is ColorChannelScaleDescriptor =>
            candidate.scaleName === symbol.scale && 'colorScale' in candidate,
        );
      if (matches.length === 0)
        throw new RetikzPlotError(`Composite legend references unknown scale or unbound color scale "${symbol.scale}"`);

      const colors = matches[0].colorScale;
      if (matches.some(candidate => !isDescriptorValueEqual(candidate.colorScale.domain, primary.domain))) {
        throw new RetikzPlotError('Composite legend symbols must share the same ordered categorical domain');
      }

      if (
        colors.legendForm !== LegendForm.Swatch ||
        colors.thresholds !== undefined ||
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

  // 非 color 通道：descriptor 自包含 domain / range / legendForm，无需二次反查通道注册表
  if (descriptor === undefined) {
    throw new RetikzPlotError(
      `plot: legend channel "${guide.channel}" has no bound scale or active channel descriptor; cannot derive a legend`,
    );
  }

  const valueDescriptors = matched
    .map(entry => entry.descriptor)
    .filter((candidate): candidate is ValueChannelScaleDescriptor => !('colorScale' in candidate));
  const declaredForms = new Set<LegendForm | undefined>(valueDescriptors.map(candidate => candidate.legendForm));
  if (declaredForms.size > 1) {
    throw new RetikzPlotError(
      `plot: legend channel "${guide.channel}" has conflicting legendForm descriptors across bindings`,
      {
        code: RetikzPlotErrorCode.GuideInvalid,
        details: { channel: guide.channel },
      },
    );
  }

  const legendForm = descriptor.legendForm;
  if (legendForm === undefined) {
    throw new RetikzPlotError(`plot: channel "${guide.channel}" does not declare a legend form`, {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { channel: guide.channel },
    });
  }

  // 共享透明度比例尺的所有 mark 颜色一致时才继承，避免取首个 mark 的颜色误导读者
  const opacityColors = new Set<CssColorValue>(
    guide.channel === 'opacity' ? matched.map(entry => entry.sampleColor ?? 'currentColor') : [],
  );
  const opacityColor: CssColorValue = opacityColors.size === 1 ? [...opacityColors][0] : 'currentColor';

  return {
    kind: 'channel',
    descriptor,
    legendForm,
    ...(selected?.sampleColor === undefined ? {} : { sampleColor: selected.sampleColor }),
    opacityColor,
  } as const;
};
