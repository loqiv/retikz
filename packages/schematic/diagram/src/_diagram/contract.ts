import type { CanonicalTheme } from '@retikz/core';

import type { IRDiagramDefaults } from './schemas';

/** 按 Core Theme 名称派生 Diagram 外框与标题区默认外观的主题定义 */
export type DiagramThemeDefinition = Readonly<{
  /** 对应的 Core Theme 名称，在 Diagram 主题注册表中全局唯一 */
  name: string;
  /** 根据当前生效的完整 Core Theme 计算该主题的 Diagram 稀疏默认覆盖 */
  resolve: (theme: CanonicalTheme) => IRDiagramDefaults;
}>;

/** 所有具体图类型共享的 Diagram 运行时扩展配置 */
export type DiagramDefinitionOptions = Readonly<{
  /**
   * 按名称与 Core Theme 关联的 Diagram 主题定义；使用命名主题时需提供对应定义
   * @default []
   */
  diagramThemeDefinitions?: ReadonlyArray<DiagramThemeDefinition>;
}>;
