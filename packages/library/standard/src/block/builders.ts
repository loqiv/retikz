import { StandardBlockType } from './constants';
import type {
  InputBlockFieldConfig,
  InputBlockHeaderConfig,
  InputBlockConfig,
  BlockPart,
  InputBlockRegionConfig,
  InputBlockSectionConfig,
  InputBlockTextConfig,
} from './schema';

/**
 * 基于统一的节点构造函数生成全套 Block 语义构建器，包含 8 个基础结构部件与 6 个带默认标题的预设分区
 * @template TChild 各容器槽位接受的子节点类型
 * @template TResult 底层构建函数返回的目标节点类型
 * @param build 将带 `type` 标识的 `BlockPart` 转换为目标结果的统一构造函数
 * @returns 包含基础 Block 部件构建器与常用预设分区构建器的映射对象
 */
export const createBlockBuilders = <TChild, TResult>(build: (part: BlockPart<TChild>) => TResult) => {
  const section = (options: InputBlockSectionConfig<TChild> = {}) =>
    build({ ...options, type: StandardBlockType.BlockSection });
  const preset =
    (title: string, defaults?: Pick<InputBlockSectionConfig<never>, 'fieldDirection'>) =>
    (options: InputBlockSectionConfig<TChild> = {}) =>
      section({ ...defaults, ...options, title: options.title ?? title });

  return {
    block: (options: InputBlockConfig<TChild> = {}) => build({ ...options, type: StandardBlockType.Block }),
    blockHeader: (options: InputBlockHeaderConfig<TChild> = {}) =>
      build({ ...options, type: StandardBlockType.BlockHeader }),
    blockContent: (options: InputBlockRegionConfig<TChild> = {}) =>
      build({ ...options, type: StandardBlockType.BlockContent }),
    blockFooter: (options: InputBlockRegionConfig<TChild> = {}) =>
      build({ ...options, type: StandardBlockType.BlockFooter }),
    blockSection: section,
    blockField: (options: InputBlockFieldConfig) => build({ ...options, type: StandardBlockType.BlockField }),
    blockTitle: (options: InputBlockTextConfig) => build({ ...options, type: StandardBlockType.BlockTitle }),
    blockDescription: (options: InputBlockTextConfig) =>
      build({ ...options, type: StandardBlockType.BlockDescription }),
    blockInputSection: preset('Input'),
    blockOutputSection: preset('Output'),
    blockLogicSection: preset('Logic'),
    blockConstructorSection: preset('Constructor', { fieldDirection: 'column' }),
    blockMethodSection: preset('Method', { fieldDirection: 'column' }),
    blockPropertySection: preset('Property'),
  };
};
