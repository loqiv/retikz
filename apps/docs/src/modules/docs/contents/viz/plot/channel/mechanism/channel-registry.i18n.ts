import type { Lang } from '@/i18n';

/** 通道与图元下沉两张注册表的双语文案 */
export const channelRegistryI18n: Record<
  Lang,
  {
    channelRegistry: string;
    lowerRegistry: string;
    sizeLegend: string;
    opacityLegend: string;
    pointBuiltin: string;
    customLower: string;
    pathBuiltin: string;
    pointLower: string;
    pathLower: string;
    evaluateFlow: string;
  }
> = {
  zh: {
    channelRegistry: '纯通道注册表（1:1 唯一键）',
    lowerRegistry: 'MarkLower 注册表（内置与外部一等公民）',
    sizeLegend: '大小图例：legendForm = size',
    opacityLegend: '透明度图例：legendForm = ramp',
    pointBuiltin: 'point / interval（内置）',
    customLower: '自定义 patch / replace',
    pathBuiltin: 'path / link（内置）',
    pointLower: '节点类下沉：写入节点与标签属性',
    pathLower: '路径类下沉：写入路径与标签属性',
    evaluateFlow: 'evaluate',
  },
  en: {
    channelRegistry: 'Pure channel registry (1:1 unique key)',
    lowerRegistry: 'MarkLower registry (built-in & custom)',
    sizeLegend: 'Size legend: legendForm = size',
    opacityLegend: 'Opacity legend: legendForm = ramp',
    pointBuiltin: 'point / interval (built-in)',
    customLower: 'Custom patch / replace',
    pathBuiltin: 'path / link (built-in)',
    pointLower: 'Node lowering: node & label properties',
    pathLower: 'Path lowering: path & label properties',
    evaluateFlow: 'evaluate',
  },
};
