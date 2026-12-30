import type { Lang } from '@/i18n';

export const layoutRootScopeI18n = {
  zh: {
    implicit: 'theme.defaults：全局默认',
    explicit: 'Scope.defaults：局部覆写',
    inherited: 'A：继承蓝色',
    overridden: 'B：显式橙色',
    result: '相同的子图，相同的继承结果',
  },
  en: {
    implicit: 'theme.defaults: global defaults',
    explicit: 'Scope.defaults: local override',
    inherited: 'A: inherited blue',
    overridden: 'B: explicit orange',
    result: 'Same children, same inherited styles',
  },
} satisfies Record<Lang, Record<string, string>>;
