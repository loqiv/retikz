import type { CanonicalTheme } from '@retikz/core';

import type { IRLinkDefaults } from './schema';

/** 按 Core Theme 名称派生 Link 外框与标题区默认外观的主题定义 */
export type LinkThemeDefinition = Readonly<{
  /** 对应的 Core Theme 名称，在 Link 主题注册表中全局唯一 */
  name: string;
  /** 根据当前生效的完整 Core Theme 计算该主题的 Link 稀疏默认覆盖 */
  resolve: (theme: CanonicalTheme) => IRLinkDefaults;
}>;

/** 所有具体图类型共享的 Link 运行时扩展配置 */
export type LinkDefinitionOptions = Readonly<{
  /**
   * 按名称与 Core Theme 关联的 Link 主题定义；使用命名主题时需提供对应定义
   * @default []
   */
  linkThemeDefinitions?: ReadonlyArray<LinkThemeDefinition>;
}>;
