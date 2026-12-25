import type { IRGraphicStyle, IRTextBlock } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  ChannelDefinitionResolveContext,
  ChannelScaleDescriptor,
  ChannelValueResolver,
  MarkChannels,
} from '../../contract';
import {
  ChannelTarget,
  collectLabelEncodingBindings,
  expandLabelEntries,
  getChannelField,
  getMarkChannelEncoding,
  getUnencodedMarkProperty,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import type { ChannelRegistry, MarkCoreHost } from '../../providers';
import { isBuiltinChannelName, reportChannelRowFailure, resolveLabelText } from '../../providers';
import type { IRPlotChannel, IRPlotLabelEncoding, IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { resolveMarkOperation } from '../mark';
import type {
  ChannelResolveContext,
  MarkChannelResolution,
  ResolvedChannelDeliveryBinding,
  ResolvedLabelChannelDeliveryBinding,
} from './types';

const resolveMarkChannelBinding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined => {
  if (mark.type === PlotMark.Link) {
    if (channel === 'ribbon.width') return mark.encodings.ribbon?.width;
    if (channel === 'ribbon.endWidth') return mark.encodings.ribbon?.endWidth;
  }
  return getMarkChannelEncoding(mark, channel);
};

const isLabelOnlyDefinition = (definition: AnyChannelDefinition): boolean =>
  definition.deliver !== undefined &&
  definition.deliver.node === undefined &&
  definition.deliver.path === undefined &&
  (definition.deliver.nodeLabel !== undefined || definition.deliver.pathLabel !== undefined);

const hasLabelHostDelivery = (definition: AnyChannelDefinition): boolean =>
  definition.deliver?.nodeLabel !== undefined || definition.deliver?.pathLabel !== undefined;

const assertCustomMarkChannels = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  supportsCellProjection: boolean,
  channelRegistry: ChannelRegistry,
  coordinateType: string | undefined,
): void => {
  const customChannels = mark.encodings?.channels;
  if (customChannels === undefined) return;

  for (const channel of Object.keys(customChannels)) {
    if (isBuiltinChannelName(channel)) {
      throw new RetikzPlotError(
        `plot: built-in channel "${channel}" must be declared directly on mark.encodings, not under encodings.channels`,
      );
    }
    const definition = channelRegistry.get(channel);
    if (!definition) throw new RetikzPlotError(`plot: channel "${channel}" is not registered`);
    const ownerCoordinate = channelRegistry.coordinateOwners.get(channel);
    if (ownerCoordinate !== undefined && coordinateType !== undefined && ownerCoordinate !== coordinateType) {
      throw new RetikzPlotError(`plot: channel "${channel}" is only supported under "${ownerCoordinate}" coordinate`);
    }
    if (channelRegistry.cellProjectionChannels.has(channel) && !supportsCellProjection) {
      throw new RetikzPlotError(`plot: channel "${channel}" is only supported on interval marks`);
    }
    if (isLabelOnlyDefinition(definition)) {
      throw new RetikzPlotError(
        `plot: label channel "${channel}" must be declared under encodings.label.channels, not encodings.channels`,
      );
    }
    if (definition.deliver !== undefined && definition.deliver[markHost] === undefined) {
      throw new RetikzPlotError(`plot: mark "${mark.type}" does not consume channel "${channel}"`);
    }
  }
};

const createTextFieldResolver = (
  context: ChannelResolveContext,
  options: {
    channel: string;
    labelIndex?: number;
    field?: string;
    fixedText?: IRTextBlock;
    displayFormat?: string;
    runtime?: NonNullable<ChannelResolveContext['resolveLabel']>[string];
  },
): ChannelValueResolver<IRTextBlock> | undefined => {
  const { field, fixedText, displayFormat, runtime, channel, labelIndex } = options;
  if (field === undefined && fixedText === undefined && runtime === undefined) return undefined;

  const fieldType = field === undefined ? undefined : context.model.find(item => item.name === field)?.type;
  const diagnostics = context.diagnostics;
  return row => {
    if (runtime !== undefined) {
      return resolveLabelText(fixedText, row, { fieldType, resolveLabel: runtime, field, displayFormat });
    }
    if (field !== undefined) {
      const resolved = resolveLabelText(fixedText, row, { fieldType, field, displayFormat });
      if (resolved !== undefined) return resolved;
      if (diagnostics !== undefined) {
        reportChannelRowFailure(diagnostics, {
          channel,
          ...(labelIndex === undefined ? {} : { labelIndex }),
          field,
          row,
          raw: readFieldPath(row, field),
        });
      }
      return fixedText;
    }
    return fixedText;
  };
};

/** 解析图元内置文本（point.text、label[i].text 与运行时 resolveLabel 回调），与自定义通道 values 隔离 */
const resolveBuiltinTextChannels = (
  mark: IRPlotMark,
  context: ChannelResolveContext,
): {
  text?: ChannelValueResolver<IRTextBlock>;
  labelTexts?: Record<number, ChannelValueResolver<IRTextBlock>>;
} => {
  const fixedLabels = expandLabelEntries(mark.properties?.label);
  const encodedLabels = expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label);
  const runtime = mark.id !== undefined ? context.resolveLabel?.[mark.id] : undefined;
  const isPointText =
    mark.type === PlotMark.Point && (mark.encodings.text !== undefined || mark.properties?.text !== undefined);

  const text = isPointText
    ? createTextFieldResolver(context, {
        channel: 'text',
        field: mark.encodings.text,
        fixedText: mark.properties?.text,
        displayFormat: mark.properties?.displayFormat,
        runtime,
      })
    : undefined;

  const labelTexts: Record<number, ChannelValueResolver<IRTextBlock>> = {};
  const labelCount = Math.max(fixedLabels.length, encodedLabels.length, !isPointText && runtime !== undefined ? 1 : 0);
  for (let index = 0; index < labelCount; index += 1) {
    const encoded = encodedLabels.at(index);
    const source = fixedLabels.at(index);
    const labelRuntime = !isPointText && index === 0 ? runtime : undefined;
    if (encoded?.text === undefined && labelRuntime === undefined) continue;
    const displayFormat =
      source !== undefined && 'displayFormat' in source && typeof source.displayFormat === 'string'
        ? source.displayFormat
        : undefined;
    const resolver = createTextFieldResolver(context, {
      channel: 'label.text',
      labelIndex: index,
      field: encoded?.text,
      fixedText: source?.text,
      displayFormat,
      runtime: labelRuntime,
    });
    if (resolver !== undefined) labelTexts[index] = resolver;
  }

  return {
    ...(text === undefined ? {} : { text }),
    ...(Object.keys(labelTexts).length === 0 ? {} : { labelTexts }),
  };
};

