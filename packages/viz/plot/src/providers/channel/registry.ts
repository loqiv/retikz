import type { AnyChannelDefinition, AnyCoordinateDefinition } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { isBuiltinChannelName } from '../../schemas';
import { LABEL_CHANNELS } from './label';
import { PAINT_CHANNELS } from './paint';
import { POINT_CHANNELS } from './point';
import { RIBBON_CHANNELS } from './ribbon';
import { STYLE_CHANNELS } from './style';

/** 内置视觉通道全量定义列表（名称全局 1:1 唯一） */
export const BUILTIN_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  ...PAINT_CHANNELS,
  ...STYLE_CHANNELS,
  ...POINT_CHANNELS,
  ...LABEL_CHANNELS,
  ...RIBBON_CHANNELS,
];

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
    if (isBuiltinChannelName(def.channel)) {
      throw new RetikzPlotError(`plot: custom channel "${def.channel}" collides with a built-in channel name`, {
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: { providerKey: def.channel, channel: def.channel },
      });
    }

    if (registry.has(def.channel)) {
      throw new RetikzPlotError(`plot: duplicate custom channel registration: "${def.channel}"`, {
        code: RetikzPlotErrorCode.ProviderDuplicate,
        details: { providerKey: def.channel, channel: def.channel },
      });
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
        {
          code: RetikzPlotErrorCode.ChannelInvalid,
          details: { providerKey: def.channel, channel: def.channel },
        },
      );
    }

    if (ownerCoordinateType !== undefined) coordinateOwners.set(def.channel, ownerCoordinateType);
    registry.set(def.channel, def);
  };

  for (const coordinateDefinition of options.coordinates?.values() ?? []) {
    for (const def of Object.values(coordinateDefinition.projection?.cellChannels ?? {})) {
      registerExtension(def, coordinateDefinition.type);
      cellProjectionChannels.add(def.channel);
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
