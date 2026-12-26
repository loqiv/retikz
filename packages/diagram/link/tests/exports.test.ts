import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as linkExports from '../src';
import * as linkCommon from '../src/_link';
import * as flowExports from '../src/flow';

describe('@retikz/link 封装外壳', () => {
  it('声明 Link 发布元数据', () => {
    expect(manifest.name).toBe('@retikz/link');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'link',
      layer: 'tier2',
      publishable: true,
    });
  });

  it('在公共根导出 Link 稳定命名空间、类型枚举与错误契约，并隐藏内部 Foundation 契约', () => {
    expect({ ...linkExports }).toEqual({
      LINK_NAMESPACE: 'link',
      LinkType: {
        Flow: 'flow',
      },
      RetikzLinkError: expect.any(Function),
      RetikzLinkErrorCode: expect.any(Object),
    });
  });

  it('仅从显式对称子路径发布 Flow', () => {
    expect(manifest.exports).toHaveProperty('./flow');
    expect(flowExports).toEqual(
      expect.objectContaining({
        FlowDiagramSchema: expect.any(Object),
        FlowNodeSchema: expect.any(Object),
        FlowEdgeSchema: expect.any(Object),
        FlowLayoutSchema: expect.any(Object),
        FlowDiagramArtifactSchema: expect.any(Object),
        flowDiagramDefinition: expect.any(Object),
        FlowLayoutAlignment: { Start: 'start', Center: 'center', End: 'end' },
        flowDiagramProviderKey: expect.any(Object),
        createFlowDiagramProviderContribution: expect.any(Function),
        defineFlowLayout: expect.any(Function),
        defineFlowTheme: expect.any(Function),
      }),
    );
    expect(flowExports).not.toHaveProperty('FLOW_TYPE');
    expect(flowExports).not.toHaveProperty('LINK_NAMESPACE');
    expect(flowExports).not.toHaveProperty('FlowType');
    expect(flowExports).not.toHaveProperty('createLayoutFlowDiagram');
    expect(flowExports).not.toHaveProperty('resolveFlowDiagram');
  });

  it('收集内部 _link 所属模块中共享的 Link 功能', () => {
    expect(linkCommon).toEqual(
      expect.objectContaining({
        LINK_NAMESPACE: 'link',
        LinkFrameSchema: expect.any(Object),
        LinkPresentationSchema: expect.any(Object),
        LinkDefaultsSchema: expect.any(Object),
        lowerLinkFoundation: expect.any(Function),
        resolveLinkFoundation: expect.any(Function),
      }),
    );
  });
});
