import type {
  IRContextualColor,
  IRFont,
  IRGraphicStyle,
  IRNode,
  IRNodeLabel,
  IRPath,
  IRPathLabel,
  IRShapeValue,
  NodeLabelPlacement,
} from '@retikz/core';
import type { JsonValue } from '@retikz/foundation';

import { RetikzPlotError } from '../../../error';
import { getMarkChannelEncoding } from '../../../resolve';
import type {
  IRPlotMark,
  PlotNodeLabelPositionValue,
  PlotNodeLabelRotateValue,
  PlotPathLabelPositionValue,
} from '../../../schemas';
import type { MarkLowerContext } from './contract';

type MergeGraphicStyle = (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle;

type BuiltinWriter<TTarget> = (target: TTarget, value: JsonValue, mergeGraphicStyle: MergeGraphicStyle) => void;

/** 单个已筛选的内置节点通道写入器条目 */
export type BuiltinNodeChannelWriterEntry = readonly [string, BuiltinWriter<IRNode>];

/** 单个已筛选的内置路径通道写入器条目 */
export type BuiltinPathChannelWriterEntry = readonly [string, BuiltinWriter<IRPath>];

const EMPTY_EVALUATED_NODE_CHANNELS: ReadonlyArray<readonly [BuiltinWriter<IRNode>, JsonValue]> = Object.freeze([]);

const cloneShapeValue = (shape: IRShapeValue): IRShapeValue =>
  typeof shape === 'string' ? shape : structuredClone(shape);

const BUILTIN_NODE_CHANNEL_WRITERS: ReadonlyArray<readonly [string, BuiltinWriter<IRNode>]> = [
  [
    'opacity',
    (node, value, mergeStyle) => {
      node.style = mergeStyle(node.style, { opacity: { overall: value as number } });
    },
  ],
  [
    'opacity.fill',
    (node, value, mergeStyle) => {
      node.style = mergeStyle(node.style, { opacity: { fill: value as number } });
    },
  ],
  [
    'opacity.stroke',
    (node, value, mergeStyle) => {
      node.style = mergeStyle(node.style, { opacity: { stroke: value as number } });
    },
  ],
  [
    'strokeWidth',
    (node, value) => {
      node.style = { ...node.style, strokeWidth: value as number };
    },
  ],
  [
    'zIndex',
    (node, value) => {
      node.zIndex = value as number;
    },
  ],
  [
    'dashPattern',
    (node, value) => {
      node.style = { ...node.style, dashPattern: value as Array<number> };
    },
  ],
  [
    'rotate',
    (node, value) => {
      if (typeof value === 'number') node.rotate = value;
    },
  ],
  [
    'textColor',
    (node, value) => {
      node.style = { ...node.style, textColor: value as IRContextualColor };
    },
  ],
  [
    'dashed',
    (node, value) => {
      node.style = { ...node.style, dashed: value as boolean };
    },
  ],
  [
    'size',
    (node, value) => {
      node.layout = { ...node.layout, minimumSize: (value as number) * Math.SQRT2 };
    },
  ],
  [
    'shape',
    (node, value) => {
      node.shape = cloneShapeValue(value as IRShapeValue);
    },
  ],
];

const BUILTIN_PATH_CHANNEL_WRITERS: ReadonlyArray<readonly [string, BuiltinWriter<IRPath>]> = [
  [
    'opacity',
    (path, value, mergeStyle) => {
      path.style = mergeStyle(path.style, { opacity: { overall: value as number } });
    },
  ],
  [
    'opacity.fill',
    (path, value, mergeStyle) => {
      path.style = mergeStyle(path.style, { opacity: { fill: value as number } });
    },
  ],
  [
    'opacity.stroke',
    (path, value, mergeStyle) => {
      path.style = mergeStyle(path.style, { opacity: { stroke: value as number } });
    },
  ],
  [
    'strokeWidth',
    (path, value) => {
      path.style = { ...path.style, strokeWidth: value as number };
    },
  ],
  [
    'zIndex',
    (path, value) => {
      path.zIndex = value as number;
    },
  ],
  [
    'dashPattern',
    (path, value) => {
      path.style = { ...path.style, dashPattern: value as Array<number> };
    },
  ],
];

const writeLabelFontLeaf = <TKey extends keyof IRFont>(
  label: { font?: IRFont },
  leaf: TKey,
  value: JsonValue,
): void => {
  label.font = { ...label.font, [leaf]: value };
};

const BUILTIN_NODE_LABEL_CHANNEL_WRITERS: ReadonlyArray<
  readonly [string, (label: IRNodeLabel, value: JsonValue) => void]
> = [
  [
    'opacity',
    (label, value) => {
      label.opacity = value as number;
    },
  ],
  [
    'rotate',
    (label, value) => {
      label.rotate = value as PlotNodeLabelRotateValue;
    },
  ],
  [
    'textColor',
    (label, value) => {
      label.textColor = value as IRContextualColor;
    },
  ],
  ['font.size', (label, value) => writeLabelFontLeaf(label, 'size', value)],
  ['font.weight', (label, value) => writeLabelFontLeaf(label, 'weight', value)],
  [
    'position',
    (label, value) => {
      label.position = value as PlotNodeLabelPositionValue;
    },
  ],
  [
    'placement',
    (label, value) => {
      label.placement = value as NodeLabelPlacement;
    },
  ],
];

const BUILTIN_PATH_LABEL_CHANNEL_WRITERS: ReadonlyArray<
  readonly [string, (label: IRPathLabel, value: JsonValue) => void]
> = [
  [
    'opacity',
    (label, value) => {
      label.opacity = value as number;
    },
  ],
  [
    'textColor',
    (label, value) => {
      label.textColor = value as IRContextualColor;
    },
  ],
  ['font.size', (label, value) => writeLabelFontLeaf(label, 'size', value)],
  ['font.weight', (label, value) => writeLabelFontLeaf(label, 'weight', value)],
  [
    'position',
    (label, value) => {
      label.position = value as PlotPathLabelPositionValue;
    },
  ],
];

/** 同步完整 draft 到目标标签对象（含属性增改与删除），保证异常隔离与直接写入语义完全一致 */
const commitIsolatedLabelDraft = <TLabel extends IRNodeLabel | IRPathLabel>(output: TLabel, draft: TLabel): void => {
  const target = output as Record<string, unknown>;
  const next = draft as Record<string, unknown>;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(next, key)) delete target[key];
  }
  Object.assign(target, next);
};

