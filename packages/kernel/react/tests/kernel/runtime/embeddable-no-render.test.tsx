// @vitest-environment jsdom
import { CompositeBaseSchema, defineComposite } from '@retikz/core';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import type { FC } from 'react';
import { Fragment, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { describe, expect, it } from 'vitest';
import { literal, string } from 'zod';

import { Layout } from '../../../src';
import { convertReactToInputScene, convertReactToInputSceneWithHandlers } from '../../../src/container/convert';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

/**
 * 端到端回归护栏：可嵌入 Tier2 子组件的函数体在静态遍历期间「绝不被调用 / 渲染」
 * @description 该特性存在的根因 bug：可嵌入组件曾在静态遍历（InputScene / collectHydrationHandlers）期间被同步
 *   CALL，触发其 React hooks（useId/useMemo）在 React render 之外执行，污染宿主 hook 顺序——
 *   重渲染 / i18n 语言切换时崩溃。本文件用「函数体一旦执行即抛」的 fixture 钉死两条遍历链与重渲染路径。
 *
 * 测试工具说明：本包 vitest 环境为 `node`（无 jsdom），且仓库未安装 @testing-library/react /
 *   react-test-renderer，React 为 18.2（无 `act`）。为不引入新依赖 / 不改测试环境配置，
 *   用 `mountedMarkup` 驱动真实 React 渲染（hooks 在 挂载期间确实执行），
 *   并以「同子树多次渲染 + 变更无关 prop」模拟重渲染 / 语言切换；回归向量（静态遍历期误调函数体触发 hook）
 *   在此路径下被完整覆盖
 */

type FixtureProps = { id: string; data: unknown };

/** 可嵌入 fixture 组件类型：函数组件 + 可嵌入静态标记 */
type EmbeddableFixture = FC<FixtureProps> & {
  isTier2Embeddable?: boolean;
  inputEmbedAdapter?: InputEmbedAdapter<FixtureProps>;
};

/**
 * 为某 namespace 造一个 composite 定义：节点带 panelId，展开成 id=`panel-${panelId}` 的 Tier1 <Node>，
 *   渲染后 SVG 含 data-retikz-id="panel-..." 供断言
 */
const makePanelComposite = (namespace: string) => {
  const schema = CompositeBaseSchema.extend({
    namespace: literal(namespace),
    type: literal('panel'),
    panelId: string(),
  });
  return defineComposite({
    namespace,
    type: 'panel',
    schema,
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: node => ({
      children: [{ type: 'node', id: `panel-${node.panelId}`, position: [0, 0], text: node.panelId }],
    }),
  });
};

/**
 * 造一个「函数体一旦执行即抛」的可嵌入 fixture
 * @description body throw 是护栏核心：组件被标记 isTier2Embeddable 且带可用 adapter，
 *   所以两条静态遍历链都应只读 adapter 静态贡献、绝不调用函数体；一旦被误调即抛、测试失败
 */
const makeThrowingFixture = (options: { namespace?: string; displayName?: string } = {}): EmbeddableFixture => {
  const { namespace = 'demo', displayName = 'ThrowingPanel' } = options;
  const panelComposite = makePanelComposite(namespace);
  const makePanelDefinition = () => panelComposite;
  const adapter: InputEmbedAdapter<FixtureProps> = {
    kind: displayName,
    lower: props => ({
      node: { namespace, type: 'panel', panelId: props.id },
      providerDependencies: {
        roots: [{ capability: 'composite', namespace, type: 'panel' }],
        providers: [
          {
            key: { capability: 'composite', namespace, type: 'panel' },
            params: { [props.id]: props.data },
            makeDefinition: makePanelDefinition,
          },
        ],
      },
    }),
  };

  const Fixture: EmbeddableFixture = () => {
    throw new Error('embeddable body must never render');
  };

  Fixture.displayName = displayName;
  Fixture.isTier2Embeddable = true;
  Fixture.inputEmbedAdapter = adapter;

  return Fixture;
};

/**
 * 有状态宿主兄弟组件：持 useState + useEffect（hook），渲染普通 DOM 标记
 * @description 与抛错可嵌入 fixture 并列挂在同一棵树里；其 hooks 在 挂载期间执行——
 *   若可嵌入函数体被静态遍历误调并触发自身 hook，将污染本宿主的 hook 顺序。label prop 模拟
 *   i18n 文案，bump prop 模拟一次 state 变更后的重渲染
 */
const StatefulHost: FC<{ label: string; bump?: number }> = props => {
  const { label, bump = 0 } = props;

  // useState + useEffect 让宿主持有真实 hook 序列；bump 进 state 初值，模拟「上次 state 变更」后的渲染。
  const [count] = useState(() => bump);
  useEffect(
    () =>
      // 无副作用的订阅型 effect：只为占据一个宿主 hook 槽位，验证 hook 顺序不被可嵌入误调污染。
      () =>
        undefined,
    [label, bump],
  );

  return (
    <span data-host-label={label} data-host-count={count} data-host-bump={bump}>
      {label}
    </span>
  );
};

describe('可嵌入 Tier2 回归护栏：函数体绝不被静态遍历调用 / 渲染', () => {
  it('重渲染护栏：同一 root 上含抛错可嵌入 + 有状态宿主兄弟的 <Layout>，初次渲染与重渲染都不抛且保留输出', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const Throwing = makeThrowingFixture();
    const tree = (label: string, bump: number) => (
      <Fragment>
        <StatefulHost label={label} bump={bump} />
        <Layout width={100} height={100}>
          <Throwing id="guard" data={{ v: 1 }} />
        </Layout>
      </Fragment>
    );

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      expect(() => {
        act(() => {
          root.render(tree('initial', 0));
        });
      }).not.toThrow();
      const firstSvg = container.querySelector('svg');
      expect(firstSvg).not.toBeNull();
      expect(container.innerHTML).toContain('data-retikz-id="panel-guard"');
      expect(container.innerHTML).toContain('data-host-label="initial"');

      // 在同一 root 上触发状态与 prop 变更后的真实重渲染
      expect(() => {
        act(() => {
          root.render(tree('initial', 1));
        });
      }).not.toThrow();

      expect(container.querySelector('svg')).toBe(firstSvg);
      expect(container.innerHTML).toContain('data-retikz-id="panel-guard"');
      expect(container.innerHTML).toContain('data-host-label="initial"');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('两条遍历链都 hook-free：convertReactToInputScene 与 collectHydrationHandlers 直接喂抛错可嵌入元素都不抛', () => {
    const Throwing = makeThrowingFixture();
    const element = <Throwing id="probe" data={{ v: 2 }} />;

    expect(() => convertReactToInputScene(element)).not.toThrow();
    expect(() => convertReactToInputSceneWithHandlers(element)).not.toThrow();

    // React 只收集 Vanilla adapter，领域贡献由 Vanilla normalize / processing 统一消费
    const input = convertReactToInputScene(element);

    const children = input.children;

    expect(children[0]).toMatchObject({ type: 'embed', id: 'probe' });
  });

  it('模拟语言切换：同一 root 下变更无关 prop（locale 文案）重渲染，不抛且宿主 SVG 与复合输出稳定', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const Throwing = makeThrowingFixture();
    const tree = (label: string) => (
      <Fragment>
        <StatefulHost label={label} />
        <Layout width={100} height={100}>
          <Throwing id="guard" data={{ v: 3 }} />
        </Layout>
      </Fragment>
    );

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      expect(() => {
        act(() => {
          root.render(tree('你好'));
        });
      }).not.toThrow();
      const panelBefore = container.querySelector('[data-retikz-id="panel-guard"]');
      expect(panelBefore).not.toBeNull();
      expect(container.innerHTML).toContain('data-host-label="你好"');

      expect(() => {
        act(() => {
          root.render(tree('hello'));
        });
      }).not.toThrow();

      expect(container.querySelector('[data-retikz-id="panel-guard"]')).not.toBeNull();
      expect(container.innerHTML).toContain('data-host-label="hello"');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
