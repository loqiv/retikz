# Structured cards

Use one **block** per panel. The recipe covers the shared options below; no separate lookup per region is needed. Give the outer block a width and let regions stack without calculating row positions. The [part helper](../SKILL.md) supplies the namespace on **each** Standard child. Headers and content each inset children by 12 horizontally by default. This example sets its own insets and places a clipped drawing inside the card.

```js
const panel = (name, pairs, art) =>
  part('block', {
    size: { x: { kind: 'fixed', value: 320 } },
    padding: 16,
    gap: 12,
    cornerRadius: 16,
    background: { fill: '#f2f6fa' },
    children: [
      part('blockHeader', {
        padding: 0,
        children: [part('blockTitle', { text: name, style: { font: { size: 22, weight: 'bold' } } })],
      }),
      part('blockContent', {
        padding: 0,
        gap: 12,
        children: [
          part('surface', {
            child: art,
            padding: 0,
            cornerRadius: 10,
            overflow: 'clip',
            border: { stroke: '#345', strokeWidth: 1 },
          }),
          part('blockSection', {
            title: 'Status',
            footnote: 'Updated hourly',
            fieldDirection: 'row',
            columnRatio: [1, 2],
            children: pairs.map(([label, value]) => part('blockField', { label, value })),
          }),
        ],
      }),
      part('blockFooter', {
        padding: 0,
        children: [part('blockDescription', { text: 'Telemetry', style: { font: { size: 12 } } })],
      }),
    ],
  });
const bar = (width, fill) => part('rectangle', { corner1: [0, 0], width, height: 32, style: { fill, stroke: 'none' } });
const art = { type: 'scope', children: [bar(288, '#dce5ec'), bar(176, '#057')] };
const child = at(
  20,
  20,
  panel(
    'Pump',
    [
      ['Pressure', '5 bar'],
      ['Mode', 'Auto'],
    ],
    art,
  ),
);
```

Here the available width is 320 − 2 × 16 = 288. Keep the entire artwork within that width. Use `at` to translate each card. See [cards.json](../examples/cards.json) for a complete scene.

## Shared options

- **block, blockHeader, blockContent, blockSection, blockField, blockFooter** share frame and layout options. For example: `size:{x:{kind:'fixed',value:320}},padding:12,gap:8,background:{fill:'#fff'},border:{stroke:'#345',strokeWidth:1},cornerRadius:12,overflow:'clip'`. Set only needed fields. Padding may be `{x:12,y:8}`. Let height follow content unless fixed height is required. Allow for padding on each nested region.
- **blockTitle, blockDescription** take `text` with Core text node options, e.g. `style:{textColor:'#134',font:{size:20,weight:'bold'}}`. Use the same form **without** a type or namespace for a field label or value.
- **surface** is a wrapper, not a block region. Use `part('surface',{child:art,padding:0,cornerRadius:12,overflow:'clip',border:{stroke:'#345',strokeWidth:1}})`. No `size`, `gap` or `children` on surface. For example, look up only `retikz schema standard surface --path overflow --json` for other overflow modes. Size the artwork itself. Group layers in one Core scope; fit its bounds to the available width so clipping meets the edges.

## Structure

- **block** sets the outer frame. Use `color` for the heading accent, `note` beside its direct header title.
- **blockHeader** takes `children` such as blockTitle and blockDescription, optional drawings in prefix and suffix, and contentGap for the text stack.
- **blockContent** holds drawings or **blockSection** regions. A section accepts title, summary, children and a small footnote string. Use `hideTitle:true` to preserve section spacing without the heading.
- **blockField** takes a required value and optional label. Use strings or text options. For aligned columns put `fieldDirection:'row',columnRatio:[1,2]` on the section; the ratio divides space after the gap. Aligned columns don't imply flush-right values. Use a Core row drawing for independently anchored ends. Row text can be elided. Omit the label for a wrapping value or set `direction:'column'` to stack label and value.
- **blockFooter** holds secondary drawings or text, e.g. a blockDescription.

Use distinct IDs on connection targets. A field's `{id:'rate',anchor:'in'}` and `'out'` follow the first lines of the label and value respectively, or both follow an unlabelled value. Move them outward with `anchorOutset:{left:8,right:8}`. The `left` and `right` anchors target box midpoints. See [code entities](entities.md) for signatures and member roles.
