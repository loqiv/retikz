import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as laneVanillaExports from '../src';

describe('@retikz/lane-vanilla 封装外壳', () => {
  it('声明 Lane 适配器版本元数据', () => {
    expect(manifest.name).toBe('@retikz/lane-vanilla');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'lane',
      layer: 'adapter',
      publishable: true,
    });
  });

  it('公共根保留为空', () => {
    expect(Object.keys(laneVanillaExports)).toEqual([]);
  });

  it('仅从显式对称子路径发布 Branch 编写', () => {
    expect(manifest.exports).toHaveProperty('./branch');
    expect(manifest.publishConfig.exports).toHaveProperty('./branch');
  });
});
