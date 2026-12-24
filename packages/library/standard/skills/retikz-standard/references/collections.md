# Collections

Use [part and at](../SKILL.md) once per structure. For a collection's top left use `position:[x,y]` directly, even for upward growth. It includes index labels but excludes external arrows. Do not substitute `selfAnchor:'top-left'`: content bounds can omit cell padding. Never position individual cells.

## Choose one input

- Display text: use strings even for digits, e.g. `items:['A','B']`, matrix `items:[['1','2'],['3','4']]` (equal row lengths), or map `entries:[{key:'ID',value:'a'}]` for ordered or repeated keys.
- JSON: pass each property directly to `data`. Preserve types and quoted strings. Nested arrays and objects expand automatically; use `dataExpand:false` for text or `['map']` or `['array']` for selective expansion.
- Empty structure: `skeleton` with count or labels, keys for maps, rows and columns for matrices.

```js
// Share a legible cell across structures; let content determine its size.
const style = { stroke: '#64748b', strokeWidth: 1, fill: '#e0efff', opacity: { fill: 1 }, font: { size: 16 } };
const defaultCell = { layout: { padding: 12 }, style };
part('array', { data: [14, 6], index: { start: 1 }, defaultCell });
part('map', {
  data: { name: 'Ada', scores: [9, 8] },
  defaultCell: { key: defaultCell, value: { ...defaultCell, style: { ...style, fill: '#fff' } } },
});
part('matrix', {
  defaultCell,
  data: [
    [4, 5],
    [2, 3],
  ],
  index: { row: { labels: ['u', 'v'] }, column: { start: 0 } },
});
part('queue', { data: [7, 8], defaultCell, arrow: true, layout: { direction: 'right' } });
part('stack', { data: [1, 2], defaultCell, arrow: true, layout: { direction: 'up' } });
```

Queue direction runs from the front (output) to the back (input), **opposite** to flow. With `direction:'right'` the first item is leftmost and both arrows point left. Stack order is bottom to top, both arrows at the open end. Directions: up, down, left, right. Use `arrow:{output:true}` for one arrow; `layout.reverseArrows:true` swaps stack arrow sides. Rails use `border` or false. Padding is top-level (default 8), gap is under layout (8); allow 32 units plus stroke clearance past arrow ends.

Use the same cell defaults with `items` or `entries`. For equal sizes use cell `layout:{width:58,height:32,padding:0}` (map: set key/value separately). Keep gaps between borderless cells. Override exceptions with `{content:'ok',style:{...style,fill:'#164',textColor:'#fff'}}`; content can be a child. Default fill opacity is 14% (map keys 40%). Array direction: row or column. Index labels accept `position:'after'`; use cell IDs or a parent ID with `cellIdMode:'index'` for references, not labels.

## Branches

```js
part('tree', { root: { content: 'A', children: ['B', { content: 'C', children: [null, 'D'] }] } });
part('chain', {
  defaultCell: { layout: { width: 44, height: 36, padding: 0 }, style },
  items: ['In', { kind: 'parallel', branches: [{ items: ['a', 'b'] }, { items: ['c'] }] }, 'Out'],
  defaultConnection: { route: 'auto', path: { arrow: { end: { shape: 'stealth' } } } },
});
```

Tree: null reserves a slot. Use `layout:{direction:'down',levelGap:36,siblingGap:20}`. For short labels use `defaultNode:{shape:'circle',layout:{minimumSize:40,padding:0},style}` with the shared style above. Set `defaultConnection:{route:'straight',path:{style:{stroke:'#456',strokeWidth:1}}}` for straight edges or override a child's node and incoming connection (false hides it; none on root).

Chain computes all edges. Use `'straight'` for direct arrows or `'auto'` for shared trunks. Branches can nest. A configured step needs `kind:'cell'`. Use `layout:{direction:'right',gap:32,branchGap:24,spacing:'independent',justify:'center'}` to center shorter branches. Use `spacing:'steps'` for shared tracks, down for vertical flow, `branchAlign:{branch:0}` for a baseline. [Scene](../examples/collections.json)
