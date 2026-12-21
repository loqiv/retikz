---
name: retikz-layout
description: Arrange Retikz scene children in rows, wrapping groups, grids, layers or aligned multi-slot lists. Use for automatic spacing, panel alignment and badges (排版、换行、网格、叠放、对齐).
---

Use Core for geometry on a shared scale. For automatic arrangement, pick one recipe below. The CLI registers all four containers.

## Place a group

Preserve label text before measuring it. Use a UTF-8 generator file. In Windows PowerShell, set `$OutputEncoding = [System.Text.UTF8Encoding]::new($false)` **before** piping any script to Node. Otherwise non-ASCII labels can become `?`, changing their widths.

Put a container in `scene.children` or `scope.children`. Its origin is the top left. `viewBox` frames the scene. Use local coordinates for each measured child. These ESM helpers produce plain JSON objects.

```js
const fixed = value => ({ kind: 'fixed', value });
const at = (x, y, children) => ({ type: 'scope', transforms: [{ kind: 'translate', x, y }], children });
const group = (type, children, options) => ({ namespace: 'layout', type, children, ...options });
```

- **Flex** for measured or wrapping rows. `group('flex', nodes.map(child => ({kind:'flex',child})), {size:{x:fixed(w),y:fixed(h)},gap,justifyContent:'center',alignItems:'center'})`. For wrapping, set `wrap:'wrap'` with finite width and use `alignContent:'start'` for packed lines. A label can be `{type:'node',position:[0,0],text,cornerRadius:12,layout:{padding:{x:12,y:0},minimumSize:{height:36}},style:{fill:'#def',stroke:'none'}}`. Let Flex measure the widths.
- **Grid** for cells and spans. Use `group('grid', items, {columns:[fixed(a),fixed(b)],rows:[fixed(c),fixed(d)],gap})`. An item is `{kind:'grid',child,row:{start:0},column:{start:0,span:2}}`. Starts are zero-based. Include gaps when sizing a spanning child. Group a panel's background and contents in one local scope.
- **Overlay** for layers. Use `group('overlay', items, {size:{x:fixed(w),y:fixed(h)}})`. Place `{kind:'overlay',child,placement:{kind:'positioned',at:{x,y},self:'center'},zIndex:1,sizeParticipation:'exclude'}` above the base. Overflow is visible by default.
- **Track** for aligned rows. Use `group('track', rows.map(slots => ({kind:'track',slots})), {size:{x:fixed(w)},gap,slotGap:12,tracks:[fixed(32),{kind:'fraction',factor:1},{size:{kind:'content',mode:'natural'},justify:'end'}]})`. Each row supplies an array of children. Use `null` for an empty slot. Plain text nodes can use `layout:{padding:0}`. Use a consistent font for aligned numbers.

Follow `retikz-core` to generate, render and inspect in one pass. For a bitmap viewer, add `-o preview.png --bg white` to the SVG render. Check `viewBox`, decoded text and relevant box edges in the SVG, then inspect the preview. Allow for coordinate rounding when comparing gaps. Fix visible errors and unmet requirements in the generator.

For nesting, put a container where the parent expects a child, not directly in the parent's item array. For example, `group('grid', [{kind:'grid',child:group('flex',items,{wrap:'wrap'})}], {columns:[fixed(330)]})` gives the row a finite width. A scene's `viewBox` alone does not allocate a slot.

See [placement](references/placement.md) for spacing precedence, distribution, baseline limits, implicit cells, alignment-only track overrides and error diagnosis. See the [nested example](examples/showcase.json) or [catalog](manifest.json) for working IR and component names. Query only a missing field, e.g. `retikz schema layout grid --path children.column --json`. Query a child's fields on its own component.

For JavaScript hosts, see [host integration](references/host.md) for registration, runtime guides and artifact capture.
