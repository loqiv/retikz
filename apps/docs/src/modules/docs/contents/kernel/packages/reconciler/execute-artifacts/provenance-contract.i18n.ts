import type { FunctionBodyItem } from '@retikz/standard/block';

import type { Lang } from '@/i18n';

/** 产物快照与来源拓扑契约 Block 图的多语言文本 */
export const provenanceContractI18n: Record<
  Lang,
  {
    snapDesc: string;
    trackerDesc: string;
    topoDesc: string;
    topoBody: ReadonlyArray<FunctionBodyItem<never>>;
  }
> = {
  zh: {
    snapDesc: '整图收尾交付的冻结快照',
    trackerDesc: '单次编译内记录声明与图元的映射',
    topoDesc: '按提交基线/版本绑定图元跨版本身份',
    topoBody: [
      { label: 'semanticOwner', value: '将候选路径模板中的 null 段替换为当前提交标记' },
      { label: 'identity', value: '追加 emission / role / ordinal 产出 SceneBinding' },
    ],
  },
  en: {
    snapDesc: 'Frozen snapshot emitted by scene finalization',
    trackerDesc: 'Maps declarations to emitted primitives per compile',
    topoDesc: 'Binds revision-agnostic occurrences to a commit tag',
    topoBody: [
      { label: 'semanticOwner', value: 'Replaces null candidate segments with the commit tag' },
      { label: 'identity', value: 'Appends emission / role / ordinal to form SceneBinding' },
    ],
  },
};
