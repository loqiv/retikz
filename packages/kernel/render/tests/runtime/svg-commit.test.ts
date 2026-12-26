// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SceneRuntimeSnapshot } from '../../src/runtime';
import { createBuiltinRenderer } from '../../src/runtime';
import { getRendererExecutor } from '../../src/runtime/renderer';
import { renderToSvgString } from '../../src/svg';
import { SVG_NAMESPACE, createCorePair, createSession, scene, snapshotMessage } from '../helpers/runtime-session';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

it('清空分类资源时同时移除绘制与裁剪定义，回滚恢复完整旧帧', () => {
  const initial: IRScene = {
    version: 1,
    type: 'scene',
    children: [
      {
        type: 'scope',
        id: 'window',
        clip: { kind: 'rect', params: { x: -50, y: -50, width: 100, height: 100 } },
        children: [
          {
            type: 'node',
            id: 'a',
            text: 'A',
            style: {
              fill: {
                kind: 'linearGradient',
                stops: [
                  { offset: 0, color: 'red' },
                  { offset: 1, color: 'blue' },
                ],
              },
            },
          },
        ],
      },
    ],
  };
  const replacement: IRScene = {
    ...initial,
    children: [
      { type: 'scope', id: 'window', children: [{ type: 'node', id: 'a', text: 'A', style: { fill: 'red' } }] },
    ],
  };
  const pair = createCorePair(initial, replacement);
  expect(pair.next.scene.resources).toEqual({ paints: [], clips: [] });
  const host = document.createElementNS(SVG_NAMESPACE, 'svg');
  const renderer = createBuiltinRenderer({
    backend: 'svg',
    host,
    immutableOptions: { backend: 'svg', idPrefix: 'clear-resources' },
  });
  const executor = getRendererExecutor(renderer);
  if (executor === undefined) throw new Error('expected builtin SVG renderer executor');
  const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
  mount.commit();
  mount.dispose();
  expect(host.querySelector('linearGradient')).not.toBeNull();
  expect(host.querySelector('clipPath')).not.toBeNull();

  const update = executor.prepare(pair.patch, {});
  expect(host.querySelector('linearGradient')).not.toBeNull();
  expect(host.querySelector('clipPath')).not.toBeNull();
  update.commit();
  expect(host.querySelector('linearGradient')).toBeNull();
  expect(host.querySelector('clipPath')).toBeNull();
  update.rollback();
  expect(host.querySelector('linearGradient')).not.toBeNull();
  expect(host.querySelector('clipPath')).not.toBeNull();
  expect(executor.read().snapshot.revision).toBe(pair.current.revision);
  update.dispose();
  executor.dispose();
});

it('共享 Pattern 文本在 session 提交与回滚时对所有宿主原子生效', () => {
  const source: IRScene = {
    type: 'scene',
    version: 1,
    children: ['A', 'B'].map((id, index) => ({
      type: 'node',
      id,
      position: [index * 40, 0],
      style: { fill: { kind: 'pattern', shape: 'dots' } },
    })),
  };
  const pair = createCorePair(source, source);
  const withText = (snapshot: SceneRuntimeSnapshot, text: string): SceneRuntimeSnapshot => ({
    ...snapshot,
    scene: {
      ...snapshot.scene,
      resources: {
        ...snapshot.scene.resources,
        paints: snapshot.scene.resources.paints.map(resource =>
          'tile' in resource
            ? {
                ...resource,
                tile: {
                  ...resource.tile,
                  motif: [
                    {
                      type: 'text',
                      id: 'local',
                      x: 0,
                      y: 0,
                      lines: [{ text }],
                      fontSize: 8,
                      lineHeight: 8,
                      measuredWidth: 5,
                      measuredHeight: 8,
                      align: 'start',
                      baseline: 'top',
                      fill: 'red',
                    },
                  ],
                },
              }
            : resource,
        ),
      },
    },
  });
  const current = withText(pair.current, 'old');
  const next = withText(pair.next, 'new');
  const host = document.createElementNS(SVG_NAMESPACE, 'svg');
  const renderer = createBuiltinRenderer({
    backend: 'svg',
    host,
    immutableOptions: { backend: 'svg', idPrefix: 'resource-update' },
  });
  const executor = getRendererExecutor(renderer);
  if (!executor) throw new Error('expected renderer');
  const mount = executor.prepare(snapshotMessage(current), {}, 'create');
  mount.commit();
  mount.dispose();
  const patternIds = () => Array.from(host.querySelectorAll('defs > pattern'), element => element.getAttribute('id'));
  const paintRefs = () =>
    Array.from(host.querySelectorAll('[fill]'), element => element.getAttribute('fill')).filter(fill =>
      fill?.startsWith('url(#retikz-paint-'),
    );
  const values = () => Array.from(host.querySelectorAll('pattern text'), element => element.textContent);
  expect(patternIds()).toHaveLength(1);
  expect(paintRefs()).toEqual([`url(#${patternIds()[0]})`, `url(#${patternIds()[0]})`]);
  expect(values()).toEqual(['old']);
  const update = executor.prepare(
    {
      kind: 'patch' as const,
      baseRevision: current.revision,
      revision: next.revision,
      patches: [],
      root: { resources: next.scene.resources },
    },
    {},
  );
  expect(values()).toEqual(['old']);
  update.commit();
  expect(values()).toEqual(['new']);
  expect(executor.read().snapshot.revision).toBe(next.revision);
  update.rollback();
  expect(values()).toEqual(['old']);
  expect(executor.read().snapshot.revision).toBe(current.revision);
  expect(host.querySelector('[data-retikz-id="local"]')).toBeNull();
  update.dispose();
  executor.dispose();
});

