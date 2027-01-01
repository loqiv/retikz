import type { FunctionBodyItem } from '@retikz/standard/block';

import type { Lang } from '@/i18n';

/** Path 声明解析 Block 流程图的多语言文本 */
export const pathResolveI18n: Record<
  Lang,
  {
    irDesc: string;
    ctxDesc: string;
    rpDesc: string;
    rpBody: ReadonlyArray<FunctionBodyItem<never>>;
    defDesc: string;
    defBody: ReadonlyArray<string>;
    outDesc: string;
  }
> = {
  zh: {
    irDesc: '路径步骤、装饰与样式声明',
    ctxDesc: '作用域默认值与装饰/图案注册表',
    rpDesc: '策略校验、规范化与装饰定义绑定',
    rpBody: [
      { label: 'mergePathStyle / resolveColors', value: '合并默认并解析主体、箭头与标签颜色' },
      { label: 'assertPathLabelInterruptionPolicy', value: '校验填充路径的标签断线护栏' },
      { label: 'canonicalizePath / resolvePaint', value: '规范步骤数组并解析 fill / stroke 资源' },
      { id: 'rp-def', label: 'resolvePathDecorations', value: '绑定端点箭头与沿线标记定义' },
    ],
    defDesc: '查 arrowRegistry / markRegistry 并校验参数',
    defBody: [
      '解析端点 arrow 形状定义与接触几何',
      '解析沿线 marks 定义并校验 paramsSchema',
      '产出 arrowMap 与 markMap 查找表',
    ],
    outDesc: '待目标绑定的路径解析结果',
  },
  en: {
    irDesc: 'Steps, decorations & style input',
    ctxDesc: 'Scope defaults & decor/pattern registries',
    rpDesc: 'Policy checks, canonicalization & decor binding',
    rpBody: [
      { label: 'mergePathStyle / resolveColors', value: 'Merge defaults; resolve body, arrow & label colors' },
      { label: 'assertPathLabelInterruptionPolicy', value: 'Check filled-path label interruption policy' },
      { label: 'canonicalizePath / resolvePaint', value: 'Normalize steps & resolve fill / stroke paints' },
      { id: 'rp-def', label: 'resolvePathDecorations', value: 'Bind endpoint arrows & along-path marks' },
    ],
    defDesc: 'Lookup arrow / mark registries & validate params',
    defBody: [
      'Resolve endpoint arrow definitions & contact geometry',
      'Resolve mark definitions & validate paramsSchema',
      'Produce arrowMap and markMap lookup tables',
    ],
    outDesc: 'Resolved path ready for target binding',
  },
};
