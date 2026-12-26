import type { IRScope } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import { createPlotProviderContribution, PLOT_NAMESPACE } from '@retikz/plot';
import type { IRPlot } from '@retikz/plot';
import type { InputEmbedAdapter, InputEmbedContext } from '@retikz/vanilla';

import { normalizePlotSource } from './spec';
import type { InputPlotEmbed } from './spec';

/** 将 Plot 编写输入或 IR 规范下沉为 Core 节点与依赖提供者的 `InputEmbed` 适配器 */
export const plotInputEmbedAdapter = {
  kind: PLOT_NAMESPACE,
  lower: (props: InputPlotEmbed, _context: InputEmbedContext) => {
    const source = normalizePlotSource(props);
    const layout = props.lowerOptions?.layout;
    const width = source.width ?? layout?.width;
    const height = source.height ?? layout?.height;
    const spec =
      width === source.width && height === source.height
        ? source
        : {
            ...source,
            ...(width === undefined ? {} : { width }),
            ...(height === undefined ? {} : { height }),
          };
    const panelFields =
      props.panel === undefined
        ? undefined
        : pickDefined(props.panel, ['position', 'transforms', 'zIndex', 'clip', 'theme']);
    const node: IRPlot | IRScope =
      panelFields === undefined || Object.keys(panelFields).length === 0
        ? spec
        : { type: 'scope', ...panelFields, children: [spec] };
    const { preparedData, datasets, lowerOptions } = props;
    const hasWarnings = lowerOptions !== undefined && Object.hasOwn(lowerOptions, 'warnings');
    const { resolveLabel, warnings, onWarning, ...sharedOptions } = lowerOptions ?? {};
    const hasEnvelope = resolveLabel !== undefined || hasWarnings || onWarning !== undefined;
    const input = hasEnvelope
      ? {
          ...(preparedData === undefined ? {} : { preparedData }),
          ...(resolveLabel === undefined ? {} : { resolveLabel }),
          ...(hasWarnings ? { hasWarnings: true, warnings } : {}),
          ...(onWarning === undefined ? {} : { onWarning }),
        }
      : preparedData;
    return {
      node,
      providerDependencies: createPlotProviderContribution(datasets ?? {}, sharedOptions),
      ...(input === undefined ? {} : { runtimeInputs: [{ path: node === spec ? [] : ['children', 0], input }] }),
    };
  },
} satisfies InputEmbedAdapter<InputPlotEmbed>;