/** 在 `structuredClone` 草稿隔离事务内执行外部标签补丁（支持属性增改与删除，抛错不污染原对象并保留 `cause`） */
export const applyIsolatedLabelPatch = <TLabel extends IRNodeLabel | IRPathLabel>(
  output: TLabel,
  location: string,
  apply: (draft: TLabel) => void,
): void => {
  const draft = structuredClone(output);
  try {
    apply(draft);
  } catch (cause) {
    if (cause instanceof RetikzPlotError) throw cause;
    throw new RetikzPlotError(`${location}: mark lower label patch failed`, { cause });
  }
  commitIsolatedLabelDraft(output, draft);
};

/** 按图元声明的编码预筛需要执行的内置节点通道写入器，避免未绑定通道逐行探测 */
export const selectActiveBuiltinNodeWriters = (mark: IRPlotMark): ReadonlyArray<BuiltinNodeChannelWriterEntry> =>
  BUILTIN_NODE_CHANNEL_WRITERS.filter(([channel]) => getMarkChannelEncoding(mark, channel) !== undefined);

/** 按图元声明的编码预筛需要执行的内置路径通道写入器，避免未绑定通道逐行探测 */
export const selectActiveBuiltinPathWriters = (mark: IRPlotMark): ReadonlyArray<BuiltinPathChannelWriterEntry> =>
  BUILTIN_PATH_CHANNEL_WRITERS.filter(([channel]) => getMarkChannelEncoding(mark, channel) !== undefined);

/** 求值当前节点项全部已绑定内置通道值（未绑定任何通道时零分配返回共享空结果） */
export const evaluateBuiltinNodeChannelValues = (
  itemIndex: number,
  context: Pick<MarkLowerContext, 'readItemChannel'>,
  writers: ReadonlyArray<BuiltinNodeChannelWriterEntry> = BUILTIN_NODE_CHANNEL_WRITERS,
): ReadonlyArray<readonly [BuiltinWriter<IRNode>, JsonValue]> => {
  if (writers.length === 0) return EMPTY_EVALUATED_NODE_CHANNELS;
  let evaluated: Array<readonly [BuiltinWriter<IRNode>, JsonValue]> | undefined;
  for (const [channel, write] of writers) {
    const value = context.readItemChannel(itemIndex, channel);
    if (value !== undefined) {
      evaluated ??= [];
      evaluated.push([write, value]);
    }
  }
  return evaluated ?? EMPTY_EVALUATED_NODE_CHANNELS;
};

/** 将预求值的内置节点通道写入 Core 节点 */
export const writeBuiltinNodeChannelValues = (
  node: IRNode,
  evaluated: ReadonlyArray<readonly [BuiltinWriter<IRNode>, JsonValue]>,
  mergeGraphicStyle: MergeGraphicStyle,
): void => {
  if (evaluated.length === 0) return;
  for (const [write, value] of evaluated) {
    write(node, value, mergeGraphicStyle);
  }
};

/** 将当前路径项全部已绑定内置通道写入 Core 路径 */
export const applyBuiltinPathChannels = (
  path: IRPath,
  itemIndex: number,
  context: Pick<MarkLowerContext, 'readItemChannel' | 'mergeGraphicStyle'>,
  writers: ReadonlyArray<BuiltinPathChannelWriterEntry> = BUILTIN_PATH_CHANNEL_WRITERS,
): void => {
  if (writers.length === 0) return;
  for (const [channel, write] of writers) {
    const value = context.readItemChannel(itemIndex, channel);
    if (value !== undefined) write(path, value, context.mergeGraphicStyle);
  }
};

/** 将当前节点标签全部已绑定内置通道写入 Core 节点标签 */
export const applyBuiltinNodeLabelChannels = (
  label: IRNodeLabel,
  itemIndex: number,
  labelIndex: number,
  context: Pick<MarkLowerContext, 'readItemLabelChannel'>,
): void => {
  for (const [channel, write] of BUILTIN_NODE_LABEL_CHANNEL_WRITERS) {
    const value = context.readItemLabelChannel(itemIndex, labelIndex, channel);
    if (value !== undefined) write(label, value);
  }
};

/** 将当前路径标签全部已绑定内置通道写入 Core 路径标签 */
export const applyBuiltinPathLabelChannels = (
  label: IRPathLabel,
  itemIndex: number,
  labelIndex: number,
  context: Pick<MarkLowerContext, 'readItemLabelChannel'>,
): void => {
  for (const [channel, write] of BUILTIN_PATH_LABEL_CHANNEL_WRITERS) {
    const value = context.readItemLabelChannel(itemIndex, labelIndex, channel);
    if (value !== undefined) write(label, value);
  }
};
