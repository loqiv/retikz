# Collections

Use [part and at](../SKILL.md) once per structure. For a collection's top left use `position:[x,y]` directly, even for upward growth. It includes index labels but excludes external arrows. Do not substitute `selfAnchor:'top-left'`: content bounds can omit cell padding. Never position individual cells.

## JSON values

```js
part('array', { data: [14, 6], index: { start: 1 } });
part('map', { data: { name: 'Ada', scores: [9, 8] } });
part('matrix', {
  data: [
    [4, 5],
    [2, 3],
  ],
  index: { row: { labels: ['u', 'v'] }, column: { start: 0 } },
});
part('queue', { data: [7, 8], arrow: true, layout: { direction: 'right' } });
part('stack', { data: [1, 2], arrow: true, layout: { direction: 'up' } });
```

For JSON input, pass each source property directly to `data`, e.g. `part('map',{data:record})`. Use **one source**. Keep the original JSON, including quoted strings, unless different display text is requested. `data` expands nested arrays and objects. Use `dataExpand:false` for text or `['map']` or `['array']` for selective expansion. For unquoted labels use `items:['a','b']` instead; matrix rows must have equal lengths. Map uses `entries:[{key:'ID',value:'a'}]` for display strings or repeating keys. For empty diagrams use `skeleton` with count or labels, keys for maps, rows and columns for matrices.

Queue direction runs from the front (output) to the back (input), **opposite** to flow. With `direction:'right'` the first item is leftmost and both arrows point left. Stack order is bottom to top, both arrows at the open end. Directions: up, down, left, right. Use `arrow:{output:true}` for one arrow; `layout.reverseArrows:true` swaps stack arrow sides. Rails use `border` or false. Padding is top-level (default 8), gap is under layout (8); allow 32 units plus stroke clearance past arrow ends.

Keep gaps between borderless cells. For uniform cells use `defaultCell:{layout:{width:58,height:32,padding:0},style:{font:{size:16},textColor:'#123',stroke:'#789',strokeWidth:1}}`. Cell style belongs here, not on the collection. Map uses `defaultCell:{key:{layout:{width:70}},value:{layout:{width:90}}}`. Override only exceptions with `{content:'ok',style:{fill:'#164',opacity:{fill:1},textColor:'#fff'}}`. Content may be a child. Default fill opacity is 14% (map keys 40%). Array layout direction is row or column. Index labels can use `position:'after'`; display labels are not IDs. For stable references use distinct cell IDs or a parent ID with `cellIdMode:'index'`.

## Branches

```js
part('tree', { root: { content: 'A', children: ['B', { content: 'C', children: [null, 'D'] }] } });
part('chain', {
  items: ['In', { kind: 'parallel', branches: [{ items: ['a', 'b'] }, { items: ['c'] }] }, 'Out'],
  defaultConnection: { route: 'auto', path: { arrow: { end: { shape: 'stealth' } } } },
});
```

Tree: null reserves a slot. Use `layout:{direction:'down',levelGap:36,siblingGap:20}`. For equal circles set `defaultNode:{shape:'circle',layout:{minimumSize:40,padding:0}}`. Use `defaultConnection:{route:'straight',path:{style:{stroke:'#456',strokeWidth:1}}}` for straight edges, or a child's node and incoming connection (false hides it; none on root).

Chain: the example computes all edges. Set route to `'straight'` for separate direct arrows or keep `'auto'` for shared trunks. Branches can nest. A configured step needs `kind:'cell'`. Use `layout:{direction:'right',gap:32,branchGap:24,spacing:'independent',justify:'center'}` to center shorter branches. Use `spacing:'steps'` for shared tracks, down for vertical flow, `branchAlign:{branch:0}` for a baseline. For uniform cells set `defaultCell:{layout:{width:44,height:36,padding:0}}`. [Scene](../examples/collections.json)