describe('内置 SVG 渲染器：挂载、对账与回滚', () => {
  it('SVG 空宿主首挂直接提交已准备的节点，回滚恢复原宿主', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    host.setAttribute('class', 'external');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'first' },
    });
    const executor = getRendererExecutor(renderer)!;
    const { current } = createCorePair(scene('red'), scene('blue'));
    const original = host.outerHTML;
    const mount = executor.prepare(snapshotMessage(current), {}, 'create');
    expect(host.outerHTML).toBe(original);
    const createElement = vi.spyOn(document, 'createElementNS');
    try {
      mount.commit();
      expect(createElement).not.toHaveBeenCalled();
      expect(host.querySelector('rect')).not.toBeNull();
      mount.rollback();
      expect(host.outerHTML).toBe(original);
    } finally {
      createElement.mockRestore();
      mount.dispose();
      executor.dispose();
    }
  });

  it('SVG 完整索引跳过 root resource head 并递归映射 group topology', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { handle, session } = createSession('svg', host, {
      ir: {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'scope',
            clip: { kind: 'rect', params: { x: -20, y: -20, width: 40, height: 40 } },
            children: [
              {
                type: 'scope',
                children: [{ type: 'node', id: 'nested', position: [0, 0], text: 'nested' }],
              },
            ],
          },
        ],
      },
    });

    expect(host.querySelector('defs')).not.toBeNull();
    expect(host.querySelector('[data-retikz-id="nested"]')).not.toBeNull();
    expect(handle.read().snapshot.topology.length).toBeGreaterThan(1);

    session.dispose();
  });

  it('SVG snapshotAt 完整索引递归映射静态 transform 包裹的 group topology', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { handle, session } = createSession('svg', host, {
      config: { animation: { enabled: false, snapshotAt: 150 } },
      ir: {
        version: 1,
        type: 'scene',
        viewBox: { x: -110, y: -75, width: 220, height: 150 },
        children: [
          {
            type: 'node',
            id: 'animated-group',
            position: [0, 0],
            shape: 'rectangle',
            text: 'animated',
            animations: [
              {
                property: 'scale',
                keyframes: [
                  { at: 0, value: 0.8 },
                  { at: 1, value: 1 },
                ],
                duration: 400,
                easing: 'ease-out',
                origin: 'center',
              },
            ],
            style: { fill: '#f97316', textColor: 'white' },
            layout: { padding: { x: 28, y: 18 } },
          },
        ],
      },
    });

    expect(host.querySelector('[data-retikz-id="animated-group"]')).not.toBeNull();
    expect(handle.read().snapshot.topology.length).toBeGreaterThan(1);

    session.dispose();
  });

  it('SVG snapshotAt 完整索引跳过静态 camera transform wrapper', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { session } = createSession('svg', host, {
      config: { animation: { enabled: false, snapshotAt: 150 } },
      ir: {
        version: 1,
        type: 'scene',
        viewBox: { x: 0, y: 0, width: 100, height: 100 },
        animations: [
          {
            property: 'viewBox',
            keyframes: [
              { at: 0, value: [0, 0, 100, 100] },
              { at: 1, value: [20, 20, 60, 60] },
            ],
            duration: 400,
          },
        ],
        children: [{ type: 'node', id: 'camera-child', position: [0, 0], text: 'camera' }],
      },
    });

    expect(host.querySelector('[data-retikz-id="camera-child"]')).not.toBeNull();

    session.dispose();
  });

  it('SVG 只接管 renderer-owned root attr/style，保留 host shell 外部状态', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    host.setAttribute('aria-label', 'external');
    host.setAttribute('data-shell', 'stable');
    host.style.setProperty('background-color', 'rgb(1, 2, 3)');
    const { session } = createSession('svg', host);
    const staticRead = createSession('svg', document.createElementNS(SVG_NAMESPACE, 'svg'));

    expect(staticRead.handle.read().animation).toBeUndefined();

    staticRead.session.dispose();

    expect(host.getAttribute('aria-label')).toBe('external');
    expect(host.getAttribute('data-shell')).toBe('stable');
    expect(host.style.getPropertyValue('background-color')).toBe('rgb(1, 2, 3)');
    expect(host.getAttribute('viewBox')).not.toBeNull();

    session.replace(scene('#22c55e'));

    expect(host.getAttribute('aria-label')).toBe('external');
    expect(host.style.getPropertyValue('background-color')).toBe('rgb(1, 2, 3)');

    session.dispose();
  });

  it('SVG adopt 匹配时接管既有 node，mismatch 时原子回退 create', () => {
    const matchingHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const first = createSession('svg', matchingHost);
    const adoptedNode = matchingHost.querySelector('[data-retikz-id="node-a"]');
    first.session.dispose();

    const adopted = createSession('svg', matchingHost, { mountMode: 'adopt' });

    expect(matchingHost.querySelector('[data-retikz-id="node-a"]')).toBe(adoptedNode);

    adopted.session.dispose();

    const mismatchingHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const seed = createSession('svg', mismatchingHost);
    const staleNode = mismatchingHost.querySelector('[data-retikz-id="node-a"]');
    staleNode?.setAttribute('data-stale', 'true');
    seed.session.dispose();
    const mismatching = createSession('svg', mismatchingHost, { mountMode: 'adopt' });

    expect(mismatchingHost.querySelector('[data-retikz-id="node-a"]')).not.toBe(staleNode);
    expect(mismatchingHost.querySelector('[data-stale]')).toBeNull();

    mismatching.session.dispose();
  });

  it('SVG prepare 在 commit 前拒绝已缺失的 entity mutation target', () => {
    const pair = createCorePair(scene('#ef4444'), scene('#22c55e'));
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'svg-prepare-target' },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

    const mount = executor.prepare(snapshotMessage(pair.current), {}, 'create');
    mount.commit();
    mount.dispose();
    host.querySelector('[data-retikz-id="node-a"]')?.remove();

    expect(() => executor.prepare(pair.patch, {})).toThrow('SVG update target is missing');

    executor.dispose();
  });

  it('SVG update 与 move 保留稳定 public node identity', () => {
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { handle, session } = createSession('svg', host);
    const nodeA = host.querySelector('[data-retikz-id="node-a"]');
    const nodeB = host.querySelector('[data-retikz-id="node-b"]');

    expect(nodeA).not.toBeNull();
    expect(nodeB).not.toBeNull();

    session.replace(scene('#22c55e'));

    expect(host.querySelector('[data-retikz-id="node-a"]')).toBe(nodeA);

    session.replace(scene('#22c55e', true));

    expect(host.querySelector('[data-retikz-id="node-a"]')).toBe(nodeA);
    expect(host.querySelector('[data-retikz-id="node-b"]')).toBe(nodeB);
    expect(handle.read().snapshot.revision).toBe(2);

    session.dispose();

    expect(() => handle.read()).toThrow();
  });

  it('SVG full/resource reconcile 在 topology 乱序和 public id 重复时保留 occurrence，回滚恢复原顺序', () => {
    const sourceScene = (reversed: boolean, gradient: boolean, rootAnimated = false): IRScene => {
      const children: IRScene['children'] = [
        {
          type: 'node',
          id: 'node-a',
          position: [0, 0],
          text: 'A',
          style: {
            fill: gradient ? { kind: 'linearGradient', angle: 0, stops: [{ offset: 0, color: '#ef4444' }] } : '#ef4444',
          },
        },
        {
          type: 'node',
          id: 'node-b',
          position: [80, 0],
          text: 'B',
          style: { fill: '#3b82f6' },
        },
      ];
      return {
        version: 1,
        type: 'scene',
        children: reversed ? [...children].reverse() : children,
        ...(rootAnimated
          ? {
              animations: [
                {
                  property: 'viewBox' as const,
                  keyframes: [
                    { at: 0, value: [0, 0, 100, 100] },
                    { at: 1, value: [5, 5, 90, 90] },
                  ],
                  duration: 300,
                },
              ],
            }
          : {}),
      };
    };

    const duplicatePrimitiveIds = (primitive: ScenePrimitive): ScenePrimitive =>
      Object.freeze({
        ...primitive,
        ...(primitive.id === undefined ? {} : { id: 'duplicate' }),
        ...(primitive.type === 'group' ? { children: primitive.children.map(duplicatePrimitiveIds) } : {}),
      });
    const duplicatePublicIds = (snapshot: SceneRuntimeSnapshot): SceneRuntimeSnapshot =>
      Object.freeze({
        ...snapshot,
        scene: Object.freeze({
          ...snapshot.scene,
          primitives: snapshot.scene.primitives.map(duplicatePrimitiveIds),
        }),
        topology: Object.freeze(
          snapshot.topology
            .toReversed()
            .map(node => Object.freeze({ ...node, ...(node.publicId === undefined ? {} : { publicId: 'duplicate' }) })),
        ),
      });

    const seedHost = document.createElementNS(SVG_NAMESPACE, 'svg');
    const seed = createSession('svg', seedHost, { ir: sourceScene(false, false) });
    const current = duplicatePublicIds(seed.handle.read().snapshot);
    seed.session.replace(sourceScene(true, true, true));
    const next = duplicatePublicIds(seed.handle.read().snapshot);
    seed.session.dispose();

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'duplicate-test' },
    });
    const executor = getRendererExecutor(renderer);
    if (executor === undefined) throw new Error('expected builtin SVG renderer executor');

    const pointerEnter = vi.fn();
    const pointerLeave = vi.fn();
    const runtimeConfig = {
      handlerContributions: [
        {
          registration: 1,
          handlers: { duplicate: { pointerEnter, pointerLeave } },
        },
      ],
    } as const;
    const mount = executor.prepare(snapshotMessage(current), runtimeConfig, 'create');
    mount.commit();
    mount.dispose();
    const occurrences = Array.from(host.querySelectorAll('[data-retikz-id="duplicate"]'));
    const originalMarkup = host.innerHTML;
    const nodeA = occurrences.find(element => element.textContent === 'A');
    const nodeB = occurrences.find(element => element.textContent === 'B');

    expect(nodeA).toBeDefined();
    expect(nodeB).toBeDefined();

    nodeA?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    nodeB?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));

    expect(pointerEnter).toHaveBeenCalledTimes(2);
    expect(pointerLeave).toHaveBeenCalledTimes(1);

    const replacePatch = snapshotMessage(next);
    const prepared = executor.prepare(replacePatch, runtimeConfig);
    prepared.commit();
    const nextOccurrences = Array.from(host.querySelectorAll('[data-retikz-id="duplicate"]'));

    expect(nextOccurrences.find(element => element.textContent === 'A')).toBe(nodeA);
    expect(nextOccurrences.find(element => element.textContent === 'B')).toBe(nodeB);
    expect(nextOccurrences[0]).toBe(nodeB);

    prepared.rollback();
    expect(host.innerHTML).toBe(originalMarkup);
    expect(Array.from(host.querySelectorAll('[data-retikz-id="duplicate"]'))).toEqual(occurrences);
    expect(host.querySelector('[data-retikz-id="duplicate"]')).toBe(nodeA);
    prepared.dispose();

    executor.dispose();
  });

  it('后序 participant commit 失败时恢复 SVG DOM 与旧 committed read identity', () => {
    const failure: ReconcilerCommitTarget = {
      prepare: candidate => ({
        commit: () => {
          if (candidate.revision !== 0) throw new Error('late commit failed');
        },
        rollback: () => undefined,
        dispose: () => undefined,
      }),
      dispose: () => undefined,
    };
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { handle, session } = createSession('svg', host, { probe: failure });
    const previousRead = handle.read();
    const previousMarkup = host.innerHTML;
    const node = host.querySelector('[data-retikz-id="node-a"]');

    expect(() => session.replace(scene('#22c55e'))).toThrow();
    expect(handle.read()).toBe(previousRead);
    expect(host.innerHTML).toBe(previousMarkup);
    expect(host.querySelector('[data-retikz-id="node-a"]')).toBe(node);

    session.dispose();
  });
});

