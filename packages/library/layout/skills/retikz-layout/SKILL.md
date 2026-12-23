---
name: retikz-layout
description: Arrange Retikz scene children in rows, wrapping groups, grids, layers or aligned multi-slot lists. Use for automatic spacing, panel alignment and badges (排版、换行、网格、叠放、对齐).
---

For automatic placement, pick one recipe below and render it first. The CLI registers all four containers. Ordinary labels, panels, gaps and alignment need no other guide. Use Core for geometry on a shared scale.

## Place a group

Preserve label text before measuring it. Use a UTF-8 generator file. In Windows PowerShell, set `$OutputEncoding = [System.Text.UTF8Encoding]::new($false)` **before** piping any script to Node. Otherwise non-ASCII labels can become `?`, changing their widths.

Put a container in `scene.children`. Origin: top left. Set `size` for available space; `viewBox` only frames the scene. Use `padding` on the container and `gap:8` or `gap:{row:8,column:12}` between items (except Overlay). Keep child positions local.

```js
const fixed = value => ({ kind: 'fixed', value });
const group = (type, children, options) => ({ namespace: 'layout', type, children, ...options });
const label = text => ({
  type: 'node',
  position: [0, 0],
  text,
  layout: { padding: 0 },
  style: { font: { family: 'Arial', size: 16 }, textColor: '#123', stroke: 'none', fill: 'none' },
});
```

- **Flex** for measured or wrapping rows. `group('flex', nodes.map(child => ({kind:'flex',child})), {size:{x:fixed(w),y:fixed(h)},gap,justifyContent:'center',alignItems:'center'})`. For wrapping, set `wrap:'wrap'` with finite width and use `alignContent:'start'` for packed lines. A label can be `{type:'node',position:[0,0],text,cornerRadius:12,layout:{padding:{x:12,y:0},minimumSize:{height:36}},style:{fill:'#def',stroke:'none'}}`. Let Flex measure the widths.
- **Grid** for cells and spans. Use `group('grid', items, {columns:[fixed(a),fixed(b)],rows:[fixed(c),fixed(d)],gap})`. An item is `{kind:'grid',child,row:{start:0},column:{start:0,span:2}}`. Starts are zero-based. Include gaps when sizing a spanning child. Group a panel's background and contents in one local scope.
- **Overlay** for layers. Use `group('overlay', items, {size:{x:fixed(w),y:fixed(h)}})`. Center by default. Inset a badge from the top right with `{kind:'overlay',child,justifySelf:'end',alignSelf:'start',offset:{x:-6,y:6},zIndex:1}`. Use start / center / end per axis. For a centered title on a full panel, set text and fill on that same node. Use `layout:{padding:{x:8,y:4}}` on a badge so its width follows the text.
- **Track** for aligned rows. Use `group('track', rows.map(slots => ({kind:'track',slots})), {size:{x:fixed(w)},gap,slotGap:12,alignItems:'first-baseline',tracks:[{justify:'start'},{size:{kind:'fraction',factor:1},justify:'start'},{size:{kind:'content',mode:'natural'},justify:'end'}]})`. Each row supplies an array of children. Use `null` for an empty slot. The first slot defaults to the widest content across rows. To center the group vertically add `size.y` with a fixed height and `alignContent:'center'`. Baseline alignment shares a text baseline within each row, even with mixed fonts.

Set node `layout.minimumSize:{width,height}` for a fixed panel and `style.fill` to paint it. Track columns can use `{size:{kind:'content',mode:'natural'},justify:'start'}` to size to the widest value. For SVG checks, measure the painted box, not text baselines or invisible label rects. Subpixel differences from rounded transforms are normal. Correct the generator, never rebuild the SVG from measured positions.

For nesting, put a container where the parent expects a child, not directly in the parent's item array. For example, `group('grid', [{kind:'grid',child:group('flex',items,{wrap:'wrap'})}], {columns:[fixed(330)]})` gives the row a finite width. A scene's `viewBox` alone does not allocate a slot.

Only for advanced constraints or errors: [placement](references/placement.md) covers distribution, baselines, implicit cells and track overrides. [Nested example](examples/showcase.json) · [Catalog](manifest.json). Query only missing fields on their owner, e.g. `retikz schema layout grid --path children.column --json`.

For JavaScript hosts, see [host integration](references/host.md) for registration, runtime guides and artifact capture.
