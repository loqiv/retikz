# Scales and legends

Use [part and at](../SKILL.md) for whole components. Generate lines and ticks from spacing, not paths.

## Grid and axes

```js
const center = [176, 112];
const lines = {
  origin: 0,
  spacing: 16,
  style: { stroke: '#dde' },
  major: { every: 4, style: { stroke: '#89a', strokeWidth: 1.5 } },
};
const grid = part('grid', {
  bounds: { position: center, width: 320, height: 192 },
  line: { vertical: lines, horizontal: lines },
});
const axis = extent => ({
  extent,
  line: { arrows: 'positive' },
  ticks: { source: { kind: 'spacing', spacing: 32 }, length: 6 },
});
const axes = part('axes', {
  origin: { position: center, label: 'O' },
  x: axis(160),
  y: axis(96),
});
```

For a center and dimensions, use `bounds.position` as above, not computed corners. Line origins are local to that center: use 0 on both axes for a centered grid. With explicit `bounds:{start:[x1,y1],end:[x2,y2]}`, origins use the same coordinates as the corners. Omitted origins default to lower bounds. Use `line:{spacing:16}` for uniform lines. Also: includeBoundary, major offsets, `border:{padding:4,extendLines:true}`.

Axes: x goes right, y up. Convert units once: [ox+x*s,oy-y*s]. Numeric extent is symmetric. Labels default to x and y; hide with `label:false`. Grid, line and tick styles use stroke and strokeWidth, not lineWidth or fill. Use `endpointGap:0` for end ticks, `source:{kind:'values',values:[-32,64]}` for sorted nonzero distances. To label emitted ticks add `labels:{offset:10,entries:[{value:-32,text:'-1'}]}` inside ticks. Check crossings in dense plots.

## Legends and surfaces

Samples and labels are child drawings, not strings. The legend places them. Give each item or tick a unique key. Set label color with `style.textColor`, not `font.color`.

```js
const label = text => ({
  type: 'node',
  position: [0, 0],
  text,
  layout: { padding: 0 },
  style: { fill: 'none', stroke: 'none', textColor: '#234', font: { size: 16 } },
});
const items = part('legend', {
  content: {
    kind: 'items',
    direction: 'vertical',
    gap: 8,
    sampleGap: 10,
    items: [
      {
        key: 'sun',
        sample: part('circle', { center: [0, 0], radius: 6, style: { fill: '#fc0', stroke: 'none' } }),
        label: label('Sun'),
      },
    ],
  },
});
const fill = {
  kind: 'linearGradient',
  angle: 0,
  stops: [
    { offset: 0, color: '#ffe' },
    { offset: 1, color: '#950' },
  ],
};
const ramp = part('legend', {
  content: {
    kind: 'ramp',
    direction: 'horizontal',
    sample: part('rectangle', { corner1: [0, 0], width: 210, height: 16, style: { fill, stroke: 'none' } }),
    ticks: [10, 30, 60].map(v => ({ key: String(v), offset: (v - 10) / 50, label: label(String(v)) })),
  },
});
const frame = child => part('surface', { child, padding: 12, border: { stroke: '#345' }, cornerRadius: 8 });
```

Ramp offsets are fractions of the value range, not ordinal positions. Ticks place labels without drawing lines. Use `sampleGap` for the distance to the labels. Allow half a label beyond each endpoint plus surface padding on both sides; `at` places the whole frame by its top left. Items also support horizontal direction and `wrap:'wrap'`. Surface frames one child, not children; size the artwork, not the surface. For independent frames, align their top edges and use consistent padding. Let heights follow the content rather than tuning gaps to force equal heights. Background and border share corners with `overflow:'clip'`. [Scene](../examples/guides.json)
