import { describe, expect, it } from 'vitest';

import manifest from '../package.json';
import * as linkReactExports from '../src';

describe('@retikz/link-react 封装外壳', () => {
  it('声明 Link 适配器版本元数据', () => {
    expect(manifest.name).toBe('@retikz/link-react');
    expect(manifest.version).toBe('0.1.0-alpha.1');
    expect(manifest.retikz).toEqual({
      domain: 'diagram',
      releaseGroup: 'link',
      layer: 'adapter',
      publishable: true,
    });
  });

  it('从公共根导出统一错误契约', () => {
    expect(linkReactExports.RetikzLinkReactError).toBeDefined();
    expect(linkReactExports.RetikzLinkReactErrorCode.FlowChildInvalid).toBe('LINK_REACT_FLOW_CHILD_INVALID');
    expect(linkReactExports.RetikzLinkReactErrorCode.FlowHostPropsInvalid).toBe('LINK_REACT_FLOW_HOST_PROPS_INVALID');
  });

  it('仅从显式对称子路径发布 Flow 编写', () => {
    expect(manifest.exports).toHaveProperty('./flow');
    expect(manifest.publishConfig.exports).toHaveProperty('./flow');
  });
});
