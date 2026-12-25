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
        branchDiagramProviderKey: expect.any(Object),
        createBranchDiagramProviderContribution: expect.any(Function),
        defineBranchLayout: expect.any(Function),
        lanesBranchLayoutDefinition: expect.any(Object),
      }),
    );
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
