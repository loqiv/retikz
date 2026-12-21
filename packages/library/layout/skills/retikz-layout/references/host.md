# Layout host integration

Import from `@retikz/layout`. Factories add the namespace and type. Register every container used, including nested ones, through `composites` or the corresponding dependency providers.

| Factory               | Definition                | Provider                |
| --------------------- | ------------------------- | ----------------------- |
| `createFlexLayout`    | `flexLayoutDefinition`    | `flexLayoutProvider`    |
| `createGridLayout`    | `gridLayoutDefinition`    | `gridLayoutProvider`    |
| `createOverlayLayout` | `overlayLayoutDefinition` | `overlayLayoutProvider` |
| `createTrackLayout`   | `trackLayoutDefinition`   | `trackLayoutProvider`   |

Import `layoutGuides` from `@retikz/layout` and bind `input: { guides: layoutGuides }` to one instance (default scope `self`), or pass a drawing function with `scope:"subtree"` to include nested containers. The binding path points into the same scene passed to `mount`. Guides and artifact capture are runtime options, not CLI flags or scene JSON.

```js
import { createCompositeInputBindings } from '@retikz/core';
import { createLayoutGuides, createGridLayout, gridLayoutDefinition } from '@retikz/layout';
import { SceneReconciler } from '@retikz/reconciler';

const grid = createGridLayout({
  columns: [{ kind: 'fixed', value: 80 }],
  rows: [{ kind: 'fixed', value: 32 }],
  children: [{ kind: 'grid', child: { type: 'scope', children: [] } }],
});
const scene = { type: 'scene', version: 1, children: [grid] };
const draw = createLayoutGuides({ defaultVisible: false, layers: { tracks: true, slots: true } });
const compositeInputs = createCompositeInputBindings(scene, [
  { path: ['children', 0], input: { guides: { draw, scope: 'subtree' } } },
]);
const host = new SceneReconciler(
  { composites: [gridLayoutDefinition], compositeInputs },
  { shouldCaptureArtifacts: true },
);
try {
  const { artifacts } = host.mount(scene).compilation.result;
  console.log(artifacts);
} finally {
  host.dispose();
}
```

`createLayoutGuides` accepts switches or `{color}` for `padding`, `margin`, `gap`, `distributed`, `tracks`, `lines`, `bounds`, `slots` and `position`. For custom host composition, use `resolveLayoutContainerBox`, `calculateLayoutAxisSize` and `contentRectOf` for boxes, `compensatedLayoutSum` for lengths, `exactLayoutProposal` and `intrinsicLayoutProposal` for measurement, `calculateFlexLayout` and `calculateGridLayout` with a layout context, and `positionedLayoutSlotOf` and `layoutItemPlacementsKey` for placements.
