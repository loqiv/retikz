# Record cards

Map facts to [Standard parts](../SKILL.md). Set the width and let regions compute heights, column widths and positions. For a single card filling a frame, use `position:[1,1],size:{x:{kind:'fixed',value:w-2},y:{kind:'fixed',value:h-2}}` with built-in styles. The inset keeps the stroke visible. To pin the footer to the bottom, set `justifyContent:'space-between'` on the fixed-height block. This distributes leftover space between regions without extra padding. A fixed height cannot shrink content; if the outer border overflows, reduce padding or gaps.

```js
const description = text => part('blockDescription', { text });
const section = (title, record) =>
  part('blockSection', {
    title,
    fieldDirection: 'row',
    columnRatio: [1, 2],
    children: Object.entries(record).map(([label, value]) => part('blockField', { label, value: String(value) })),
  });
const card = part('block', {
  size: { x: { kind: 'fixed', value: 300 } },
  children: [
    part('blockHeader', { children: [part('blockTitle', { text: 'Probe' }), description('North')] }),
    part('blockContent', { children: [section('Reading', { Depth: '3 m', Temp: '12 °C' })] }),
    part('blockFooter', { children: [description('Checked')] }),
  ],
});
```

Each part has its own namespace. Header prefix/suffix accept drawings; contentGap spaces the text. Set color or note on the block. Section title and footnote are plain strings, not styled nodes. Use summary for an extra line and hideTitle to omit the heading. Fields require a value; use strings or text options without type/namespace. Labels are optional. Ratios divide available width after the gap. Long rows can elide: use `direction:'column'` or an unlabelled value to wrap.

Custom frame options on block, regions and fields: `padding:12,gap:8,cornerRadius:8,border:{stroke:'#345'},background:{fill:'#fff'},overflow:'clip'`. Header and content already inset 12 horizontally. Prefer built-in section and footer styling; do not reposition their labels. Put artwork inside content; [surface](presentation.md) frames one child. Use `style:{textColor:'#234',font:{size:18}}` on text.

Give connection targets distinct IDs. A field's in/out anchors follow the first lines of label/value; left/right target edge midpoints. Use `anchorOutset:{left:8,right:8}` for clearance. [Scene](../examples/cards.json) · [Code entities](entities.md)
