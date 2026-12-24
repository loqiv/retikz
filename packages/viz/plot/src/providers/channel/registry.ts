import type { AnyChannelDefinition, AnyCoordinateDefinition } from '../../contract';
import { RetikzPlotError } from '../../error';
import { LABEL_CHANNELS, PAINT_CHANNELS, POINT_CHANNELS, RIBBON_CHANNELS, STYLE_CHANNELS } from './features';

/** 内置视觉通道全量定义列表（名称全局 1:1 唯一） */
export const BUILTIN_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  ...PAINT_CHANNELS,
  ...STYLE_CHANNELS,
  ...POINT_CHANNELS,
  ...LABEL_CHANNELS,
  ...RIBBON_CHANNELS,
];

/** 保留的内置通道名集合（含位置角色与内置文本字段名），扩展通道名不得与之冲突 */
const BUILTIN_CHANNEL_NAMES: ReadonlySet<string> = new Set<string>([
  ...BUILTIN_CHANNELS.map(definition => definition.channel),
  'x',
  'y',
  'z',
  'text',
  'label',
]);

/** 判断通道名是否为 Plot 内置保留通道（内置通道已自行完成单次行级诊断上报，解析层不重复上报） */
export const isBuiltinChannelName = (channel: string): boolean => BUILTIN_CHANNEL_NAMES.has(channel);

/** 解析通道 registry 时可传入的自定义 definition 与坐标系注册表 */
type ChannelRegistryOptions = {
  /** 加入当前注册表的自定义通道定义 */
  custom?: ReadonlyArray<AnyChannelDefinition>;
  /** 当前有效的坐标系注册表；各坐标系声明的伴生扩展通道会一并注册并绑定所属坐标系 */
  coordinates?: ReadonlyMap<string, AnyCoordinateDefinition>;
};

/** 严格 1:1 的只读视觉通道注册表（附带坐标系伴生通道归属与单元投影通道索引） */
export type ChannelRegistry = ReadonlyMap<string, AnyChannelDefinition> & {
  /** 坐标系伴生扩展通道名到所属坐标系 `type` 的映射，用于非所属坐标系下 fail-loud */
  readonly coordinateOwners: ReadonlyMap<string, string>;
  /** 坐标系声明的单元投影通道名集合，用于在不支持单元投影的图元上 fail-loud */
  readonly cellProjectionChannels: ReadonlySet<string>;
};

/** 合并内置、坐标系伴生与自定义视觉通道定义为 1:1 注册表；重名或与内置冲突时抛出错误 */
export const resolveChannelRegistry = (options: ChannelRegistryOptions = {}): ChannelRegistry => {
  const registry = new Map<string, AnyChannelDefinition>();
  const coordinateOwners = new Map<string, string>();
  const cellProjectionChannels = new Set<string>();

  for (const def of BUILTIN_CHANNELS) {
    registry.set(def.channel, def);
  }

  const registerExtension = (def: AnyChannelDefinition, ownerCoordinateType?: string): void => {
    if (BUILTIN_CHANNEL_NAMES.has(def.channel)) {
      throw new RetikzPlotError(`plot: custom channel "${def.channel}" collides with a built-in channel name`);
    }

    if (registry.has(def.channel)) {
      throw new RetikzPlotError(`plot: duplicate custom channel registration: "${def.channel}"`);
    }

    if (
      def.deliver !== undefined &&
      def.deliver.node === undefined &&
      def.deliver.path === undefined &&
      def.deliver.nodeLabel === undefined &&
      def.deliver.pathLabel === undefined
    ) {
      throw new RetikzPlotError(
        `plot: custom channel "${def.channel}" declared an empty deliver object; omit deliver for semantic channels or specify at least one host writer`,
      );
    }

    if (ownerCoordinateType !== undefined) coordinateOwners.set(def.channel, ownerCoordinateType);
    registry.set(def.channel, def);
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
  Object.defineProperty(readonlyRegistry, 'coordinateOwners', { value: coordinateOwners, enumerable: false });
  Object.defineProperty(readonlyRegistry, 'cellProjectionChannels', {
    value: cellProjectionChannels,
    enumerable: false,
  });

  return readonlyRegistry as ChannelRegistry;
};
