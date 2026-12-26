import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as laneExports from '../src';
import * as laneCommon from '../src/_lane';
import * as branchExports from '../src/branch';

describe('@retikz/lane 封装外壳', () => {
  it('声明 Lane 发布元数据', () => {
    expect(manifest.name).toBe('@retikz/lane');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'lane',
      layer: 'tier2',
      publishable: true,
    });
  });

  it('在公共根导出 Lane 稳定命名空间、类型枚举与错误契约，并隐藏内部 Foundation 契约', () => {
    expect({ ...laneExports }).toEqual({
      LANE_NAMESPACE: 'lane',
      LaneType: {
        Branch: 'branch',
      },
      RetikzLaneError: expect.any(Function),
      RetikzLaneErrorCode: expect.any(Object),
    });
  });

  it('仅从显式对称子路径发布 Branch', () => {
    expect(manifest.exports).toHaveProperty('./branch');
    expect(branchExports).toEqual(
      expect.objectContaining({
        BranchDiagramSchema: expect.any(Object),
        BranchDiagramArtifactSchema: expect.any(Object),
        BUILTIN_BRANCH_LAYOUT_DEFINITIONS: expect.any(Array),
        branchDiagramProviderKey: expect.any(Object),
        buildBranchLayoutCatalog: expect.any(Function),
        createBranchDiagramProviderContribution: expect.any(Function),
        defineBranchLayout: expect.any(Function),
        lanesBranchLayoutDefinition: expect.any(Object),
      }),
    );
  });

  it('buildBranchLayoutCatalog 输出可序列化的内置与自定义布局目录并校验冲突与未注册默认', () => {
    expect(branchExports.buildBranchLayoutCatalog()).toEqual([
      {
        name: branchExports.lanesBranchLayoutDefinition.name,
        description: branchExports.lanesBranchLayoutDefinition.description,
        isDefault: true,
      },
    ]);

    const custom = branchExports.defineBranchLayout({
      ...branchExports.lanesBranchLayoutDefinition,
      name: 'compact-lanes',
      description: 'Compact lane arrangement.',
    });
    expect(
      branchExports.buildBranchLayoutCatalog({
        branchLayouts: [custom],
        defaultBranchLayout: 'compact-lanes',
      }),
    ).toEqual([
      {
        name: branchExports.lanesBranchLayoutDefinition.name,
        description: branchExports.lanesBranchLayoutDefinition.description,
        isDefault: false,
      },
      {
        name: 'compact-lanes',
        description: 'Compact lane arrangement.',
        isDefault: true,
      },
    ]);

    expect(() => branchExports.buildBranchLayoutCatalog({ defaultBranchLayout: 'missing' })).toThrowError(
      expect.objectContaining({ code: laneExports.RetikzLaneErrorCode.ProviderDefinitionNotRegistered }),
    );
    expect(() =>
      branchExports.buildBranchLayoutCatalog({
        branchLayouts: [custom, { ...custom }],
      }),
    ).toThrowError(expect.objectContaining({ code: laneExports.RetikzLaneErrorCode.ProviderDefinitionDuplicate }));
  });

  it('收集内部 _lane 所属模块中共享的 Lane 功能', () => {
    expect(laneCommon).toEqual(
      expect.objectContaining({
        LANE_NAMESPACE: 'lane',
        LaneFrameSchema: expect.any(Object),
        LanePresentationSchema: expect.any(Object),
        LaneDefaultsSchema: expect.any(Object),
        lowerLaneFoundation: expect.any(Function),
        resolveLaneFoundation: expect.any(Function),
      }),
    );
  });
});
