import { describe, expect, it } from 'vitest';

import { resolveDocNavigationContext } from '@/modules/docs/layout/resolve-doc-navigation-context';
import { resolveDocLocation } from '@/modules/docs/layout/useDocLocation';

describe('resolveDocLocation', () => {
  it('将 Link 两段路径归一化为有落地页的 section', () => {
    expect(
      resolveDocLocation({
        moduleId: 'diagram',
        firstSeg: 'link',
      }),
    ).toEqual({
      moduleId: 'diagram',
      sectionId: 'link',
      pageId: null,
    });
  });

  it('保留 Link 分组的 section + page + subPage 语义', () => {
    expect(
      resolveDocLocation({
        moduleId: 'diagram',
        sectionId: 'link',
        pageId: 'flow',
        subPageId: 'usage',
      }),
    ).toEqual({
      moduleId: 'diagram',
      sectionId: 'link',
      pageId: 'flow',
      subPageId: 'usage',
    });
  });

  it('保留有分组页面的 section + page 语义', () => {
    expect(
      resolveDocLocation({
        moduleId: 'kernel',
        sectionId: 'components',
        pageId: 'node',
      }),
    ).toEqual({
      moduleId: 'kernel',
      sectionId: 'components',
      pageId: 'node',
    });
  });

  it('将无分组页面保留为有内容的位置，而不是模块主页', () => {
    expect(
      resolveDocLocation({
        moduleId: 'viz',
        firstSeg: 'get-start',
      }),
    ).toEqual({
      moduleId: 'viz',
      sectionId: null,
      pageId: 'get-start',
    });
  });

  it('将 About 页面识别为特殊 navigation area', () => {
    expect(
      resolveDocLocation({
        moduleId: 'about',
        firstSeg: 'introduction',
      }),
    ).toEqual({
      moduleId: 'about',
      sectionId: null,
      pageId: 'introduction',
    });
  });
});

describe('resolveDocNavigationContext', () => {
  it('区分首页、模块主页、无分组页面和 About 页面上下文', () => {
    expect(resolveDocNavigationContext('/')).toEqual({
      areaId: null,
      moduleId: null,
      sectionId: null,
      location: null,
    });
    expect(resolveDocNavigationContext('/viz')).toEqual({
      areaId: 'viz',
      moduleId: 'viz',
      sectionId: null,
      location: null,
    });
    expect(resolveDocNavigationContext('/viz/chart')).toEqual({
      areaId: 'viz',
      moduleId: 'viz',
      sectionId: 'chart',
      location: {
        moduleId: 'viz',
        sectionId: 'chart',
        pageId: null,
      },
    });
    expect(resolveDocNavigationContext('/about/introduction')).toEqual({
      areaId: 'about',
      moduleId: null,
      sectionId: null,
      location: {
        moduleId: 'about',
        sectionId: null,
        pageId: 'introduction',
      },
    });
    expect(resolveDocNavigationContext('/viz/chart/points/scatter')).toEqual({
      areaId: 'viz',
      moduleId: 'viz',
      sectionId: 'chart',
      location: {
        moduleId: 'viz',
        sectionId: 'chart',
        pageId: 'points',
        subPageId: 'scatter',
      },
    });
  });
});
