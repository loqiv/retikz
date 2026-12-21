import type { IRScene } from '@retikz/core';
import { CURRENT_IR_VERSION, resolveCoreProviderDependencies } from '@retikz/core';
import type { RibbonCapDefinition, RibbonWidthProfileDefinition } from '@retikz/extension';
import {
  createRibbonProviderContribution,
  defineRibbonCap,
  defineRibbonWidthProfile,
  bulgeRibbonWidthProfileDefinition,
  extensionRibbonCapDefinitions,
} from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { compileTestResult } from '../helpers/compilation';

const profile = (name: string, width: number): RibbonWidthProfileDefinition =>
  defineRibbonWidthProfile({ name, widthAt: () => width });

const profileScene = (name: string): IRScene => ({
  version: CURRENT_IR_VERSION,
  type: 'scene',
  children: [
    {
      type: 'path',
      kind: 'ribbon',
      kindOptions: { width: { kind: 'profile', name }, sampling: { kind: 'fixed', samples: 3 } },
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [40, 0] },
      ],
    },
  ],
});

describe('Ribbon 提供者装配', () => {
  it('复用定义工厂并默认提供内置 bulge 轮廓', () => {
    const first = createRibbonProviderContribution();
    const second = createRibbonProviderContribution();
    const firstProvider = first.providers[0];
    const secondProvider = second.providers[0];

    expect(firstProvider.makeDefinition).toBe(secondProvider.makeDefinition);
    expect(firstProvider.params).toMatchObject({ profiles: [bulgeRibbonWidthProfileDefinition] });

    const definitions = resolveCoreProviderDependencies({ contributions: [first] });

    expect(definitions.paths).toHaveLength(1);
    expect(definitions.paths).toMatchObject([{ name: 'ribbon' }]);
  });

  it('将多个贡献的重复配置引用合并到一个 Ribbon 定义中', () => {
    const custom = profile('custom', 8);
    const first = createRibbonProviderContribution({ profiles: [custom] });
    const second = createRibbonProviderContribution({ profiles: [custom] });
    const definitions = resolveCoreProviderDependencies({ contributions: [first, second] });

    expect(definitions.paths).toHaveLength(1);
    const { scene } = compileTestResult(profileScene('custom'), { paths: definitions.paths, padding: 0 });
    expect(scene.primitives[0]).toMatchObject({
      type: 'path',
      commands: expect.arrayContaining([
        { kind: 'move', to: [0, 4] },
        { kind: 'line', to: [40, -4] },
      ]),
    });
  });

  it('当贡献使用不同的对象定义相同的配置名称时，会明确报错', () => {
    const first = createRibbonProviderContribution({ profiles: [profile('custom', 8)] });
    const second = createRibbonProviderContribution({ profiles: [profile('custom', 12)] });

    expect(() => resolveCoreProviderDependencies({ contributions: [first, second] })).toThrow(
      expect.objectContaining({
        message: expect.stringContaining('provider path:ribbon failed to create its definition'),
        cause: expect.objectContaining({ message: expect.stringMatching(/profile 'custom'.*more than once/i) }),
      }),
    );
  });

  it('支持 __proto__ 作为配置名称，并通过提供者参数进行编译', () => {
    const custom = profile('__proto__', 8);
    const contribution = createRibbonProviderContribution({ profiles: [custom] });
    const provider = contribution.providers[0];

    expect(provider.params).toMatchObject({ profiles: expect.arrayContaining([custom]) });

    const definitions = resolveCoreProviderDependencies({ contributions: [contribution] });

    expect(() =>
      compileTestResult(profileScene('__proto__'), {
        paths: definitions.paths,
        padding: 0,
      }),
    ).not.toThrow();
  });

  it('当不同的贡献用不同的对象定义 __proto__ 时，会明确报错', () => {
    const first = createRibbonProviderContribution({ profiles: [profile('__proto__', 8)] });
    const second = createRibbonProviderContribution({ profiles: [profile('__proto__', 12)] });

    expect(() => resolveCoreProviderDependencies({ contributions: [first, second] })).toThrow(
      expect.objectContaining({
        message: expect.stringContaining('provider path:ribbon failed to create its definition'),
        cause: expect.objectContaining({ message: expect.stringMatching(/profile '__proto__'.*more than once/i) }),
      }),
    );
  });

  it('端帽注册表对同引用重复定义保持幂等去重，不同对象重名时抛出 RegistryConflict', () => {
    const sameCap: RibbonCapDefinition = extensionRibbonCapDefinitions[0];
    const first = createRibbonProviderContribution({ caps: [sameCap] });
    const second = createRibbonProviderContribution({ caps: [sameCap] });
    expect(() => resolveCoreProviderDependencies({ contributions: [first, second] })).not.toThrow();

    const customCap = defineRibbonCap({
      name: 'custom-cap',
      paramsSchema: sameCap.paramsSchema,
      resolve: sameCap.resolve,
    });
    const customFirst = createRibbonProviderContribution({ caps: [customCap] });
    const customSecond = createRibbonProviderContribution({ caps: [customCap] });
    expect(() => resolveCoreProviderDependencies({ contributions: [customFirst, customSecond] })).not.toThrow();

    const conflictCap = defineRibbonCap({
      name: 'custom-cap',
      paramsSchema: sameCap.paramsSchema,
      resolve: sameCap.resolve,
    });
    const conflict = createRibbonProviderContribution({ caps: [conflictCap] });
    expect(() => resolveCoreProviderDependencies({ contributions: [customFirst, conflict] })).toThrow(
      expect.objectContaining({
        message: expect.stringContaining('provider path:ribbon failed to create its definition'),
        cause: expect.objectContaining({ message: expect.stringMatching(/cap 'custom-cap'.*more than once/i) }),
      }),
    );

    const builtinConflict = defineRibbonCap({
      name: sameCap.name,
      paramsSchema: sameCap.paramsSchema,
      resolve: sameCap.resolve,
    });
    expect(() => createRibbonProviderContribution({ caps: [builtinConflict] })).toThrow(
      expect.objectContaining({ message: expect.stringMatching(/cap 'butt'.*more than once/i) }),
    );
  });
});
