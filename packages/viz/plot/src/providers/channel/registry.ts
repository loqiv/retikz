import type { AnyChannelDefinition, AnyCoordinateDefinition } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { BuiltinTextChannelOptions } from './features';
import {
  createBuiltinPaintChannels,
  createBuiltinTextChannels,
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
  'zIndex',
  'dashed',
  'dashPattern',
  'ribbon.width',
  'ribbon.endWidth',
]);

/** 判断通道名是否为 Plot 内置保留通道（内置通道已自行完成单次行级诊断上报，解析层不重复上报） */
export const isBuiltinChannelName = (channel: string): boolean => BUILTIN_CHANNEL_NAMES.has(channel);

/** 解析通道 registry 时可传入的自定义 definition、坐标系注册表与文本选项 */
type ChannelRegistryOptions = {
  /** 加入当前注册表的自定义通道定义 */
  custom?: ReadonlyArray<AnyChannelDefinition>;
  /** 当前有效的坐标系注册表；各坐标系声明的伴生扩展通道会一并注册并绑定所属坐标系 */
  coordinates?: ReadonlyMap<string, AnyCoordinateDefinition>;
  /** 按 mark id 注入内置标签通道的运行时回调 */
  resolveLabel?: BuiltinTextChannelOptions['resolveLabel'];
};

const createBuiltinChannels = (options: BuiltinTextChannelOptions = {}): ReadonlyArray<AnyChannelDefinition> => [
  ...Object.values(createBuiltinPaintChannels()),
  ...Object.values(createBuiltinTextChannels(options)),
  ...NODE_CHANNELS,
  ...PATH_CHANNELS,
  ...SCOPE_CHANNELS,
  ...LABEL_CHANNELS,
];

/** 包含 definition 顺序视图与坐标系通道归属索引的只读通道 registry */
export type ChannelRegistry = ReadonlyMap<string, AnyChannelDefinition> & {
  /** 当前注册表持有的完整通道定义列表 */
  readonly definitions: ReadonlyArray<AnyChannelDefinition>;
  /** 坐标系伴生扩展通道名到所属坐标系 `type` 的映射，用于非所属坐标系下 fail-loud */
  readonly coordinateOwners: ReadonlyMap<string, string>;
  /** 坐标系声明的单元投影通道名集合，用于在不支持单元投影的图元上 fail-loud */
  readonly cellProjectionChannels: ReadonlySet<string>;
};

/** 合并内置、坐标系伴生与自定义通道定义为注册表；名称索引保留首个同名内置定义，重名或与内置冲突时抛出错误 */
export const resolveChannelRegistry = (options: ChannelRegistryOptions = {}): ChannelRegistry => {
  const registry = new Map<string, AnyChannelDefinition>();
  const definitions: Array<AnyChannelDefinition> = [];
  const coordinateOwners = new Map<string, string>();
  const cellProjectionChannels = new Set<string>();

  const addDefinition = (def: AnyChannelDefinition): void => {
    definitions.push(def);
    if (!registry.has(def.channel)) registry.set(def.channel, def);
  };

  for (const def of createBuiltinChannels({ resolveLabel: options.resolveLabel })) {
    addDefinition(def);
  }

  const registeredExtensionNames = new Set<string>();
  const registerExtension = (def: AnyChannelDefinition, ownerCoordinateType?: string): void => {
    if (BUILTIN_CHANNEL_NAMES.has(def.channel)) {
      throw new RetikzPlotError(`plot: custom channel "${def.channel}" collides with a built-in channel name`);
    }

    if (registeredExtensionNames.has(def.channel)) {
      throw new RetikzPlotError(`plot: duplicate custom channel registration: "${def.channel}"`);
    }

    registeredExtensionNames.add(def.channel);
    if (ownerCoordinateType !== undefined) coordinateOwners.set(def.channel, ownerCoordinateType);
    addDefinition(def);
  };

  for (const coordinateDefinition of options.coordinates?.values() ?? []) {
    for (const def of coordinateDefinition.channels ?? []) {
      registerExtension(def, coordinateDefinition.type);
    }
    for (const channelName of Object.keys(coordinateDefinition.cellProjectionChannels ?? {})) {
      cellProjectionChannels.add(channelName);
    }
  }

  for (const def of options.custom ?? []) {
    registerExtension(def);
  }

  const readonlyRegistry: ReadonlyMap<string, AnyChannelDefinition> = registry;
  Object.defineProperty(readonlyRegistry, 'definitions', { value: definitions, enumerable: false });
  Object.defineProperty(readonlyRegistry, 'coordinateOwners', { value: coordinateOwners, enumerable: false });
  Object.defineProperty(readonlyRegistry, 'cellProjectionChannels', {
    value: cellProjectionChannels,
    enumerable: false,
  });

  return readonlyRegistry as ChannelRegistry;
};
