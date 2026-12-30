import type { CompositeLayout, LayoutChildHandle } from '@retikz/core';
import type {
  CompositeCoreProviderKey,
  CoreDependencyProvider,
  IRChild,
  IRScope,
  IRTheme,
  LayoutProposal,
  ThemeDefinition,
} from '@retikz/core';
import {
  ChildSchema,
  CompositeBaseSchema,
  defineComposite,
  LayoutChildProbeKind,
  resolveCoreProviderDependencies,
} from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { trackLayoutProvider, flexLayoutProvider } from '@retikz/layout';
import { legendProvider, surfaceProvider } from '@retikz/standard/presentation';
import { literal } from 'zod';

import type { LinkDefinitionOptions, LinkDefinitionRegistries } from '../src/_link';
import {
  LinkDefaultsSchema,
  LinkFrameSchema,
  LinkPresentationSchema,
  lowerLinkFoundation,
  resolveLinkDefinitionOptions,
  resolveLinkFoundation,
} from '../src/_link';
import { compileTestResultWithArtifacts } from './helpers/compilation';

const TestDiagramFoundationSchema = CompositeBaseSchema.extend({
  namespace: literal('diagram-test'),
  type: literal('foundation'),
  presentation: LinkPresentationSchema.optional(),
  frame: LinkFrameSchema.optional(),
  defaultLink: LinkDefaultsSchema.optional(),
  drawing: ChildSchema,
});

const TestDiagramFoundationProviderKey: CompositeCoreProviderKey = Object.freeze({
  capability: 'composite',
  namespace: 'diagram-test',
  type: 'foundation',
});

const createTestDiagramFoundationDefinition = (
  registries: LinkDefinitionRegistries,
  proposal: LayoutProposal | undefined,
) =>
  defineComposite({
    namespace: 'diagram-test',
    type: 'foundation',
    schema: TestDiagramFoundationSchema,
    prepare: (source, context) => {
      const foundation = resolveLinkFoundation(
        {
          ...(source.presentation === undefined ? {} : { presentation: source.presentation }),
          ...(source.frame === undefined ? {} : { frame: source.frame }),
          ...(source.defaultLink === undefined ? {} : { defaultLink: source.defaultLink }),
        },
        { theme: context.theme, linkThemeDefinitions: registries.linkThemeDefinitions },
      );
      const surface = lowerLinkFoundation(foundation, source.drawing);
      return context.getOrCreateChild('surface', () => surface);
    },
    layout: (handle, request, context) => {
      const result = context.tryLayoutChild(handle, proposal ?? request.proposal);
      if (result.kind === LayoutChildProbeKind.Failed) return context.raise(result.failure);

      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(result.result),
          placements: [{ layout: result.result }],
          outputInput: result.result,
        },
      };
    },
    compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
      children: [ctx.placeChild(outputInput)],
    }),
  });

const createTestDiagramFoundationProvider = (
  options: LinkDefinitionOptions,
  proposal: LayoutProposal | undefined,
): CoreDependencyProvider => {
  const resolved = resolveLinkDefinitionOptions(options);
  return Object.freeze({
    key: TestDiagramFoundationProviderKey,
    dependencies: Object.freeze([flexLayoutProvider.key, surfaceProvider.key, legendProvider.key]),
    params: undefined,
    makeDefinition: () => createTestDiagramFoundationDefinition(resolved, proposal),
  });
};

type TestFoundationSource = Readonly<{
  presentation?: ReturnType<typeof LinkPresentationSchema.parse>;
  frame?: ReturnType<typeof LinkFrameSchema.parse>;
  defaultLink?: ReturnType<typeof LinkDefaultsSchema.parse>;
  drawing: IRChild;
}>;

type TestFoundationHost = Pick<IRScope, 'defaults' | 'clip'>;

/** test-only Foundation compile 选项 */
export type TestFoundationCompileOptions = Readonly<{
  /** 测试宿主作用域的默认值与裁剪输入 */
  host?: TestFoundationHost;
  /** 测试场景根级主题 */
  theme?: IRTheme;
  /** 用于构造 Foundation provider 的定义选项 */
  diagram?: LinkDefinitionOptions;
  /** 测试编译使用的 Core 主题样式定义 */
  themeDefinitions?: ReadonlyArray<ThemeDefinition>;
  /** 注入 Foundation 测量过程的布局提案 */
  proposal?: LayoutProposal;
}>;

/** 通过真实 provider closure 编译 package-internal Diagram Foundation */
export const compileTestDiagramFoundation = (
  source: TestFoundationSource,
  options: TestFoundationCompileOptions = {},
) => {
  const provider = createTestDiagramFoundationProvider(options.diagram ?? {}, options.proposal);
  const definitions = resolveCoreProviderDependencies({
    contributions: [
      {
        roots: [TestDiagramFoundationProviderKey],
        providers: [
          provider,
          flexLayoutProvider,
          surfaceProvider,
          legendProvider,
          trackLayoutProvider,
          pathClipProvider,
        ],
      },
    ],
  });
  const root: IRChild = TestDiagramFoundationSchema.parse({
    namespace: 'diagram-test',
    type: 'foundation',
    ...source,
  });
  const child: IRChild = options.host === undefined ? root : { type: 'scope', ...options.host, children: [root] };

  return compileTestResultWithArtifacts(
    { version: 1, type: 'scene', ...(options.theme === undefined ? {} : { theme: options.theme }), children: [child] },
    {
      ...definitions,
      themeDefinitions: options.themeDefinitions,
      padding: 0,
      measureText: text => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
    },
  );
};
