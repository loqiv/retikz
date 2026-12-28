// @vitest-environment jsdom
import type { IRScene, IRTheme } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, defineTheme, ThemeMode } from '@retikz/core';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import { compileToScene, renderToSvg } from '@retikz/vanilla';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { Layout, Node, Scope, Text, ThemeProvider } from '../../../src';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';
import { mountedMarkup } from '../../helpers/mounted-markup';

const testThemeDefinitions = ['academic', 'vibrant', 'clean'].map(name =>
  defineTheme({
    name,
    resolve: () => ({
      tokens: {
        color: {
          foreground: { muted: '#666666' },
          status: { error: '#aa0000', success: '#00aa00', warning: '#aaaa00' },
        },
        palette: { categorical: ['#112233'] },
      },
    }),
  }),
);

const themedBox = defineComposite({
  namespace: 'theme-test',
  type: 'box',
  schema: CompositeBaseSchema.extend({
    namespace: literal('theme-test'),
    type: literal('box'),
  }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (_node, _layout, context) => ({
    children: [
      {
        type: 'node',
        position: [0, 0],
        style: {
          fill: context.theme.name === 'academic' && context.theme.mode === ThemeMode.Dark ? '#123456' : '#abcdef',
        },
        layout: { minimumSize: 20, padding: 0 },
      },
    ],
  }),
});

const makeThemedBoxDefinition = () => themedBox;

const themedBoxAdapter: InputEmbedAdapter = {
  kind: 'ThemedBox',
  lower: () => ({
    node: { namespace: 'theme-test', type: 'box' },
    providerDependencies: {
      roots: [{ capability: 'composite', namespace: 'theme-test', type: 'box' }],
      providers: [
        {
          key: { capability: 'composite', namespace: 'theme-test', type: 'box' },
          makeDefinition: makeThemedBoxDefinition,
        },
      ],
    },
  }),
};

const ThemedBox = Object.assign(() => null, {
  isTier2Embeddable: true as const,
  inputEmbedAdapter: themedBoxAdapter,
});

const input: IRScene = {
  type: 'scene',
  version: 1,
  theme: { name: 'academic', mode: ThemeMode.Light },
  children: [{ namespace: 'theme-test', type: 'box' }],
};

const themeProbe = defineComposite({
  namespace: 'theme-test',
  type: 'probe',
  schema: CompositeBaseSchema.extend({
    namespace: literal('theme-test'),
    type: literal('probe'),
  }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (_node, _layout, context) => {
    const styleColor =
      context.theme.name === 'clean'
        ? '#layout-style'
        : context.theme.name === 'vibrant'
          ? '#ir-style'
          : context.theme.name === 'academic'
            ? '#provider-style'
            : '#default-style';
    return {
      children: [
        {
          type: 'node',
          id: 'style',
          position: [0, 0],
          style: { fill: styleColor },
          layout: { minimumSize: 20, padding: 0 },
        },
        {
          type: 'node',
          id: 'palette',
          position: [30, 0],
          style: { fill: context.theme.tokens.palette.categorical[0] },
          layout: { minimumSize: 20, padding: 0 },
        },
        {
          type: 'node',
          id: 'error',
          position: [60, 0],
          style: { stroke: context.theme.tokens.color.status.error, strokeWidth: 2 },
          layout: { minimumSize: 20, padding: 0 },
        },
      ],
    };
  },
});

describe('<Layout 主题>', () => {
  it('children 模式允许 Node textColor 使用 contextual color 权重', () => {
    const markup = mountedMarkup(
      <Layout theme={{ mode: ThemeMode.Dark }} width={100} height={100}>
        <Node position={[0, 0]} style={{ color: '#336699', fill: 0.2, textColor: 0.8 }}>
          A
        </Node>
      </Layout>,
    );

    expect(markup).toContain('#111c27');
    expect(markup).toContain('#2b537d');
  });

  it('children 模式允许 Text 行级 fill 使用 contextual color 权重', () => {
    const markup = mountedMarkup(
      <Layout theme={{ mode: ThemeMode.Dark }} width={100} height={100}>
        <Node position={[0, 0]} style={{ textColor: '#336699' }}>
          <Text fill={0.4}>A</Text>
        </Node>
      </Layout>,
    );

    expect(markup).toContain('#1a2e44');
  });

  it('ir 模式把 contextual color 按 Layout 最终 Dark Theme 确定后再渲染', () => {
    const markup = mountedMarkup(
      <Layout
        ir={{
          type: 'scene',
          version: 1,
          children: [
            {
              type: 'node',
              position: [0, 0],
              style: { color: '#336699', fill: 0.2 },
            },
          ],
        }}
        theme={{ mode: ThemeMode.Dark }}
        width={100}
        height={100}
      />,
    );

    expect(markup).toContain('#111c27');
    expect(markup).not.toContain('fill="0.2"');
  });

  it('children模式把宿主Theme写入根Scene供Composite读取', () => {
    const markup = mountedMarkup(
      <Layout
        theme={{ name: 'academic', mode: ThemeMode.Dark }}
        compile={{ themeDefinitions: testThemeDefinitions }}
        width={100}
        height={100}
      >
        <ThemedBox />
      </Layout>,
    );

    expect(markup).toContain('#123456');
  });

  it('ir 模式按字段覆盖根 Theme并保持输入对象不变', () => {
    const theme: IRTheme = { mode: ThemeMode.Dark };
    const irBefore = structuredClone(input);
    const themeBefore = structuredClone(theme);

    const markup = mountedMarkup(
      <Layout
        ir={input}
        theme={theme}
        compile={{ composites: [themedBox], themeDefinitions: testThemeDefinitions }}

        width={100}
        height={100}
      />,
    );

    expect(markup).toContain('#123456');
    expect(input).toEqual(irBefore);
    expect(theme).toEqual(themeBefore);
  });

  it('ir 模式把值为 undefined 的宿主字段视为未声明', () => {
    const theme: IRTheme = { name: undefined, mode: ThemeMode.Dark };

    const markup = mountedMarkup(
      <Layout
        ir={input}
        theme={theme}
        compile={{ composites: [themedBox], themeDefinitions: testThemeDefinitions }}

        width={100}
        height={100}
      />,
    );

    expect(markup).toContain('#123456');
  });

  it('省略宿主 prop 时保留持久化 IR Theme', () => {
    const markup = mountedMarkup(
      <Layout
        ir={{ ...input, theme: { name: 'academic', mode: ThemeMode.Dark } }}
        compile={{ composites: [themedBox], themeDefinitions: testThemeDefinitions }}

        width={100}
        height={100}
      />,
    );

    expect(markup).toContain('#123456');
  });

  it('Theme prop不进入样式 Scope且不会给 Core primitive隐式着色', () => {
    const markup = mountedMarkup(
      <Layout
        ir={{
          type: 'scene',
          version: 1,
          children: [
            {
              type: 'node',
              position: [0, 0],
              style: { fill: '#fedcba' },
              layout: { minimumSize: 20 },
            },
          ],
        }}
        theme={{ name: 'vibrant', mode: ThemeMode.Dark }}
        compile={{ themeDefinitions: testThemeDefinitions }}
        width={100}
        height={100}
      />,
    );

    expect(markup).toContain('#fedcba');
  });

  it('ambient Theme 按 Provider → IR → Layout 顺序覆盖 selector', () => {
    const markup = mountedMarkup(
      <ThemeProvider theme={{ name: 'academic' }} themeDefinitions={testThemeDefinitions}>
        <Layout
          ir={{
            type: 'scene',
            version: 1,
            theme: { name: 'vibrant' },
            children: [{ namespace: 'theme-test', type: 'probe' }],
          }}
          theme={{ name: 'clean' }}
          compile={{ composites: [themeProbe] }}
          width={100}
          height={100}
        />
      </ThemeProvider>,
    );

    expect(markup).toContain('#layout-style');
  });

  it('嵌套 ThemeProvider 对 selector 按字段继承', () => {
    const markup = mountedMarkup(
      <ThemeProvider theme={{ name: 'academic' }} themeDefinitions={testThemeDefinitions}>
        <ThemeProvider theme={{ mode: ThemeMode.Dark }}>
          <Layout width={100} height={100}>
            <ThemedBox />
          </Layout>
        </ThemeProvider>
      </ThemeProvider>,
    );

    expect(markup).toContain('#123456');
  });

  it('T05-09 & T06-11：嵌套 ThemeProvider 叠加 tokens/dark 与全套 6 类 $token 引用在 React 与 Vanilla 产出等价 Scene 与 SVG，且 Scope 不再支持 theme', async () => {
    let reactCompiledScene: unknown;
    const mergedTheme: IRTheme = {
      name: 'academic',
      mode: ThemeMode.Dark,
      tokens: {
        color: { custom: { brand: '#22aa88' } },
        spacing: 6,
        radius: 8,
        stroke: 2,
      },
      dark: {
        color: { custom: { brand: '#33ccaa' } },
      },
    };
    const container = document.createElement('div');
    const root = createRoot(container);
    let markup = '';
    try {
      flushSync(() => {
        root.render(
          <ThemeProvider
            theme={{
              name: 'academic',
              mode: ThemeMode.Dark,
              tokens: {
                color: { custom: { brand: '#22aa88' } },
                spacing: 6,
                radius: 8,
                stroke: 2,
              },
            }}
          >
            <ThemeProvider
              theme={{
                dark: {
                  color: { custom: { brand: '#33ccaa' } },
                },
              }}
            >
              <Layout
                compile={{ themeDefinitions: testThemeDefinitions }}
                onCompileResult={result => {
                  reactCompiledScene = result.scene;
                }}
                width={200}
                height={120}
              >
                <Scope>
                  <ThemedBox />
                  <Node
                    id="tokenized"
                    position={[40, 0]}
                    shape={{ type: 'rectangle', params: { cornerRadius: '$radius.md' } }}
                    layout={{ padding: { x: '$spacing.lg', y: '$spacing.sm' } }}
                    style={{
                      fill: '$color.custom.brand',
                      stroke: '$palette.categorical.0',
                      strokeWidth: '$stroke.thick',
                      font: { family: '$font.mono' },
                      shadow: '$shadow.sm',
                    }}
                  >
                    OK
                  </Node>
                </Scope>
              </Layout>
            </ThemeProvider>
          </ThemeProvider>,
        );
      });
      await new Promise(resolve => setTimeout(resolve, 0));
      markup = container.innerHTML;
    } finally {
      flushSync(() => {
        root.unmount();
      });
    }

    const vanillaResult = compileToScene(
      {
        type: 'scene',
        theme: mergedTheme,
        children: [
          {
            type: 'scope',
            children: [
              { namespace: 'theme-test', type: 'box' },
              {
                type: 'node',
                id: 'tokenized',
                position: [40, 0],
                shape: { type: 'rectangle', params: { cornerRadius: '$radius.md' } },
                layout: { padding: { x: '$spacing.lg', y: '$spacing.sm' } },
                style: {
                  fill: '$color.custom.brand',
                  stroke: '$palette.categorical.0',
                  strokeWidth: '$stroke.thick',
                  font: { family: '$font.mono' },
                  shadow: '$shadow.sm',
                },
                text: 'OK',
              },
            ],
          },
        ],
      },
      { compile: { composites: [themedBox], themeDefinitions: testThemeDefinitions } },
    );
    const vanillaSvg = renderToSvg(vanillaResult.scene, { output: { width: 200, height: 120 } });

    expect(reactCompiledScene).toEqual(vanillaResult.scene);
    expect(markup).toContain('#123456');
    expect(markup).toContain('#33ccaa');
    expect(markup).toContain('#112233');
    expect(markup).toContain('stroke-width="3"');
    expect(vanillaSvg).toContain('#33ccaa');
    expect(vanillaSvg).toContain('#112233');
    expect(vanillaSvg).toContain('stroke-width="3"');
    // 确认编译后的 Scene 不含任何未物化 `$` Token 引用
    expect(JSON.stringify(vanillaResult.scene)).not.toMatch(
      /\$color\.|\$palette\.|\$spacing\.|\$radius\.|\$stroke\.|\$font\.|\$shadow\./,
    );

    // 验证 <Scope> 静态类型已彻底移除 theme 属性
    const invalidScope = (
      // @ts-expect-error ADR-005: Scope 不再接受 theme 属性
      <Scope theme={{ mode: ThemeMode.Dark }} />
    );
    expect(invalidScope).toBeDefined();
  });

  it('T07-11：嵌套 ThemeProvider 递归合并 defaults 并保持跨通道优先级（内层 style.stroke 覆盖外层 node.style.stroke）', () => {
    const markup = mountedMarkup(
      <ThemeProvider
        theme={{
          defaults: {
            node: { style: { fill: '#f1f5f9', stroke: '#111111' } },
            path: { style: { stroke: '#222222' } },
          },
        }}
      >
        <ThemeProvider
          theme={{
            defaults: {
              style: { stroke: '#ff0000' },
            },
          }}
        >
          <Layout width={120} height={80}>
            <Node id="A" position={[40, 40]}>
              A
            </Node>
          </Layout>
        </ThemeProvider>
      </ThemeProvider>,
    );

    expect(markup).toContain('fill="#f1f5f9"');
    expect(markup).toContain('stroke="#ff0000"');
    expect(markup).not.toContain('stroke="#111111"');
  });

  it('不同 Scope 内的匿名嵌入组件保持不同的内部 identity', () => {
    expect(() =>
      mountedMarkup(
        <Layout compile={{ themeDefinitions: testThemeDefinitions }} width={100} height={100}>
          <Scope>
            <ThemedBox />
          </Scope>
          <Scope>
            <ThemedBox />
          </Scope>
        </Layout>,
      ),
    ).not.toThrow();
  });
});
