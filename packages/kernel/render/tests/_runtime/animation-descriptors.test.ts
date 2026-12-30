import type { ScenePrimitive, CanonicalAnimationTrack } from '@retikz/core';
import { createSceneIdentity } from '@retikz/reconciler';
import { expect, it } from 'vitest';

import type { SceneRuntimeSnapshot } from '../../src';
import { diffCommitAnimations } from '../../src/_runtime';
import { RenderSceneFrame } from '../../src/_runtime/frame';
import { prepareSceneContent } from '../../src/_shared';

it('共享 Pattern 的动画按使用处归属，资源更新和回滚不串用快照', () => {
  const track = (duration: number): CanonicalAnimationTrack => ({
    property: 'opacity',
    duration,
    keyframes: [
      { at: 0, value: 0 },
      { at: 1, value: 1 },
    ],
  });
  const root = createSceneIdentity(['root']);
  const groupIdentity = createSceneIdentity(['group']);
  const childIdentities = ['A', 'B'].map(id => createSceneIdentity([id]));
  const children: Array<ScenePrimitive> = ['A', 'B'].map(id => ({
    type: 'rect',
    id,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fill: { kind: 'resourceRef', id: 'tile' },
  }));
  const group: ScenePrimitive = { type: 'group', animations: [track(25)], children };
  const snapshot = (revision: number, duration: number): SceneRuntimeSnapshot => ({
    revision,
    root,
    scene: {
      layout: { x: 0, y: 0, width: 10, height: 10 },
      animations: [],
      primitives: [group],
      resources: {
        paints: [
          {
            kind: 'paint',
            id: 'tile',
            spec: { kind: 'pattern', shape: 'dots' },
            tile: {
              size: 10,
              motif: [
                {
                  type: 'rect',
                  id: 'local',
                  x: 0,
                  y: 0,
                  width: 1,
                  height: 1,
                  animations: [track(duration)],
                },
              ],
            },
          },
        ],
        clips: [],
      },
    },
    topology: [
      {
        identity: groupIdentity,
        semanticOwner: groupIdentity,
        parent: root,
        primitivePath: ['primitives', 0],
      },
      ...childIdentities.map((identity, index) => ({
        identity,
        semanticOwner: identity,
        parent: groupIdentity,
        primitivePath: ['primitives', 0, 'children', index],
      })),
    ],
  });
  const current = snapshot(0, 100);
  const next = snapshot(1, 200);
  const tracksOf = (primitive: ScenePrimitive, target: SceneRuntimeSnapshot) =>
    prepareSceneContent(target.scene).primitiveTracksMap.get(primitive) ?? [];
  expect(tracksOf(group, current)).toEqual([track(25)]);
  expect(children.map(child => tracksOf(child, current))).toEqual([[track(100)], [track(100)]]);
  const frame = new RenderSceneFrame();
  frame.prepare({ kind: 'snapshot', revision: 0, identities: current.topology, scene: current.scene }).commit();
  const message = {
    kind: 'patch' as const,
    baseRevision: 0,
    revision: 1,
    patches: [],
    root: { resources: next.scene.resources },
  };
  const candidate = frame.prepare(message);
  expect(diffCommitAnimations(current.scene, candidate.snapshot.scene, message, candidate).changes).toEqual(
    childIdentities.map(identity => ({ identity, removed: false })),
  );
  expect(children.map(child => tracksOf(child, next))).toEqual([[track(200)], [track(200)]]);
  candidate.commit();
  expect(children.map(child => tracksOf(child, frame.snapshot!))).toEqual([[track(200)], [track(200)]]);
  candidate.rollback();
  expect(children.map(child => tracksOf(child, frame.snapshot!))).toEqual([[track(100)], [track(100)]]);
});
