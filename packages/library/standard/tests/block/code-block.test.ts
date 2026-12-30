import type { CompositeLayout, IRScene, LayoutChildHandle } from '@retikz/core';
import {
  categoricalColorAt,
  ChildSchema,
  CompositeBaseSchema,
  createCompositeInputBindings,
  defineComposite,
  defineTheme,
  getDefaultCoreThemeTokens,
  resolveCoreProviderDependencies,
  ThemeMode,
} from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import type { infer as ZodInfer } from 'zod';
import { literal, string } from 'zod';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../src';
import {
  CodeBlockFieldsSchema,
  createBlockContent,
  createBlockHeader,
  createBlockSection,
  createBlockTitle,
  createCodeBlockProviderContribution,
  defineCodeBlock,
} from '../../src/block';
import { compileTestResult } from '../helpers/compilation';
import { textsOf } from '../helpers/scene-primitives';

const ServiceBlockSchema = CodeBlockFieldsSchema.extend({
  namespace: literal('acme'),
  type: literal('serviceBlock'),
  badge: string().optional(),
});

type IRServiceBlock = ZodInfer<typeof ServiceBlockSchema>;

describe('defineCodeBlock 与 createCodeBlockProviderContribution', () => {
  it('完成自定义代码块注册编译、主题 token 派生、局部 theme 覆盖与 resolveTokens 合并', () => {
    const captured: Array<{ accentColor: unknown; mutedTextColor: unknown; mode: ThemeMode }> = [];
    const serviceBlock = defineCodeBlock<IRServiceBlock>({
      namespace: 'acme',
      type: 'serviceBlock',
      schema: ServiceBlockSchema,
      resolveTokens: theme => ({
        accentColor: theme.name === 'brand' ? '#10b981' : undefined,
      }),
      compose: (source, { theme, codeBlockTokens }) => {
        captured.push({
          accentColor: codeBlockTokens.accentColor,
          mutedTextColor: codeBlockTokens.mutedTextColor,
          mode: theme.mode,
        });
        return [
          createBlockHeader({
            prefix: {
              type: 'node',
              text: source.badge ?? 'SVC',
              style: { textColor: codeBlockTokens.accentColor },
            },
            children: [
              createBlockTitle({ text: source.name }),
              { type: 'node', text: 'meta', style: { textColor: codeBlockTokens.mutedTextColor } },
            ],
          }),
        ];
      },
    });

    const contribution = createCodeBlockProviderContribution(serviceBlock);
    const brandTheme = defineTheme({
      name: 'brand',
      resolve: () => ({
        tokens: {
          palette: { categorical: ['#0ea5e9', '#f97316'] },
          color: { foreground: { muted: '#64748b' } },
        },
      }),
    });
    const compiledOptions = {
      ...resolveCoreProviderDependencies({ contributions: [contribution] }),
      themeDefinitions: [brandTheme],
    };

    const lightResult = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [{ namespace: 'acme', type: 'serviceBlock', name: 'Auth' }],
      },
      compiledOptions,
    );
    const darkResult = compileTestResult(
      {
        type: 'scene',
        version: 1,
        theme: { name: 'brand', mode: ThemeMode.Dark },
        children: [{ namespace: 'acme', type: 'serviceBlock', name: 'Billing' }],
      },
      compiledOptions,
    );
    const defaultLight = getDefaultCoreThemeTokens(ThemeMode.Light);
    expect(captured[0]).toEqual({
      accentColor: categoricalColorAt(defaultLight.palette.categorical, 0),
      mutedTextColor: defaultLight.color.foreground.muted,
      mode: ThemeMode.Light,
    });
    expect(captured[1]).toEqual({
      accentColor: '#10b981',
      mutedTextColor: '#64748b',
      mode: ThemeMode.Dark,
    });
    const texts = [...textsOf(lightResult.scene.primitives), ...textsOf(darkResult.scene.primitives)];
    expect(texts.map(item => item.lines.map(line => line.text).join(''))).toEqual(
      expect.arrayContaining(['Auth', 'Billing', 'SVC', 'meta']),
    );
    expect(texts.find(item => item.fill === '#10b981')?.lines[0]?.text).toBe('SVC');
    expect(texts.find(item => item.fill === '#64748b')?.lines[0]?.text).toBe('meta');

    // 显式 source.color 优先于 resolveTokens.accentColor 作为卡片边框主色
    const colorOverridden = compileTestResult(
      {
        type: 'scene',
        version: 1,
        theme: { name: 'brand', mode: ThemeMode.Dark },
        children: [
          {
            namespace: 'acme',
            type: 'serviceBlock',
            name: 'Override',
            color: '#dc2626',
          },
        ],
      },
      compiledOptions,
    );
    expect(JSON.stringify(colorOverridden.scene)).toContain('#dc2626');
  });

  it('同一定义多次创建贡献时复用 WeakMap 身份可安全去重，不同定义同键触发冲突错误', () => {
    const defA = defineCodeBlock({
      namespace: 'acme',
      type: 'dupBlock',
      schema: CodeBlockFieldsSchema.extend({ namespace: literal('acme'), type: literal('dupBlock') }),
      compose: () => [createBlockHeader({ children: [createBlockTitle({ text: 'A' })] })],
    });
    const defB = defineCodeBlock({
      namespace: 'acme',
      type: 'dupBlock',
      schema: CodeBlockFieldsSchema.extend({ namespace: literal('acme'), type: literal('dupBlock') }),
      compose: () => [createBlockHeader({ children: [createBlockTitle({ text: 'B' })] })],
    });

    const c1 = createCodeBlockProviderContribution(defA);
    const c2 = createCodeBlockProviderContribution(defA);
    expect(c1.providers[0].makeDefinition).toBe(c2.providers[0].makeDefinition);
    expect(() => resolveCoreProviderDependencies({ contributions: [c1, c2] })).not.toThrow();

    const cConflict = createCodeBlockProviderContribution(defB);
    expect(() => resolveCoreProviderDependencies({ contributions: [c1, cConflict] })).toThrow();
  });

  it('增量会话切换主题时重新派生 codeBlockTokens 并与独立首帧等价', () => {
    const themeA = defineTheme({
      name: 'code-a',
      resolve: () => ({
        tokens: { palette: { categorical: ['#123456'] }, color: { foreground: { muted: '#654321' } } },
      }),
    });
    const themeB = defineTheme({
      name: 'code-b',
      resolve: () => ({
        tokens: { palette: { categorical: ['#abcdef'] }, color: { foreground: { muted: '#fedcba' } } },
      }),
    });
    const custom = defineCodeBlock({
      namespace: 'acme',
      type: 'themedCard',
      schema: CodeBlockFieldsSchema.extend({
        namespace: literal('acme'),
        type: literal('themedCard'),
      }),
      compose: (source, { codeBlockTokens }) => [
        createBlockHeader({
          prefix: { type: 'node', text: 'T', style: { textColor: codeBlockTokens.accentColor } },
          children: [
            createBlockTitle({ text: source.name }),
            { type: 'node', text: 'sub', style: { textColor: codeBlockTokens.mutedTextColor } },
          ],
        }),
      ],
    });

    const options = {
      ...resolveCoreProviderDependencies({ contributions: [createCodeBlockProviderContribution(custom)] }),
      themeDefinitions: [themeA, themeB],
    };
    const makeScene = (themeName: string): IRScene => ({
      type: 'scene',
      version: 1,
      theme: { name: themeName },
      children: [{ namespace: 'acme', type: 'themedCard', name: 'Kernel' }],
    });

    const session = new SceneReconciler(options, { mode: 'incremental' });
    try {
      const first = session.mount(makeScene('code-a')).compilation.result;
      expect(JSON.stringify(first.scene)).toContain('#123456');
      expect(JSON.stringify(first.scene)).toContain('#654321');

      const updated = session.replace(makeScene('code-b')).compilation.result;
      const updatedJson = JSON.stringify(updated.scene);
      expect(updatedJson).toContain('#abcdef');
      expect(updatedJson).toContain('#fedcba');
      expect(updatedJson).not.toContain('#123456');
      expect(updated).toEqual(compileTestResult(makeScene('code-b'), options));
    } finally {
      session.dispose();
    }
  });

  it('compose 抛出异常时统一包装为 RetikzStandardError(AuthoringInvalid) 并保留 cause 与 details', () => {
    const rootCause = new Error('boom in compose');
    const broken = defineCodeBlock({
      namespace: 'acme',
      type: 'brokenBlock',
      schema: CodeBlockFieldsSchema.extend({ namespace: literal('acme'), type: literal('brokenBlock') }),
      compose: () => {
        throw rootCause;
      },
    });
    const options = resolveCoreProviderDependencies({
      contributions: [createCodeBlockProviderContribution(broken)],
    });

    let caught: unknown;
    try {
      compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [{ namespace: 'acme', type: 'brokenBlock', id: 'bad-node', name: 'Broken' }],
        },
        options,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeDefined();
    // Core 包装回调异常时会保留外层 cause 链，定位其中的 RetikzStandardError
    const chain: Array<unknown> = [];
    for (
      let cursor: unknown = caught;
      cursor !== undefined;
      cursor = cursor instanceof Error ? cursor.cause : undefined
    )
      chain.push(cursor);
    const standardError = chain.find((entry): entry is RetikzStandardError => entry instanceof RetikzStandardError);
    expect(standardError).toBeDefined();
    expect(standardError?.code).toBe(RetikzStandardErrorCode.AuthoringInvalid);
    expect(standardError?.details).toEqual({
      capability: 'code-block-compose',
      key: 'acme.brokenBlock',
      nodeId: 'bad-node',
    });
    expect(standardError?.cause).toBe(rootCause);
  });

  it('支持自定义 defineCodeBlock 返回 slots 并通过 transferChild 透传嵌入式子绘图 runtimeInput', () => {
    const preparedLeaf = defineComposite({
      namespace: 'fixture',
      type: 'custom-slot-leaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('fixture'), type: literal('custom-slot-leaf') }),
      prepare: (_, ctx) =>
        ctx.getOrCreateChild('label', () => ({ type: 'node', position: [0, 0], text: String(ctx.runtimeInput) })),
      layout: (child, request, ctx) => {
        if (request.kind === 'contribution') {
          const probe = ctx.tryMeasureChild(child, request.proposal, request.axis);
          if (probe.kind === 'failed') return ctx.raise(probe.failure);
          return { kind: 'contribution', contribution: probe.result };
        }
        const probe = ctx.tryLayoutChild(child, request.proposal);
        if (probe.kind === 'failed') return ctx.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: ctx.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: probe.result,
          },
        };
      },
      compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
        children: [ctx.placeChild(outputInput)],
      }),
    });

    const SlotBlockSchema = CodeBlockFieldsSchema.extend({
      namespace: literal('acme'),
      type: literal('slotBlock'),
      embedded: ChildSchema,
    });

    const slotBlock = defineCodeBlock({
      namespace: 'acme',
      type: 'slotBlock',
      schema: SlotBlockSchema,
      compose: source => ({
        children: [
          createBlockHeader({ children: [createBlockTitle({ text: source.name })] }),
          createBlockContent({
            children: [createBlockSection({ title: 'Embedded', children: [source.embedded] })],
          }),
        ],
        slots: [{ from: ['embedded'], to: ['children', 1, 'children', 0, 'children', 0] }],
      }),
    });

    const options = resolveCoreProviderDependencies({
      contributions: [createCodeBlockProviderContribution(slotBlock)],
    });
    const scene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        {
          namespace: 'acme',
          type: 'slotBlock',
          name: 'Pipeline',
          embedded: { namespace: 'fixture', type: 'custom-slot-leaf' },
        },
      ],
    };
    const result = compileTestResult(scene, {
      ...options,
      composites: [...(options.composites ?? []), preparedLeaf],
      compositeInputs: createCompositeInputBindings(scene, [
        { path: ['children', 0, 'embedded'], input: 'custom-slot-runtime' },
      ]),
    });

    expect(textsOf(result.scene.primitives).flatMap(item => item.lines.map(line => line.text))).toContain(
      'custom-slot-runtime',
    );
  });
});