const createLabelChannelResolver = (options: {
  location: string;
  diagnosticChannel: string;
  labelIndex: number;
  field: string;
  resolver: ChannelValueResolver<JsonValue>;
  diagnostics: ChannelResolveContext['diagnostics'];
}): ChannelValueResolver<JsonValue> => {
  const { location, diagnosticChannel, labelIndex, field, resolver, diagnostics } = options;
  return row => {
    let value: JsonValue | undefined;
    try {
      value = resolver(row);
    } catch (cause) {
      throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
    }
    if (value === undefined && diagnostics !== undefined) {
      reportChannelRowFailure(diagnostics, {
        channel: diagnosticChannel,
        labelIndex,
        field,
        row,
        raw: readFieldPath(row, field),
      });
    }
    return value;
  };
};

const resolveLabelChannelBindings = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  context: ChannelResolveContext,
  definitionContext: ChannelDefinitionResolveContext,
): Record<number, Array<ResolvedLabelChannelDeliveryBinding>> | undefined => {
  const { channels: channelRegistry } = context.registries;
  const labelTarget = markHost === 'node' ? ChannelTarget.NodeLabel : ChannelTarget.PathLabel;
  const diagnostics = context.diagnostics;
  const labelBindings: Record<number, Array<ResolvedLabelChannelDeliveryBinding>> = {};
  let hasLabelBindings = false;

  for (const [index, label] of expandLabelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
    if ('channels' in label && label.channels !== undefined) {
      for (const target of Object.keys(label.channels)) {
        if (isBuiltinChannelName(target)) {
          throw new RetikzPlotError(
            `Mark "${mark.id ?? mark.type}" label[${index}].channels.${target}: built-in label channel must be declared directly on label, not under label.channels`,
          );
        }
        const ownerCoordinate = channelRegistry.coordinateOwners.get(target);
        if (
          ownerCoordinate !== undefined &&
          context.coordinateType !== undefined &&
          ownerCoordinate !== context.coordinateType
        ) {
          throw new RetikzPlotError(
            `plot: channel "${target}" is only supported under "${ownerCoordinate}" coordinate`,
          );
        }
      }
    }

    const bucket: Array<ResolvedLabelChannelDeliveryBinding> = [];

    for (const [target, binding] of collectLabelEncodingBindings(label)) {
      const definition = channelRegistry.get(target);
      const location = `Mark "${mark.id ?? mark.type}" label[${index}].${target}`;
      const diagnosticChannel = `label.${target}`;
      if (definition === undefined || !hasLabelHostDelivery(definition)) {
        throw new RetikzPlotError(`${location}: label channel is not registered`);
      }
      const isBuiltin = isBuiltinChannelName(target);
      const field = getChannelField(binding);
      const hostWriter = markHost === 'node' ? definition.deliver?.nodeLabel : definition.deliver?.pathLabel;
      if (hostWriter === undefined) throw new RetikzPlotError(`${location}: unsupported label host`);

      let resolution;
      try {
        resolution = definition.resolve(definitionContext, binding, labelTarget, mark);
      } catch (cause) {
        throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
      }
      if (resolution === undefined) continue;

      bucket.push({
        channel: target,
        definition,
        location,
        isBuiltin,
        resolver: createLabelChannelResolver({
          location,
          diagnosticChannel,
          labelIndex: index,
          field,
          resolver: row => resolution.resolver(row),
          diagnostics,
        }),
      });
    }

    if (bucket.length > 0) {
      labelBindings[index] = bucket;
      hasLabelBindings = true;
    }
  }

  return hasLabelBindings ? labelBindings : undefined;
};

