import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as laneReactExports from '../src';

describe('@retikz/lane-react 封装外壳', () => {
  it('声明 Lane 适配器版本元数据', () => {
    expect(manifest.name).toBe('@retikz/lane-react');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'lane',
      layer: 'adapter',
      publishable: true,
    });
  });

  it('从公共根导出统一错误契约', () => {
    expect(laneReactExports.RetikzLaneReactError).toBeDefined();
    expect(laneReactExports.RetikzLaneReactErrorCode.BranchChildInvalid).toBe('LANE_REACT_BRANCH_CHILD_INVALID');
    expect(laneReactExports.RetikzLaneReactErrorCode.BranchHostPropsInvalid).toBe(
      'LANE_REACT_BRANCH_HOST_PROPS_INVALID',
    );
  });

  it('仅从显式对称子路径发布 Branch 编写', () => {
    expect(manifest.exports).toHaveProperty('./branch');
    expect(manifest.publishConfig.exports).toHaveProperty('./branch');
  });
});
