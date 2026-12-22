import type { AnyChannelDefinition } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { BuiltinTextChannelOptions } from './features';
import {
  createBuiltinPaintChannels,
  createBuiltinTextChannels,
  intervalPullChannel,
  NODE_CHANNELS,
  PATH_CHANNELS,
  SCOPE_CHANNELS,
  LABEL_CHANNELS,
} from './features';

/** 保留的内置通道名集合，扩展通道名不得与之冲突；同名内置通道可按 kind 注册多个定义 */
const BUILTIN_CHANNEL_NAMES: ReadonlySet<string> = new Set<string>([
  ...LABEL_CHANNELS.map(definition => definition.channel),
  'x',
  'y',
  'z',
  'color',
  'textColor',
  'fill',
  'stroke',
  'label',
  'size',
  'opacity',
  'shape',
  'strokeWidth',
  'fillOpacity',
  'strokeOpacity',
  'rotate',
  'padding',
  'minimumSize',
  'zIndex',
  'lineCap',
  'lineJoin',
  'cornerRadius',
  'align',
  'lineHeight',
  'maxTextWidth',
  'scale',
  'margin',
  'dashed',
  'dotted',
  'dashPattern',
  'dashOffset',
  'font',
  'boundary',
  'shadow',
  'blendMode',
  'fillRule',
  'pull',
  'ribbon.width',
  'ribbon.endWidth',
  'geometry.width',
  'geometry.endWidth',
]);

/** 判断通道名是否为 Plot 内置保留通道（内置通道已自行完成单次行级诊断上报，解析层不重复上报） */
export const isBuiltinChannelName = (channel: string): boolean => BUILTIN_CHANNEL_NAMES.has(channel);

/** 解析通道 registry 时可传入的自定义 definition 与文本选项 */
type ChannelRegistryOptions = {
  /** 加入当前注册表的自定义通道定义 */
  custom?: ReadonlyArray<AnyChannelDefinition>;
  /** 按 mark id 注入内置标签通道的运行时回调 */
  resolveLabel?: BuiltinTextChannelOptions['resolveLabel'];
};

const createBuiltinChannels = (options: BuiltinTextChannelOptions = {}): ReadonlyArray<AnyChannelDefinition> => [
  ...Object.values(createBuiltinPaintChannels()),
  ...Object.values(createBuiltinTextChannels(options)),
  intervalPullChannel,
  ...NODE_CHANNELS,
  ...PATH_CHANNELS,
  ...SCOPE_CHANNELS,
  ...LABEL_CHANNELS,
];

/** 包含 definition 顺序视图的只读通道 registry */
export type ChannelRegistry = ReadonlyMap<string, AnyChannelDefinition> & {
  /** 当前注册表持有的完整通道定义列表 */
  readonly definitions: ReadonlyArray<AnyChannelDefinition>;
};

/** 合并内置与自定义通道定义为注册表；名称索引保留首个同名内置定义，自定义重名或与内置冲突时抛出错误 */
export const resolveChannelRegistry = (options: ChannelRegistryOptions = {}): ChannelRegistry => {
  const registry = new Map<string, AnyChannelDefinition>();
  const definitions: Array<AnyChannelDefinition> = [];

  const addDefinition = (def: AnyChannelDefinition): void => {
    definitions.push(def);
    if (!registry.has(def.channel)) registry.set(def.channel, def);
  };

  for (const def of createBuiltinChannels({ resolveLabel: options.resolveLabel })) {
    addDefinition(def);
  }

  for (const def of options.custom ?? []) {
    if (BUILTIN_CHANNEL_NAMES.has(def.channel)) {
      throw new RetikzPlotError(`plot: custom channel "${def.channel}" collides with a built-in channel name`);
    }

    if (definitions.some(registered => registered.channel === def.channel)) {
      throw new RetikzPlotError(`plot: duplicate custom channel registration: "${def.channel}"`);
    }

    addDefinition(def);
  }

  const readonlyRegistry: ReadonlyMap<string, AnyChannelDefinition> = registry;
  Object.defineProperty(readonlyRegistry, 'definitions', { value: definitions, enumerable: false });

  return readonlyRegistry as ChannelRegistry;
};
