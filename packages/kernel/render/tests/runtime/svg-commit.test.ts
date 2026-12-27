// @vitest-environment jsdom
import type { ScenePrimitive, IRScene } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SceneRuntimeSnapshot } from '../../src';
import { RetikzRenderErrorCode } from '../../src/error';
import { renderToSvgString } from '../../src/svg';
import { createSvgRenderer } from '../../src/svg/runtime';
import {
  SVG_NAMESPACE,
  createCorePair,
  createSession,
  scene,
  snapshotMessage,
  updatePrimitive,
} from '../helpers/runtime-session';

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
  const executor = createSvgRenderer(host, { idPrefix: 'clear-resources' });
  const mount = executor.prepare(snapshotMessage(pair.current), {});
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
  const executor = createSvgRenderer(host, { idPrefix: 'resource-update' });
  const mount = executor.prepare(snapshotMessage(current), {});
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
    const executor = createSvgRenderer(host, { idPrefix: 'first' });
    const { current } = createCorePair(scene('red'), scene('blue'));
    const original = host.outerHTML;
    const mount = executor.prepare(snapshotMessage(current), {});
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

  it('SVG prepare 在 commit 前拒绝已缺失的 entity mutation target', () => {
    const pair = createCorePair(scene('#ef4444'), scene('#22c55e'));
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'svg-prepare-target' });

    const mount = executor.prepare(snapshotMessage(pair.current), {});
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
    const executor = createSvgRenderer(host, { idPrefix: 'duplicate-test' });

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
    const mount = executor.prepare(snapshotMessage(current), runtimeConfig);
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
    const executor = createSvgRenderer(host, { idPrefix: 'l01' });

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
    const p0 = executor.prepare(snapshotMessage(s0), {});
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
    const executor = createSvgRenderer(host, { idPrefix: 'w01' });
    const p0 = executor.prepare(snapshotMessage(snap), {});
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
    const executor = createSvgRenderer(host, { idPrefix: 'l02' });
    const p0 = executor.prepare(snapshotMessage(s0), {});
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

  it('SSR 字符串保留 hydratable 字体属性，单行与多行文本及空分组增量更新保持 DOM 引用', () => {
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

    // 1. 真实 SSR 字符串（带 defaultFontFamily）在 hydratable 模式下保留匹配根字体的文本 font-family
    const seed = createCorePair(baseIr, multiLineIr);
    const ssrMarkup = renderToSvgString(seed.current.scene, {
      idPrefix: 'builtin-test',
      defaultFontFamily: 'Inter, sans-serif',
    });
    const wrapper = document.createElement('div');
    wrapper.innerHTML = ssrMarkup;
    const ssrHost = wrapper.firstElementChild as SVGSVGElement;
    expect(ssrHost.querySelector('[data-retikz-id="empty-scope"]')?.tagName.toLowerCase()).toBe('g');
    const ssrText = ssrHost.querySelector('text');
    expect(ssrText?.textContent).toBe('One');
    expect(ssrText?.querySelector('tspan')).toBeNull();
    expect(ssrText?.getAttribute('font-family')).toBe('Inter, sans-serif');

    // 2. 运行时宿主挂载后，增量更新（单行 <-> 多行、空 <g> 动态获得 transform 与子节点）复用同一 DOM 引用
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const { session } = createSession('svg', host, { ir: baseIr });
    const mountedScope = host.querySelector('[data-retikz-id="empty-scope"]');
    const mountedText = host.querySelector('text');
    expect(mountedText?.getAttribute('font-family')).toBe('Inter, sans-serif');

    session.replace(multiLineIr);
    expect(host.querySelector('[data-retikz-id="empty-scope"]')).toBe(mountedScope);
    expect(mountedScope?.getAttribute('transform')).toBe('translate(5 0)');
    expect(host.querySelector('[data-retikz-id="added"]')).not.toBeNull();
    expect(Array.from(host.querySelectorAll('text')).includes(mountedText!)).toBe(true);
    expect(Array.from(mountedText!.querySelectorAll('tspan')).map(el => el.textContent)).toEqual(['Line 1', 'Line 2']);

    // 3. 多行文本 -> 回单行文本，保持同一 <text> 引用且清空 <tspan>
    session.replace(baseIr);
    expect(host.querySelector('text')).toBe(mountedText);
    expect(mountedText!.querySelectorAll('tspan')).toHaveLength(0);
    expect(mountedText!.textContent).toBe('One');
    session.dispose();
  });

  it('SVG 显示尺寸随配置与布局原子提交，失败回滚恢复旧尺寸', () => {
    const sizedIr: IRScene = {
      version: 1,
      type: 'scene',
      viewBox: { x: 0, y: 0, width: 200, height: 100 },
      children: [{ type: 'node', id: 'box', position: [50, 50], text: 'Box' }],
    };
    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'svg-size' });
    const { current } = createCorePair(sizedIr, sizedIr);

    const mount = executor.prepare(snapshotMessage(current), { width: 400 });
    mount.commit();
    mount.dispose();
    expect(host.getAttribute('width')).toBe('400');
    expect(host.getAttribute('height')).toBe('200');

    const resize = executor.prepare(
      { kind: 'patch', baseRevision: current.revision, revision: current.revision + 1, patches: [] },
      { width: 300, height: 120 },
    );
    resize.commit();
    expect(host.getAttribute('width')).toBe('300');
    expect(host.getAttribute('height')).toBe('120');
    resize.rollback();
    expect(host.getAttribute('width')).toBe('400');
    expect(host.getAttribute('height')).toBe('200');
    resize.dispose();
    executor.dispose();
  });

  it('SSR 非空宿主首挂复用全部已有 SSR DOM 节点（含图元、分组与变换动画包装层），且 rollback 恢复原 SSR DOM', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['box']);
    const groupId = createSceneIdentity(['grp']);
    const childId = createSceneIdentity(['child']);
    const ssrSnap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 120, height: 80 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [
          { type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' },
          {
            type: 'group',
            id: 'grp',
            animations: [transformTrack],
            children: [{ type: 'rect', id: 'child', x: 30, y: 0, width: 15, height: 15, fill: '#3b82f6' }],
          },
        ],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
        { identity: groupId, semanticOwner: groupId, parent: root, primitivePath: ['primitives', 1], publicId: 'grp' },
        {
          identity: childId,
          semanticOwner: childId,
          parent: groupId,
          primitivePath: ['primitives', 1, 'children', 0],
          publicId: 'child',
        },
      ],
    };

    const container = document.createElement('div');
    container.innerHTML = renderToSvgString(ssrSnap.scene, { idPrefix: 'ssr-reuse' });
    const host = container.firstElementChild as SVGSVGElement;
    const ssrStyle = host.querySelector('style')!;
    const ssrBox = host.querySelector('[data-retikz-id="box"]')!;
    const ssrWrapper = host.querySelector('[data-retikz-animation-owner="grp"]')!;
    const ssrGroup = host.querySelector('[data-retikz-id="grp"]')!;
    const ssrChild = host.querySelector('[data-retikz-id="child"]')!;
    const originalMarkup = host.innerHTML;

    const executor = createSvgRenderer(host, { idPrefix: 'ssr-reuse' });
    const prepared = executor.prepare(snapshotMessage(ssrSnap), {});
    prepared.commit();

    expect(host.querySelector('style')).toBe(ssrStyle);
    expect(host.querySelector('[data-retikz-id="box"]')).toBe(ssrBox);
    expect(host.querySelector('[data-retikz-animation-owner="grp"]')).toBe(ssrWrapper);
    expect(host.querySelector('[data-retikz-id="grp"]')).toBe(ssrGroup);
    expect(host.querySelector('[data-retikz-id="child"]')).toBe(ssrChild);

    prepared.rollback();
    prepared.dispose();
    expect(host.innerHTML).toBe(originalMarkup);
    expect(host.querySelector('[data-retikz-id="box"]')).toBe(ssrBox);
    expect(host.querySelector('[data-retikz-id="child"]')).toBe(ssrChild);

    executor.dispose();
  });

  it('简单场景增量补丁引入悬挂 fill/stroke resourceRef 时回退全量校验并抛出 SceneTopologyInvalid', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['box']);
    const baseSnap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 60, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' }],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    };

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'res-ref' });
    const mount = executor.prepare(snapshotMessage(baseSnap), {});
    mount.commit();
    mount.dispose();

    const invalidPrimitive: ScenePrimitive = {
      type: 'rect',
      id: 'box',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      fill: { kind: 'resourceRef', id: 'missing-paint' },
    };

    expect(() =>
      executor.prepare(
        {
          kind: 'patch',
          baseRevision: 0,
          revision: 1,
          patches: [updatePrimitive(rectId, rectId, invalidPrimitive)],
        },
        {},
      ),
    ).toThrow(expect.objectContaining({ code: RetikzRenderErrorCode.SceneTopologyInvalid }));

    executor.dispose();
  });

  it('同批先 remove 再 insert 同身份/同 ID 图元时注销旧离屏节点索引，回滚恢复旧节点', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['box']);
    const baseSnap: SceneRuntimeSnapshot = {
      revision: 0,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 60, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' }],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    };

    const clickedElements: Array<Element | null> = [];
    const config = {
      handlerContributions: [
        {
          registration: 0,
          handlers: {
            box: {
              click: (_event: Event, context: { element: Element | null }) => {
                clickedElements.push(context.element);
              },
            },
          },
        },
      ],
    };

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'same-batch-replace' });
    const mount = executor.prepare(snapshotMessage(baseSnap), config);
    mount.commit();
    mount.dispose();

    const oldRect = host.querySelector('[data-retikz-id="box"]');
    expect(oldRect).not.toBeNull();

    const replacement: ScenePrimitive = {
      type: 'rect',
      id: 'box',
      x: 10,
      y: 5,
      width: 25,
      height: 15,
      fill: '#22c55e',
    };
    const batch = executor.prepare(
      {
        kind: 'patch',
        baseRevision: 0,
        revision: 1,
        patches: [
          { kind: 'remove', identity: rectId },
          {
            kind: 'insert',
            parent: root,
            subtree: { primitive: replacement, identities: [{ identity: rectId, semanticOwner: rectId }] },
          },
        ],
      },
      config,
    );
    batch.commit();

    const newRect = host.querySelector('[data-retikz-id="box"]');
    expect(newRect).not.toBeNull();
    expect(newRect).not.toBe(oldRect);

    // 新节点点击命中新元素；已移除的旧节点虽非挂载节点，点击时若索引未清会导致误判或 context.element 指向旧元素
    newRect!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clickedElements).toEqual([newRect]);

    // 即使直接对 host 派发目标指向旧离屏节点的合成事件，也不应再匹配为有效 target
    const staleEvent = new MouseEvent('click');
    Object.defineProperty(staleEvent, 'target', { value: oldRect });
    host.dispatchEvent(staleEvent);
    expect(clickedElements).toEqual([newRect]);

    // 回滚后应恢复原始 DOM 节点与索引
    batch.rollback();
    batch.dispose();
    expect(host.querySelector('[data-retikz-id="box"]')).toBe(oldRect);
    oldRect!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clickedElements).toEqual([newRect, oldRect]);

    executor.dispose();
  });

  it('SVG 真实宿主下过期事务 commit 基线失败后 rollback 不破坏后提交的 DOM 与快照', () => {
    const root = createSceneIdentity(['root']);
    const rectId = createSceneIdentity(['box']);
    const makeSnap = (revision: number, fill: string): SceneRuntimeSnapshot => ({
      revision,
      root,
      scene: {
        layout: { x: 0, y: 0, width: 40, height: 40 },
        resources: { paints: [], clips: [] },
        animations: [],
        primitives: [{ type: 'rect', id: 'box', x: 0, y: 0, width: 20, height: 20, fill }],
      },
      topology: [
        { identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0], publicId: 'box' },
      ],
    });

    const host = document.createElementNS(SVG_NAMESPACE, 'svg');
    const executor = createSvgRenderer(host, { idPrefix: 'svg-stale-rollback' });
    const mount = executor.prepare(snapshotMessage(makeSnap(0, '#111111')), {});
    mount.commit();
    mount.dispose();

    const txA = executor.prepare(snapshotMessage(makeSnap(1, '#222222')), {});
    const txB = executor.prepare(snapshotMessage(makeSnap(1, '#333333')), {});

    txA.commit();
    txA.dispose();
    expect(executor.read().snapshot.revision).toBe(1);
    expect(host.querySelector('[data-retikz-id="box"]')?.getAttribute('fill')).toBe('#222222');

    expect(() => txB.commit()).toThrowError(
      expect.objectContaining({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch }),
    );
    txB.rollback();
    txB.dispose();

    expect(executor.read().snapshot.revision).toBe(1);
    expect(host.querySelector('[data-retikz-id="box"]')?.getAttribute('fill')).toBe('#222222');

    executor.dispose();
  });
});
