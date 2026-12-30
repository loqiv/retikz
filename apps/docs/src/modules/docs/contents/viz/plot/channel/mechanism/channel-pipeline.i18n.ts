import type { Lang } from '@/i18n';

/** 源码导览的双语标签 */
export const channelPipelineI18n: Record<Lang, Array<Array<string>>> = {
  zh: [
    ['注册纯通道定义', 'resolveChannelRegistry'],
    ['解析图元通道', 'resolveMarkChannelResolution'],
    ['分发图元下沉', 'resolveMarkLowerRegistry → lowerCompiledMark'],
    ['按需读取并下沉', 'MarkLowerDefinition → readItemChannel / ctx.channel'],
    ['收集映射描述', 'collectChannelDescriptors'],
    ['编译与下沉图例', 'compileLegends → emitCompiledLegendScope'],
  ],
  en: [
    ['Register pure channels', 'resolveChannelRegistry'],
    ['Resolve mark channels', 'resolveMarkChannelResolution'],
    ['Dispatch mark lowerer', 'resolveMarkLowerRegistry → lowerCompiledMark'],
    ['Read channels & emit', 'MarkLowerDefinition → readItemChannel / ctx.channel'],
    ['Collect descriptors', 'collectChannelDescriptors'],
    ['Compile & emit legends', 'compileLegends → emitCompiledLegendScope'],
  ],
};