/** 确定可提升到外层 `IRScope.defaults.style` 的未编码共享静态样式（优先级裁决归 resolve 层） */
const resolveStaticScopeStyle = (mark: IRPlotMark): IRGraphicStyle | undefined => {
  const strokeWidth = getUnencodedMarkProperty<number>(mark, 'strokeWidth');
  const opacity = getUnencodedMarkProperty<IRGraphicStyle['opacity']>(mark, 'opacity');

  if (strokeWidth === undefined && opacity === undefined) return undefined;

  return {
    ...(strokeWidth === undefined ? {} : { strokeWidth }),
    ...(opacity === undefined ? {} : { opacity }),
  };
};

/** 解析当前 mark 可消费的视觉通道定义，同步产出纯语义 `MarkChannels` 与供 pipeline 绑定执行 `deliver` 的待投递绑定 */
export const resolveMarkChannelResolution = (
  mark: IRPlotMark,
  context: ChannelResolveContext,
): MarkChannelResolution => {
  const { channels: channelRegistry, marks: markRegistry } = context.registries;
  const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
  const markHost = operationResolution.definition.host;

  assertCustomMarkChannels(
    mark,
    markHost,
    operationResolution.definition.supportsCellProjection === true,
    channelRegistry,
    context.coordinateType,
  );

  const values: Record<string, ChannelValueResolver> = {};
  const markBindings: Array<ResolvedChannelDeliveryBinding> = [];
  const descriptors: Array<ChannelScaleDescriptor> = [];

  const diagnostics = context.diagnostics;
  const definitionContext: ChannelDefinitionResolveContext = {
    resolveScaleMapping: context.resolveScaleMapping,
    plot: context.plot,
    rows: context.rows,
    model: context.model,
    resolveChannelScale: context.resolveChannelScale,
    resolveCategoryDomain: context.resolveCategoryDomain,
    resolveColorScheme: context.resolveColorScheme,
    ...(context.palette !== undefined ? { palette: context.palette } : {}),
    ...(diagnostics !== undefined ? { diagnostics } : {}),
  };

  const { text, labelTexts } = resolveBuiltinTextChannels(mark, context);
  const labelBindings = resolveLabelChannelBindings(mark, markHost, context, definitionContext);
  const scopeStyle = resolveStaticScopeStyle(mark);

  for (const definition of channelRegistry.values()) {
    if (definition.deliver !== undefined && definition.deliver[markHost] === undefined) continue;

    const binding = resolveMarkChannelBinding(mark, definition.channel);
    if (binding === undefined) continue;

    const target: ChannelTarget = definition.deliver === undefined ? ChannelTarget.Mark : markHost;
    const resolution = definition.resolve(definitionContext, binding, target, mark);
    if (resolution === undefined) continue;

    const isBuiltin = isBuiltinChannelName(definition.channel);
    const boundField = isBuiltin ? undefined : getChannelField(binding);
    const resolver: ChannelValueResolver =
      !isBuiltin && diagnostics !== undefined && boundField !== undefined
        ? row => {
            const value = resolution.resolver(row);
            if (value === undefined) {
              reportChannelRowFailure(diagnostics, {
                channel: definition.channel,
                field: boundField,
                row,
                raw: readFieldPath(row, boundField),
              });
            }
            return value;
          }
        : row => resolution.resolver(row);

    values[definition.channel] = resolver;

    if (definition.deliver?.[markHost] !== undefined) {
      markBindings.push({
        channel: definition.channel,
        definition,
        resolver,
      });
    }

    if (resolution.descriptor !== undefined) descriptors.push(resolution.descriptor);
  }

  return {
    channels: {
      defaultColor: context.defaultColor,
      ...(scopeStyle === undefined ? {} : { scopeStyle }),
      ...(text === undefined ? {} : { text }),
      ...(labelTexts === undefined ? {} : { labelTexts }),
      values,
      descriptors,
    },
    bindings: {
      host: markHost,
      mark: markBindings,
      ...(labelBindings === undefined ? {} : { labels: labelBindings }),
    },
  };
};

/** 解析当前 mark 的纯语义视觉通道集合（供图例、留白与定位等不执行 Core 投递的消费方使用） */
export const resolveMarkChannels = (mark: IRPlotMark, context: ChannelResolveContext): MarkChannels =>
  resolveMarkChannelResolution(mark, context).channels;
