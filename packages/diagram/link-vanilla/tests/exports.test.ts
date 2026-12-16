import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as linkVanillaExports from '../src';

describe('@retikz/link-vanilla 封装外壳', () => {
  it('声明 Link 适配器版本元数据', () => {
    expect(manifest.name).toBe('@retikz/link-vanilla');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'link',
      layer: 'adapter',
      publishable: true,
    });
  });

  it('公共根保留为空', () => {
    expect(Object.keys(linkVanillaExports)).toEqual([]);
  });

  it('仅从显式对称子路径发布 Flow 编写', () => {
    expect(manifest.exports).toHaveProperty('./flow');
    expect(manifest.publishConfig.exports).toHaveProperty('./flow');
  });
});