describe('SVG 保留式对账回归守卫（L-01 / L-02）', () => {
  const transformTrack = {
    property: 'translateX' as const,
    duration: 200,
    keyframes: [
      { at: 0, value: 0 },
      { at: 1, value: 10 },
    ],
  };

  it('L-01：group 增删 transform 动画包装层及更新内层 group 属性均与全量渲染一致，且 rollback 可逆', () => {
    const root = createSceneIdentity(['root']);
    const groupId = createSceneIdentity(['g']);
    const rectId = createSceneIdentity(['r']);
    const makeSnapshot = (revision: number, options: { animated: boolean; tx: number }): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          {
            type: 'group',
            id: 'grp',
            transforms: [{ kind: 'translate', x: options.tx, y: 0 }],
            ...(options.animated ? { animations: [transformTrack] } : {}),
            children: [{ type: 'rect', id: 'child', x: 0, y: 0, width: 10, height: 10, fill: '#f00' }],
          },
        ],
      },
      topology: [
        { identity: groupId, semanticOwner: groupId, parent: root, primitivePath: ['primitives', 0], publicId: 'grp' },
        {
          identity: rectId,
          semanticOwner: rectId,
          parent: groupId,
          primitivePath: ['primitives', 0, 'children', 0],
          publicId: 'child',
        },
      ],
    });

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'l01' },
    });
    const executor = getRendererExecutor(renderer)!;

    const canonicalizeDom = (node: Node): unknown => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (node instanceof Element) {
        return {
          tag: node.tagName.toLowerCase(),
          attrs: Object.fromEntries(
            Array.from(node.attributes)
              .map(attr => [attr.name, attr.value] as const)
              .sort(([a], [b]) => a.localeCompare(b)),
          ),
          children: Array.from(node.childNodes).map(canonicalizeDom),
        };
      }
      return null;
    };

    const assertMatchesFullRender = (snap: SceneRuntimeSnapshot): void => {
      const container = document.createElement('div');
      container.innerHTML = renderToSvgString(snap.scene, { idPrefix: 'l01' });
      const expectedSvg = container.querySelector('svg')!;
      expect(Array.from(host.childNodes).map(canonicalizeDom)).toEqual(
        Array.from(expectedSvg.childNodes).map(canonicalizeDom),
      );
    };

    // 0 -> 0 初始挂载
    const s0 = makeSnapshot(0, { animated: false, tx: 5 });
    const p0 = executor.prepare(snapshotMessage(s0), {}, 'create');
    p0.commit();
    p0.dispose();
    const rectElement = host.querySelector('[data-retikz-id="child"]');
    assertMatchesFullRender(s0);

    // 0 -> 1 增加动画包装层并更新内层 group transform
    const s1 = makeSnapshot(1, { animated: true, tx: 15 });
    const p1 = executor.prepare(snapshotMessage(s1), {});
    p1.commit();
    expect(host.querySelector('[data-retikz-id="child"]')).toBe(rectElement);
    expect(host.querySelector('[data-retikz-id="grp"]')?.getAttribute('transform')).toBe('translate(15 0)');
    expect(host.querySelector('[data-retikz-animation-owner="grp"]')).not.toBeNull();
    assertMatchesFullRender(s1);
    p1.rollback();
    p1.dispose();
    const rolledBackGroup = host.querySelector('[data-retikz-id="grp"]');
    expect(rolledBackGroup?.getAttribute('transform')).toBe('translate(5 0)');
    expect(rolledBackGroup?.getAttribute('class')).toBeNull();
    expect(host.querySelector('[data-retikz-animation-owner="grp"]')).toBeNull();
    expect(rectElement?.parentElement).toBe(rolledBackGroup);
    assertMatchesFullRender(s0);

    // 正式提交 0 -> 1，再验证 1 -> 1 仅改内层 group transform，最后 1 -> 0 移除包装层
    const p1Commit = executor.prepare(snapshotMessage(s1), {});
    p1Commit.commit();
    p1Commit.dispose();
    assertMatchesFullRender(s1);

    const s2 = makeSnapshot(2, { animated: true, tx: 25 });
    const p2 = executor.prepare(snapshotMessage(s2), {});
    p2.commit();
    p2.dispose();
    expect(host.querySelector('[data-retikz-id="grp"]')?.getAttribute('transform')).toBe('translate(25 0)');
    expect(host.querySelector('[data-retikz-id="child"]')).toBe(rectElement);
    assertMatchesFullRender(s2);

    const s3 = makeSnapshot(3, { animated: false, tx: 35 });
    const p3 = executor.prepare(snapshotMessage(s3), {});
    p3.commit();
    p3.dispose();
    expect(host.querySelector('[data-retikz-animation-owner="grp"]')).toBeNull();
    expect(host.querySelector('[data-retikz-id="grp"]')?.getAttribute('transform')).toBe('translate(35 0)');
    expect(host.querySelector('[data-retikz-id="child"]')).toBe(rectElement);
    assertMatchesFullRender(s3);

    executor.dispose();
  });

  it('W-01：直接构造含零宽高退化镜头帧的 Scene 在 SVG runtime 挂载与截帧均不抛异常', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['r']);
    const snap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [
          {
            property: 'viewBox',
            duration: 300,
            keyframes: [
              { at: 0, value: [0, 0, 0, 100] },
              { at: 1, value: [0, 0, 50, 50] },
            ],
          },
        ],
        primitives: [{ type: 'rect', id: 'r', x: 0, y: 0, width: 10, height: 10, fill: '#f00' }],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'r' },
      ],
    };

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'w01' },
    });
    const executor = getRendererExecutor(renderer)!;
    const p0 = executor.prepare(snapshotMessage(snap), {}, 'create');
    expect(() => p0.commit()).not.toThrow();
    p0.dispose();
    expect(host.querySelector('[data-retikz-id="r"]')).not.toBeNull();

    const pSnap = executor.prepare(snapshotMessage({ ...snap, revision: 1 }), { animation: { snapshotAt: 150 } });
    expect(() => pSnap.commit()).not.toThrow();
    pSnap.dispose();

    executor.dispose();
  });

  it('L-02：嵌套 group 跨父级移动回滚时恢复原父级中的精确兄弟顺序', () => {
    const root = createSceneIdentity(['root']);
    const groupB = createSceneIdentity(['group-b']);
    const groupA = createSceneIdentity(['group-a']);
    const itemX = createSceneIdentity(['item-x']);
    const itemY = createSceneIdentity(['item-y']);
    const rectX: ScenePrimitive = { type: 'rect', id: 'x', x: 0, y: 0, width: 5, height: 5, fill: '#f00' };
    const rectY: ScenePrimitive = { type: 'rect', id: 'y', x: 10, y: 0, width: 5, height: 5, fill: '#00f' };

    const s0: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'group', id: 'b', children: [] },
          { type: 'group', id: 'a', children: [rectX, rectY] },
        ],
      },
      topology: [
        { identity: groupB, semanticOwner: groupB, parent: root, primitivePath: ['primitives', 0], publicId: 'b' },
        { identity: groupA, semanticOwner: groupA, parent: root, primitivePath: ['primitives', 1], publicId: 'a' },
        {
          identity: itemX,
          semanticOwner: itemX,
          parent: groupA,
          primitivePath: ['primitives', 1, 'children', 0],
          publicId: 'x',
        },
        {
          identity: itemY,
          semanticOwner: itemY,
          parent: groupA,
          primitivePath: ['primitives', 1, 'children', 1],
          publicId: 'y',
        },
      ],
    };

    const s1: SceneRuntimeSnapshot = {
      revision: 1,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 100, height: 100 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'group', id: 'b', children: [rectX] },
          { type: 'group', id: 'a', children: [rectY] },
        ],
      },
      topology: [
        { identity: groupB, semanticOwner: groupB, parent: root, primitivePath: ['primitives', 0], publicId: 'b' },
        {
          identity: itemX,
          semanticOwner: itemX,
          parent: groupB,
          primitivePath: ['primitives', 0, 'children', 0],
          publicId: 'x',
        },
        { identity: groupA, semanticOwner: groupA, parent: root, primitivePath: ['primitives', 1], publicId: 'a' },
        {
          identity: itemY,
          semanticOwner: itemY,
          parent: groupA,
          primitivePath: ['primitives', 1, 'children', 0],
          publicId: 'y',
        },
      ],
    };

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const renderer = createBuiltinRenderer({
      backend: 'svg',
      host,
      immutableOptions: { backend: 'svg', idPrefix: 'l02' },
    });
    const executor = getRendererExecutor(renderer)!;
    const p0 = executor.prepare(snapshotMessage(s0), {}, 'create');
    p0.commit();
    p0.dispose();

    const p1 = executor.prepare(snapshotMessage(s1), {});
    p1.commit();
    expect(
      Array.from(host.querySelector('[data-retikz-id="b"]')!.children).map(el => el.getAttribute('data-retikz-id')),
    ).toEqual(['x']);
    p1.rollback();
    p1.dispose();

    expect(
      Array.from(host.querySelector('[data-retikz-id="a"]')!.children).map(el => el.getAttribute('data-retikz-id')),
    ).toEqual(['x', 'y']);
    executor.dispose();
  });

  it('真实 SSR 字符串解析后的 DOM 可直接 adopt（含 defaultFontFamily），单行与多行文本及空分组增量更新保持 DOM 引用', () => {
    const viewBox = { x: 0, y: 0, width: 160, height: 100 };
    const baseIr: IRScene = {
      version: 1,
      type: 'scene',
      viewBox,
      children: [
        { type: 'scope', id: 'empty-scope', children: [] },
        {
          type: 'node',
          id: 'label',
          position: [40, 40],
          text: 'One',
          font: { family: 'Inter, sans-serif' },
        },
      ],
    };
    const multiLineIr: IRScene = {
      version: 1,
      type: 'scene',
      viewBox,
      children: [
        {
          type: 'scope',
          id: 'empty-scope',
          transforms: [{ kind: 'translate', x: 5, y: 0 }],
          children: [{ type: 'node', id: 'added', position: [10, 10], text: 'Added' }],
        },
        {
          type: 'node',
          id: 'label',
          position: [40, 40],
          text: [{ text: 'Line 1' }, { text: 'Line 2' }],
          font: { family: 'Inter, sans-serif' },
        },
      ],
    };

    // 1. 真实 SSR 字符串（带 defaultFontFamily）解析成 DOM，hydratable 保留匹配根字体的文本 font-family 且 adopt 不重建节点
    const seed = createCorePair(baseIr, multiLineIr);
    const ssrMarkup = renderToSvgString(seed.current.scene, {
      idPrefix: 'builtin-test',
      defaultFontFamily: 'Inter, sans-serif',
    });
    const wrapper = document.createElement('div');
    wrapper.innerHTML = ssrMarkup;
    const host = wrapper.firstElementChild as SVGSVGElement;
    const seededScope = host.querySelector('[data-retikz-id="empty-scope"]');
    const seededText = host.querySelector('text');
    expect(seededScope?.tagName.toLowerCase()).toBe('g');
    expect(seededText?.textContent).toBe('One');
    expect(seededText?.querySelector('tspan')).toBeNull();
    expect(seededText?.getAttribute('font-family')).toBe('Inter, sans-serif');

    const { session } = createSession('svg', host, { ir: baseIr, mountMode: 'adopt' });
    expect(host.querySelector('[data-retikz-id="empty-scope"]')).toBe(seededScope);
    expect(host.querySelector('text')).toBe(seededText);
    expect(seededText?.getAttribute('font-family')).toBe('Inter, sans-serif');

    // 2. 增量更新：单行文本 -> 多行文本，空 <g> 动态获得 transform 与子节点，复用同一 DOM 引用
    session.replace(multiLineIr);
    expect(host.querySelector('[data-retikz-id="empty-scope"]')).toBe(seededScope);
    expect(seededScope?.getAttribute('transform')).toBe('translate(5 0)');
    expect(host.querySelector('[data-retikz-id="added"]')).not.toBeNull();
    expect(Array.from(host.querySelectorAll('text')).includes(seededText!)).toBe(true);
    expect(Array.from(seededText!.querySelectorAll('tspan')).map(el => el.textContent)).toEqual(['Line 1', 'Line 2']);

    // 3. 多行文本 -> 回单行文本，保持同一 <text> 引用且清空 <tspan>
    session.replace(baseIr);
    expect(host.querySelector('text')).toBe(seededText);
    expect(seededText!.querySelectorAll('tspan')).toHaveLength(0);
    expect(seededText!.textContent).toBe('One');
    session.dispose();
  });
});
