import { STANDARD_NAMESPACE } from '@retikz/standard';
import { createRibbon, ribbonProvider, StandardRibbonType } from '@retikz/standard/ribbon';
import type { InputRibbonConfig } from '@retikz/standard/ribbon';
import { embed } from '@retikz/vanilla';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';

const STANDARD_RIBBON_EMBED_KIND = `${STANDARD_NAMESPACE}.${StandardRibbonType.Ribbon}`;

/** 沿局部坐标关键点绘制单条流带，沿用 Standard 的宽度、断面和标签配置 */
export type RibbonOptions = InputRibbonConfig;

/** 在场景归一化时构造流带复合图元，并为当前场景提供流带定义 */
export const ribbonInputEmbedAdapter: InputEmbedAdapter<RibbonOptions> = {
  kind: STANDARD_RIBBON_EMBED_KIND,
  lower: props => ({
    node: createRibbon(props),
    providerDependencies: { roots: [ribbonProvider.key], providers: [ribbonProvider] },
  }),
};

/**
 * 创建可嵌入 Vanilla 场景的流带
 * @param options 流带的关键点、宽度、起止断面、标签和外观配置
 * @returns 可直接作为场景子项的嵌入对象，指定 `id` 时与流带共享该标识
 */
export const ribbon = (options: RibbonOptions): InputEmbed<RibbonOptions> =>
  embed({
    adapter: ribbonInputEmbedAdapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
