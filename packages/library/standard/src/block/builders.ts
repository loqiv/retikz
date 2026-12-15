import { StandardType } from '../_shared';
import type {
  BlockFieldOptions,
  BlockHeaderOptions,
  BlockOptions,
  BlockPart,
  BlockRegionOptions,
  BlockSectionOptions,
  BlockTextOptions,
} from './schema';

/**
 * 基于统一的节点构造函数生成全套 Block 语义构建器，包含 8 个基础结构部件与 6 个带默认标题的预设分区
 * @template TChild 各容器槽位接受的子节点类型
 * @template TResult 底层构建函数返回的目标节点类型
 * @param build 将带 `type` 标识的 `BlockPart` 转换为目标结果的统一构造函数
 * @returns 包含基础 Block 部件构建器与常用预设分区构建器的映射对象
 */
export const createBlockBuilders = <TChild, TResult>(build: (part: BlockPart<TChild>) => TResult) => {
  const section = (options: BlockSectionOptions<TChild> = {}) => build({ ...options, type: StandardType.BlockSection });
  const preset =
    (title: string, defaults?: Pick<BlockSectionOptions<never>, 'fieldDirection'>) =>
    (options: BlockSectionOptions<TChild> = {}) =>
      section({ ...defaults, ...options, title: options.title ?? title });

  return {
    block: (options: BlockOptions<TChild> = {}) => build({ ...options, type: StandardType.Block }),
    blockHeader: (options: BlockHeaderOptions<TChild> = {}) => build({ ...options, type: StandardType.BlockHeader }),
    blockContent: (options: BlockRegionOptions<TChild> = {}) => build({ ...options, type: StandardType.BlockContent }),
    blockFooter: (options: BlockRegionOptions<TChild> = {}) => build({ ...options, type: StandardType.BlockFooter }),
    blockSection: section,
    blockField: (options: BlockFieldOptions) => build({ ...options, type: StandardType.BlockField }),
    blockTitle: (options: BlockTextOptions) => build({ ...options, type: StandardType.BlockTitle }),
    blockDescription: (options: BlockTextOptions) => build({ ...options, type: StandardType.BlockDescription }),
    blockInputSection: preset('Input'),
    blockOutputSection: preset('Output'),
    blockLogicSection: preset('Logic'),
    blockConstructorSection: preset('Constructor', { fieldDirection: 'column' }),
    blockMethodSection: preset('Method', { fieldDirection: 'column' }),
    blockPropertySection: preset('Property'),
  };
};
