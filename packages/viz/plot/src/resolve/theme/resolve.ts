import type { CanonicalTheme, CssColorValue, IRStrokeWidth, ResolvedThemeTokens } from '@retikz/core';
import { categoricalColorAt, resolveStrokeToken } from '@retikz/core';

import type { PlotThemeDefinition } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { buildNeutralPlotDefaults, getNeutralAxisRules, resolvePlotThemeRegistry } from '../../providers';
import type { IRPlot, IRPlotAxisRule, IRPlotDefaults, IRPlotThemeResolution } from '../../schemas';
import { PlotThemeLayerKind } from '../../schemas';
import { applyPlotDefaults } from './mapping';

/** 从分类调色板按序号循环取色，供编译期默认颜色分配与图例共享 */
export const paletteColorAt = <TColor extends CssColorValue = CssColorValue>(
  palette: ReadonlyArray<TColor>,
  index: number,
): TColor => categoricalColorAt(palette, index);

/** 将 Plot 线宽标量或 `$stroke.*` Token 引用解析为数值像素，供编译期外延测量共享 */
export const resolvePlotStrokeWidth = (
  value: IRStrokeWidth,
  tokens: ResolvedThemeTokens,
  path: ReadonlyArray<string | number> = ['properties', 'strokeWidth'],
): number => resolveStrokeToken(value, tokens.stroke, path);

type DefaultsLayer = Readonly<{
  kind: PlotThemeLayerKind;
  path: string;
  defaults?: IRPlotDefaults;
  rules?: ReadonlyArray<IRPlotAxisRule>;
}>;

/**
 * 依次按中性主题基线、命名的 Plot 主题定义与 Plot 自身默认配置级联解析最终视觉默认值与检查记录
 * @param canonicalTheme 当前生效的 Core 规范化主题
 * @param input Plot 节点上直接声明的 `defaultPlot` 与 `plotRules`
 * @param plotThemeDefinitions 可选的命名 Plot 主题定义列表
 * @returns 包含最终默认值、生效层级记录、坐标轴规则记录与完整调色板的解析结果
 * @throws {RetikzPlotError} 当 `plotThemeDefinitions` 存在重名定义、`canonicalTheme.name` 未注册或主题解析回调抛出异常时抛出
 */
export const resolvePlotTheme = (
  canonicalTheme: CanonicalTheme,
  input: Pick<IRPlot, 'defaultPlot' | 'plotRules'> = {},
  plotThemeDefinitions: ReadonlyArray<PlotThemeDefinition> | undefined = undefined,
): IRPlotThemeResolution => {
  const { name, mode, tokens } = canonicalTheme;
  const definitions = resolvePlotThemeRegistry(plotThemeDefinitions);
  const definition = name === undefined ? undefined : definitions.get(name);
  if (name !== undefined && definition === undefined) {
    const available = [...definitions.keys()].sort();
    throw new RetikzPlotError("Plot theme '" + name + "' is not registered.", {
      code: RetikzPlotErrorCode.ProviderUnknown,
      details: { providerKey: name, available },
    });
  }

  const layers: Array<DefaultsLayer> = [
    {
      kind: PlotThemeLayerKind.Neutral,
      path: '$default/' + mode,
      defaults: buildNeutralPlotDefaults(mode, tokens.palette.categorical),
      rules: getNeutralAxisRules(),
    },
  ];
  if (definition !== undefined) {
    try {
      const source = definition.resolve(canonicalTheme);
      layers.push({
        kind: PlotThemeLayerKind.Style,
        path: '$style/' + name + '/' + mode,
        ...(source.defaults === undefined ? {} : { defaults: source.defaults }),
        ...(source.rules === undefined ? {} : { rules: source.rules }),
      });
    } catch (cause) {
      throw new RetikzPlotError("Plot theme '" + name + "' resolution failed.", { cause });
    }
  }

  if (input.defaultPlot !== undefined || input.plotRules !== undefined) {
    layers.push({
      kind: PlotThemeLayerKind.Source,
      path: '$spec',
      ...(input.defaultPlot === undefined ? {} : { defaults: input.defaultPlot }),
      ...(input.plotRules === undefined ? {} : { rules: input.plotRules }),
    });
  }

  const defaults = layers.reduce<IRPlotDefaults>(
    (resolvedDefaults, layer) => applyPlotDefaults(resolvedDefaults, layer.defaults),
    {},
  );
  const palette = defaults.palette;
  if (
    palette === undefined ||
    palette.categorical === undefined ||
    palette.sequential === undefined ||
    palette.diverging === undefined ||
    palette.shape === undefined
  ) {
    throw new RetikzPlotError('Plot Neutral defaults must provide a complete palette.');
  }

  return {
    ...(name === undefined ? {} : { name }),
    mode,
    defaults: {
      ...defaults,
      palette: {
        categorical: [...palette.categorical],
        sequential: palette.sequential,
        diverging: palette.diverging,
        shape: [...palette.shape],
      },
    },
    layers: layers.map(layer => ({
      kind: layer.kind,
      path: layer.path,
      ...(layer.defaults === undefined ? {} : { defaults: layer.defaults }),
    })),
    rules: layers.flatMap(layer =>
      (layer.rules ?? []).map((rule, index) => ({
        kind: layer.kind,
        sourcePath: layer.path,
        path: layer.path + '/plotRules/' + index,
        rule,
      })),
    ),
  };
};
