# Guides and keys

Use [part and at](../SKILL.md). In a **grid**, line origins are absolute coordinates, defaulting to the lower bound. Align each direction to the reference point, not necessarily the corner. For **axes**, convert both points and tick distances to screen units: `[ox+x*s,oy-y*s]` and `value*s`. Positive y runs up.

```js
const ink = { stroke: '#345', strokeWidth: 2 };
const lines = origin => ({ origin, spacing: 20, style: { stroke: '#dee' }, major: { every: 4, style: ink } });
const grid = part('grid', {
  bounds: { start: [40, 20], end: [280, 180] },
  line: { vertical: lines(120), horizontal: lines(100) },
});
const axis = (negative, positive) => ({
  extent: { negative, positive },
  line: { arrows: 'positive', style: ink },
  ticks: { source: { kind: 'spacing', spacing: 40 }, side: 'negative', length: 6, endpointGap: 0, style: ink },
});
const axes = part('axes', {
  origin: { position: [120, 100], label: 'O' },
  x: { ...axis(80, 160), label: 'u' },
  y: axis(80, 80),
});
```

- Grid: alternative bounds `{position:[cx,cy],width,height}`. Each direction can includeBoundary or offset its major line indices. Add `border:{padding:4,extendLines:true}` for a frame.
- Axes: line, grid, label and ticks belong under x or y. A numeric extent is symmetric. Axis names default to x and y. Hide any label (including the origin) with `label:false`, a line with `line:false`.
- Ticks: `endpointGap:0` includes endpoints. Explicit `source:{kind:'values',values:[-40,20,60]}` requires increasing nonzero distances in range. To label emitted ticks add `labels:{offset:10,entries:[{value:-40,text:'-1'},{value:80,text:'2'}]}` inside ticks. Use textColor, not stroke or fill, on label text.

## Labels near plotted paths

In dense plots omit `ticks.labels`. Place numbers **and point names** in free space after all curves and marks. Avoid the adjacent segments as well as the mark. Give both kinds of label an opaque backing matching the plot. Don't obscure ticks or marks.

```js
const plotLabel = (text, x = 0, y = 0) => ({
  type: 'node',
  position: [x, y],
  text,
  layout: { padding: 2 },
  style: { fill: '#fff', stroke: 'none', textColor: '#234', font: { size: 16 } },
});
```

Check crossings visually. An SVG arrowhead can be an ordinary path; counting marker tags is not a visibility check.

## Legends and frames

**legend** takes `content`. Samples, labels and optional title are drawings. Use unique keys. Place the entire legend with `at`. For discrete items:

```js
const key = part('legend', {
  content: {
    kind: 'items',
    direction: 'vertical',
    gap: 8,
    sampleGap: 10,
    items: [
      {
        key: 'sun',
        sample: part('circle', { center: [0, 0], radius: 6, style: { fill: '#fc0' } }),
        label: plotLabel('Sun'),
      },
    ],
  },
});
```

For horizontal items set direction to horizontal; use `wrap:'wrap'` with constrained space. For a continuous key, supply a painted bar. Offsets increase from 0 to 1 in sample space; compute them from values, not ordinals.

```js
const fill = {
  kind: 'linearGradient',
  angle: 0,
  stops: [
    { offset: 0, color: '#ffe' },
    { offset: 1, color: '#950' },
  ],
};
const scale = part('legend', {
  content: {
    kind: 'ramp',
    direction: 'horizontal',
    sample: part('rectangle', { corner1: [0, 0], width: 180, height: 16, style: { fill, stroke: 'none' } }),
    ticks: [10, 30, 60].map(v => ({ key: String(v), offset: (v - 10) / 50, label: plotLabel(String(v)) })),
  },
});
```

**surface** wraps one `child`, not a children array. It has no `size`; size the artwork itself. For several drawings wrap a Core scope. Use `padding:12,background:{fill:'#f3f7fa'},border:{stroke:'#345',strokeWidth:1},cornerRadius:8,overflow:'clip'`. Background, clip and border share the corners. Overflow is visible by default. [Complete scene](../examples/guides.json).
