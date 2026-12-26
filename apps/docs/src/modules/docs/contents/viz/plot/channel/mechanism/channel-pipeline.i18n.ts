import type { Lang } from '@/i18n';

/** 源码导览的双语标签 */
export const channelPipelineI18n: Record<Lang, Array<Array<string>>> = {
  zh: [
    ['注册定义', 'resolveChannelRegistry'],
    ['解析图元通道', 'resolveMarkChannelResolution'],
    ['逐行取值', 'entry.evaluate(row)'],
    ['写入节点', 'lowerCompiledPointMark → deliver'],
    ['收集映射描述', 'collectChannelDescriptors'],
    ['编译与下沉图例', 'compileLegends → emitCompiledLegendScope'],
  ],
  en: [
    ['Register definitions', 'resolveChannelRegistry'],
    ['Resolve mark channels', 'resolveMarkChannelResolution'],
    ['Read each row', 'entry.evaluate(row)'],
    ['Write node properties', 'lowerCompiledPointMark → deliver'],
    ['Collect descriptors', 'collectChannelDescriptors'],
    ['Compile & emit legends', 'compileLegends → emitCompiledLegendScope'],
  ],
};
