import type { PathDefinition } from '@retikz/core';
import { definePath } from '@retikz/core';

import { extensionRibbonCapDefinitions } from './cap';
import type { RibbonCapDefinition } from './cap-contract';
import { resolveRibbonCapRegistry } from './cap-registry';
import type { RibbonLayoutOutput } from './geometry';
import { layoutRibbonPath } from './geometry';
import { styledPrimitiveFromOutline } from './geometry/outline';
import { RibbonPathSchema } from './path-schema';
import type { RibbonWidthProfileDefinition } from './profile-contract';
import { BUILTIN_RIBBON_WIDTH_PROFILES, resolveRibbonWidthProfileRegistry } from './profile-registry';
import type { CanonicalRibbonPath } from './resolve';

/** 合并内置与自定义宽度函数、端帽注册表并构建 `ribbon` 路径定义 */
const buildRibbonPathDefinition = (
  profiles: ReadonlyArray<RibbonWidthProfileDefinition>,
  caps: ReadonlyArray<RibbonCapDefinition>,
): PathDefinition<CanonicalRibbonPath, RibbonLayoutOutput> => {
  const capRegistry = resolveRibbonCapRegistry(extensionRibbonCapDefinitions, caps);
  const profileRegistry = resolveRibbonWidthProfileRegistry(BUILTIN_RIBBON_WIDTH_PROFILES, profiles);

  return definePath<CanonicalRibbonPath, RibbonLayoutOutput>({
    name: 'ribbon',
    schema: RibbonPathSchema,
    layout: context => layoutRibbonPath(context.path, context, profileRegistry, capRegistry),
    emit: (context, { outline, labels }) => [
      styledPrimitiveFromOutline(outline.commands, context.appearance),
      ...labels.flatMap(part => context.emitPart(part)),
    ],
  });
};

/** 创建流带路径定义或依赖提供者贡献项时的扩展注册选项 */
export type RibbonExtensionOptions = Readonly<{
  /**
   * 追加的自定义宽度函数定义列表，不得以不同定义覆盖内置或已注册的同名函数
   * @default []
   */
  profiles?: ReadonlyArray<RibbonWidthProfileDefinition>;
  /**
   * 追加的自定义端帽定义列表，名称不得与内置端帽或其他自定义端帽重复
   * @default []
   */
  caps?: ReadonlyArray<RibbonCapDefinition>;
}>;

/**
 * 预装配内置能力的流带（`ribbon`）路径定义
 * @description 内置 `bulge` 宽度函数以及 `butt`、`square`、`round`、`arc` 四种端帽，可在图的 `paths` 配置中直接装配使用
 */
export const ribbonPathDefinition = buildRibbonPathDefinition([], []);

/**
 * 创建流带（`ribbon`）路径定义，在保留全部内置宽度函数与端帽的基础上追加自定义扩展
 * @param options 扩展注册配置，默认为空对象；其中 `profiles` 与 `caps` 均默认为空数组，调用后始终保留全部内置定义
 * @returns 名称为 `'ribbon'` 的路径定义对象，供图在 `paths` 中装配使用
 * @throws 当不同宽度函数定义使用相同名称或端帽名称重复时抛出 `RetikzExtensionError`（错误码 `RegistryConflict`）
 */
export const createRibbonPathDefinition = (
  options: RibbonExtensionOptions = {},
): PathDefinition<CanonicalRibbonPath, RibbonLayoutOutput> =>
  buildRibbonPathDefinition(options.profiles ?? [], options.caps ?? []);
