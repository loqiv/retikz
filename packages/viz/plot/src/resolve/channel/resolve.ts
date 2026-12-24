import type { IRGraphicStyle, IRNode, IRNodeLabel, IRPaintValue, IRPath, IRPathLabel } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { readFieldPath } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  ChannelDefinitionResolveContext,
  ChannelDelivery,
  ChannelDeliveryContext,
  ChannelResolution,
  ChannelValueResolver,
  MarkChannels,
  ScaleDescriptor,
} from '../../contract';
import {
  authoredMarkProperty,
  channelField,
  ChannelTarget,
  labelEncodingBindings,
  labelEntries,
  markChannelEncoding,
  markProperty,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import type { ChannelRegistry, MarkCoreHost } from '../../providers';
import { isBuiltinChannelName, labelOf, reportChannelRowFailure } from '../../providers';
import type { IRPlotChannel, IRPlotLabelEncoding, IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import { resolveMarkOperation } from '../mark';
import type { ChannelResolveContext } from './types';

const resolveMarkChannelBinding = (mark: IRPlotMark, channel: string): IRPlotChannel | undefined => {
  if (mark.type === PlotMark.Link) {
    if (channel === 'ribbon.width') return mark.encodings.ribbon?.width;
    if (channel === 'ribbon.endWidth') return mark.encodings.ribbon?.endWidth;
  }
  return markChannelEncoding(mark, channel);
};

const isLabelOnlyDefinition = (definition: AnyChannelDefinition): boolean =>
  definition.deliver !== undefined &&
  definition.deliver.node === undefined &&
  definition.deliver.path === undefined &&
  (definition.deliver.nodeLabel !== undefined || definition.deliver.pathLabel !== undefined);

const supportsLabelHost = (definition: AnyChannelDefinition): boolean =>
  definition.deliver?.nodeLabel !== undefined || definition.deliver?.pathLabel !== undefined;

const validateCustomMarkChannels = (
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

const createTextFieldResolver = <TText extends IRNode['text']>(
  context: ChannelResolveContext,
  options: {
    channel: string;
    labelIndex?: number;
    field?: string;
    fixedText?: TText;
    displayFormat?: string;
    runtime?: NonNullable<ChannelResolveContext['resolveLabel']>[string];
  },
): ChannelValueResolver<NonNullable<TText>> | undefined => {
  const { field, fixedText, displayFormat, runtime, channel, labelIndex } = options;
  if (field === undefined && fixedText === undefined && runtime === undefined) return undefined;

  const fieldType = field === undefined ? undefined : context.model.find(item => item.name === field)?.type;
  const diagnostics = context.diagnostics;
  return row => {
    if (runtime !== undefined) {
      return labelOf(fixedText, row, { fieldType, resolveLabel: runtime, field, displayFormat }) as
        | NonNullable<TText>
        | undefined;
    }
    if (field !== undefined) {
      const resolved = labelOf(fixedText, row, { fieldType, field, displayFormat });
      if (resolved !== undefined) return resolved as NonNullable<TText>;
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
  text?: ChannelValueResolver<NonNullable<IRNode['text']>>;
  labelTexts?: Record<number, ChannelValueResolver<IRNodeLabel['text']>>;
} => {
  const fixedLabels = labelEntries(mark.properties?.label);
  const encodedLabels = labelEntries<IRPlotLabelEncoding>(mark.encodings?.label);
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

  const labelTexts: Record<number, ChannelValueResolver<IRNodeLabel['text']>> = {};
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

/** 同步完整 draft 到目标标签对象（含属性增改与删除），保证异常隔离与直接写入语义完全一致 */
const commitIsolatedLabelDraft = <TLabel extends IRNodeLabel | IRPathLabel>(output: TLabel, draft: TLabel): void => {
  const target = output as Record<string, unknown>;
  const next = draft as Record<string, unknown>;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(next, key)) delete target[key];
  }
  Object.assign(target, next);
};

const createLabelDelivery = <TTarget extends IRNodeLabel | IRPathLabel>(options: {
  channel: string;
  location: string;
  diagnosticChannel: string;
  labelIndex: number;
  field: string;
  isBuiltin: boolean;
  resolution: ChannelResolution<JsonValue>;
  writer: (target: TTarget, value: never, context: ChannelDeliveryContext) => void;
  diagnostics: ChannelResolveContext['diagnostics'];
}): ChannelDelivery<TTarget> => {
  const { channel, location, diagnosticChannel, labelIndex, field, isBuiltin, resolution, writer, diagnostics } =
    options;
  return {
    channel,
    resolver: row => {
      let value: JsonValue | undefined;
      try {
        value = resolution.resolver(row);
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
    },
    deliver: (output, value, deliveryContext) => {
      if (isBuiltin) {
        try {
          writer(output, value as never, deliveryContext);
        } catch (cause) {
          throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
        }
        return;
      }
      const draft = structuredClone(output);
      try {
        writer(draft, value as never, deliveryContext);
      } catch (cause) {
        throw new RetikzPlotError(`${location}: label channel delivery failed`, { cause });
      }
      commitIsolatedLabelDraft(output, draft);
    },
  };
};

const resolveLabelDeliveries = (
  mark: IRPlotMark,
  markHost: MarkCoreHost,
  context: ChannelResolveContext,
  definitionContext: ChannelDefinitionResolveContext,
): {
  nodeLabelDeliveries?: Record<number, Array<ChannelDelivery<IRNodeLabel>>>;
  pathLabelDeliveries?: Record<number, Array<ChannelDelivery<IRPathLabel>>>;
} => {
  const { channels: channelRegistry } = context.registries;
  const labelTarget = markHost === 'node' ? ChannelTarget.NodeLabel : ChannelTarget.PathLabel;
  const diagnostics = context.diagnostics;
  const nodeLabelDeliveries: Record<number, Array<ChannelDelivery<IRNodeLabel>>> = {};
  const pathLabelDeliveries: Record<number, Array<ChannelDelivery<IRPathLabel>>> = {};
  let hasNodeDeliveries = false;
  let hasPathDeliveries = false;

  for (const [index, label] of labelEntries<IRPlotLabelEncoding>(mark.encodings?.label).entries()) {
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

    const nodeBucket: Array<ChannelDelivery<IRNodeLabel>> = [];
    const pathBucket: Array<ChannelDelivery<IRPathLabel>> = [];

    for (const [target, binding] of labelEncodingBindings(label)) {
      const definition = channelRegistry.get(target);
      const location = `Mark "${mark.id ?? mark.type}" label[${index}].${target}`;
      const diagnosticChannel = `label.${target}`;
      if (definition === undefined || !supportsLabelHost(definition)) {
        throw new RetikzPlotError(`${location}: label channel is not registered`);
      }
      const isBuiltin = isBuiltinChannelName(target);
      const field = channelField(binding);

      if (markHost === 'node') {
        const writer = definition.deliver?.nodeLabel;
        if (writer === undefined) throw new RetikzPlotError(`${location}: unsupported label host`);
        let resolution;
        try {
          resolution = definition.resolve(definitionContext, binding, labelTarget, mark);
        } catch (cause) {
          throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
        }
        if (resolution === undefined) continue;
        nodeBucket.push(
          createLabelDelivery({
            channel: target,
            location,
            diagnosticChannel,
            labelIndex: index,
            field,
            isBuiltin,
            resolution,
            writer,
            diagnostics,
          }),
        );
      } else {
        const writer = definition.deliver?.pathLabel;
        if (writer === undefined) throw new RetikzPlotError(`${location}: unsupported label host`);
        let resolution;
        try {
          resolution = definition.resolve(definitionContext, binding, labelTarget, mark);
        } catch (cause) {
          throw new RetikzPlotError(`${location}: label channel resolution failed`, { cause });
        }
        if (resolution === undefined) continue;
        pathBucket.push(
          createLabelDelivery({
            channel: target,
            location,
            diagnosticChannel,
            labelIndex: index,
            field,
            isBuiltin,
            resolution,
            writer,
            diagnostics,
          }),
        );
      }
    }

    if (nodeBucket.length > 0) {
      nodeLabelDeliveries[index] = nodeBucket;
      hasNodeDeliveries = true;
    }
    if (pathBucket.length > 0) {
      pathLabelDeliveries[index] = pathBucket;
      hasPathDeliveries = true;
    }
  }

  return {
    ...(hasNodeDeliveries ? { nodeLabelDeliveries } : {}),
    ...(hasPathDeliveries ? { pathLabelDeliveries } : {}),
  };
};

/** 确定可提升到外层 `IRScope.defaults.style` 的未编码共享静态样式（优先级裁决归 resolve 层） */
const resolveStaticScopeStyle = (mark: IRPlotMark): IRGraphicStyle | undefined => {
  const strokeWidth = markProperty<number>(mark, 'strokeWidth');
  const overall = markProperty<number>(mark, 'opacity');
  const fill = markProperty<number>(mark, 'fillOpacity');
  const stroke = markProperty<number>(mark, 'strokeOpacity');

  if (strokeWidth === undefined && overall === undefined && fill === undefined && stroke === undefined) {
    return undefined;
  }

  return mergeGraphicStyle(
    strokeWidth === undefined ? undefined : { strokeWidth },
    overall === undefined && fill === undefined && stroke === undefined
      ? undefined
      : {
          opacity: {
            ...(overall === undefined ? {} : { overall }),
            ...(fill === undefined ? {} : { fill }),
            ...(stroke === undefined ? {} : { stroke }),
          },
        },
  );
};

/** 在全部 paint 通道解析完成后补充 opacity 图例的继承颜色，避免受注册表顺序影响 */
const applyOpacityLegendColor = (descriptors: Array<ScaleDescriptor>, mark: IRPlotMark, defaultColor: string): void => {
  if (!descriptors.some(descriptor => descriptor.channel === 'opacity')) return;

  const colors = new Set<string>();
  for (const channel of ['color', 'fill', 'stroke'] as const) {
    const paintDescriptor = descriptors.find(descriptor => descriptor.channel === channel);
    if (paintDescriptor !== undefined) {
      for (const paint of paintDescriptor.range) {
        if (paint === 'none') continue;
        colors.add(typeof paint === 'string' ? paint : 'currentColor');
      }
    } else {
      const staticPaint = authoredMarkProperty<IRPaintValue>(mark, channel);
      if (staticPaint !== undefined && staticPaint !== 'none') {
        colors.add(typeof staticPaint === 'string' ? staticPaint : 'currentColor');
      }
    }
  }
  const color = colors.size === 0 ? defaultColor : colors.size === 1 ? [...colors][0] : 'currentColor';
  for (const [index, descriptor] of descriptors.entries()) {
    if (descriptor.channel === 'opacity') descriptors[index] = { ...descriptor, defaultColor: color };
  }
};

/** 解析当前 mark 可消费的视觉通道定义，并组装 values / text / labelTexts / scopeStyle / deliveries / descriptors */
export const resolveMarkChannels = (mark: IRPlotMark, context: ChannelResolveContext): MarkChannels => {
  const { channels: channelRegistry, marks: markRegistry } = context.registries;
  const operationResolution = resolveMarkOperation(mark, { registry: markRegistry });
  const markHost = operationResolution.definition.host;

  validateCustomMarkChannels(
    mark,
    markHost,
    operationResolution.definition.buildCell !== undefined,
    channelRegistry,
    context.coordinateType,
  );

  const values: Record<string, ChannelValueResolver> = {};
  const nodeDeliveries: Array<ChannelDelivery<IRNode>> = [];
  const pathDeliveries: Array<ChannelDelivery<IRPath>> = [];
  const descriptors: Array<ScaleDescriptor> = [];

  const staticFill = authoredMarkProperty<IRPaintValue>(mark, 'fill');
  const staticColor = authoredMarkProperty<IRPaintValue>(mark, 'color');
  const descriptorDefaultColor =
    typeof staticFill === 'string' ? staticFill : typeof staticColor === 'string' ? staticColor : context.defaultColor;

  const registerDescriptor = (descriptor: ScaleDescriptor | undefined): void => {
    if (descriptor === undefined) return;
    descriptors.push(
      descriptor.channel === 'shape' || descriptor.channel === 'size'
        ? { ...descriptor, defaultColor: descriptorDefaultColor }
        : descriptor,
    );
  };

  const diagnostics = context.diagnostics;
  const definitionContext: ChannelDefinitionResolveContext = {
    resolveScaleMapping: context.resolveScaleMapping,
    node: context.node,
    rows: context.rows,
    model: context.model,
    resolveChannelScale: context.resolveChannelScale,
    resolveCategoryDomain: context.resolveCategoryDomain,
    resolveColorScheme: context.resolveColorScheme,
    ...(context.palette !== undefined ? { palette: context.palette } : {}),
    ...(diagnostics !== undefined ? { diagnostics } : {}),
  };

  const { text, labelTexts } = resolveBuiltinTextChannels(mark, context);
  const { nodeLabelDeliveries, pathLabelDeliveries } = resolveLabelDeliveries(
    mark,
    markHost,
    context,
    definitionContext,
  );
  const scopeStyle = resolveStaticScopeStyle(mark);

  for (const definition of channelRegistry.values()) {
    if (definition.deliver !== undefined && definition.deliver[markHost] === undefined) continue;

    const binding = resolveMarkChannelBinding(mark, definition.channel);
    if (binding === undefined) continue;

    const target: ChannelTarget = definition.deliver === undefined ? ChannelTarget.Mark : markHost;
    const resolution = definition.resolve(definitionContext, binding, target, mark);
    if (resolution === undefined) continue;

    const isBuiltin = isBuiltinChannelName(definition.channel);
    const boundField = isBuiltin ? undefined : channelField(binding);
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
        : resolution.resolver;

    values[definition.channel] = resolver;

    if (markHost === 'node' && definition.deliver?.node !== undefined) {
      const deliverNode = definition.deliver.node;
      nodeDeliveries.push({
        channel: definition.channel,
        resolver,
        deliver: (node, value, deliveryContext) => deliverNode(node, value as never, deliveryContext),
      });
    } else if (markHost === 'path' && definition.deliver?.path !== undefined) {
      const deliverPath = definition.deliver.path;
      pathDeliveries.push({
        channel: definition.channel,
        resolver,
        deliver: (path, value, deliveryContext) => deliverPath(path, value as never, deliveryContext),
      });
    }

    registerDescriptor(resolution.descriptor);
  }

  applyOpacityLegendColor(descriptors, mark, context.defaultColor);

  return {
    defaultColor: context.defaultColor,
    ...(scopeStyle === undefined ? {} : { scopeStyle }),
    ...(text === undefined ? {} : { text }),
    ...(labelTexts === undefined ? {} : { labelTexts }),
    values,
    nodeDeliveries,
    pathDeliveries,
    ...(nodeLabelDeliveries === undefined ? {} : { nodeLabelDeliveries }),
    ...(pathLabelDeliveries === undefined ? {} : { pathLabelDeliveries }),
    descriptors,
  };
};
