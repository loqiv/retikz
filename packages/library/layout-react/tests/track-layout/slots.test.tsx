import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
  layoutGuides,
} from '@retikz/layout';
import {
  FlexLayout,
  FlexLayoutItem,
  GridLayout,
  GridLayoutItem,
  TrackLayout,
  TrackLayoutItem,
  TrackLayoutSlot,
} from '@retikz/layout-react';
import { flexLayout, gridLayout, trackLayout } from '@retikz/layout-vanilla';
import { Node, convertReactToInputScene } from '@retikz/react';
import { compileToScene, normalizeScene } from '@retikz/vanilla';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

describe('React TrackLayout 适配、槽位收集与 Vanilla 等价性', () => {
  it('直接子元素按序映射槽位，忽略直接 null/布尔占位，支持 TrackLayoutSlot 空槽、justify 与 ir，并与 Vanilla 等价', () => {
    const showHidden = Boolean(0);
    const irSlotNode = { type: 'node' as const, id: 'ir-slot', position: [0, 0] as [number, number], text: 'IR' };

    const rootSite = { source: 'track-root' };
    const nestedSite = { source: 'wrapped-grid' };
    const reactInput = convertReactToInputScene(
      <TrackLayout
        authoring={rootSite}
        size={{ x: { kind: LayoutAxisSizeKind.Fixed, value: 260 }, y: { kind: LayoutAxisSizeKind.Content } }}
        slotGap={8}
        guides={{ draw: layoutGuides, scope: 'subtree' }}
      >
        <>
          <TrackLayoutItem itemKey="row-0">
            {showHidden && <Node id="ignored" position={[0, 0]} />}
            {null}
            <TrackLayoutSlot />
            <FlexLayout>
              <FlexLayoutItem>
                <Node id="nested-flex" position={[0, 0]} text="A" />
              </FlexLayoutItem>
            </FlexLayout>
            <TrackLayoutSlot justify={LayoutAlignment.End}>
              <GridLayout authoring={nestedSite} columns={[{ kind: 'fixed', value: 40 }]}>
                <GridLayoutItem>
                  <Node id="nested-grid" position={[0, 0]} text="B" />
                </GridLayoutItem>
              </GridLayout>
            </TrackLayoutSlot>
            <TrackLayoutSlot ir={irSlotNode} />
          </TrackLayoutItem>
        </>
      </TrackLayout>,
    );

    const vanillaInput = {
      type: 'scene' as const,
      children: [
        trackLayout({
          size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 260 }, y: { kind: LayoutAxisSizeKind.Content } },
          slotGap: 8,
          guides: { draw: layoutGuides, scope: 'subtree' },
          children: [
            {
              key: 'row-0',
              slots: [
                null,
                flexLayout({
                  children: [
                    {
                      child: { type: 'node', id: 'nested-flex', position: [0, 0], text: 'A' },
                    },
                  ],
                }),
                {
                  child: gridLayout({
                    columns: [{ kind: 'fixed', value: 40 }],
                    children: [
                      {
                        child: { type: 'node', id: 'nested-grid', position: [0, 0], text: 'B' },
                      },
                    ],
                  }),
                  justify: LayoutAlignment.End,
                },
                irSlotNode,
              ],
            },
          ],
        }),
      ],
    };

    const normalized = normalizeScene(reactInput);
    expect(normalized.authoringSites.map(site => site.authoring)).toEqual([rootSite, nestedSite]);
    expect(normalized.ir).toEqual(normalizeScene(vanillaInput).ir);
    const reactCompiled = compileToScene(reactInput, { reconciler: { shouldCaptureArtifacts: true } });
    const vanillaCompiled = compileToScene(vanillaInput, { reconciler: { shouldCaptureArtifacts: true } });
    expect(reactCompiled.scene).toEqual(vanillaCompiled.scene);
    expect(reactCompiled.artifacts).toEqual(vanillaCompiled.artifacts);
    expect(JSON.stringify(reactCompiled.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(3);
  });

  it('非法直属子项、独立使用子组件、TrackLayoutSlot 同时传 children 与 ir 或全空槽均明确报错', () => {
    const assertAuthoringInvalid = (fn: () => unknown) => {
      try {
        fn();
        throw new Error('expected authoring error');
      } catch (error) {
        expect(error).toBeInstanceOf(RetikzLayoutError);
        expect((error as RetikzLayoutError).code).toBe(RetikzLayoutErrorCode.AuthoringInvalid);
      }
    };

    assertAuthoringInvalid(() =>
      convertReactToInputScene(
        <TrackLayout>
          <Node id="bad" position={[0, 0]} />
        </TrackLayout>,
      ),
    );
    assertAuthoringInvalid(() => TrackLayoutItem({ children: <Node id="a" position={[0, 0]} /> }));
    assertAuthoringInvalid(() => TrackLayoutSlot({}));
    assertAuthoringInvalid(() =>
      convertReactToInputScene(
        <TrackLayout>
          <TrackLayoutItem>
            {createElement(
              TrackLayoutSlot,
              { ir: { type: 'node', id: 'b', position: [0, 0] } },
              <Node id="a" position={[0, 0]} />,
            )}
          </TrackLayoutItem>
        </TrackLayout>,
      ),
    );
    assertAuthoringInvalid(() =>
      convertReactToInputScene(
        <TrackLayout>
          <TrackLayoutItem>
            <TrackLayoutSlot />
          </TrackLayoutItem>
        </TrackLayout>,
      ),
    );
    assertAuthoringInvalid(() =>
      convertReactToInputScene(
        <TrackLayout>
          <TrackLayoutItem>
            <TrackLayoutSlot>
              <Node id="a" position={[0, 0]} />
              <Node id="b" position={[0, 0]} />
            </TrackLayoutSlot>
          </TrackLayoutItem>
        </TrackLayout>,
      ),
    );
  });
});
