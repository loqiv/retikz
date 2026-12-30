import type { AnyChannelDefinition } from '../../contract';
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

/** 合并内置与自定义视觉通道定义为 1:1 只读注册表；重名或与内置保留名冲突时抛出错误 */
export const resolveChannelRegistry = (
  custom?: ReadonlyArray<AnyChannelDefinition>,
): ReadonlyMap<string, AnyChannelDefinition> => {
  const registry = new Map<string, AnyChannelDefinition>(BUILTIN_CHANNELS.map(def => [def.channel, def]));

  for (const def of custom ?? []) {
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

    registry.set(def.channel, def);
  }

  return registry;
};
