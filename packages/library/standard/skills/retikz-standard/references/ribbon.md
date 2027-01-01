# Ribbons

Use [part](../SKILL.md) to draw one flow band in local coordinates. Supply required `start` and `end` (as `[x,y]` or `{position,...}`), and optional intermediate `via` waypoints. Default `width` is `24`, and default `s-curve` automatically infers horizontal or vertical departure/arrival along the dominant axis. Draw Sankey bars or chord outer sectors separately.

Inspect the cap variants with `retikz schema standard ribbon --path end.cap --depth 0`. Expanding the entire ribbon with `--depth 0` exceeds the CLI limit of 32,000 characters.

```js
const flow = part('ribbon', {
  start: [20, 30],
  via: [{ position: [90, 30], curve: 'line' }],
  end: [240, 130],
  crossSection: 'section',
  style: { fill: '#58a6cf' },
  label: { text: '24', placement: 'outside', position: { segment: 0, offset: 0.1 }, align: 'start' },
});
const rim = { kind: 'arc', center: [120, 120] };
const chord = part('ribbon', {
  start: { position: [220, 120], width: 36, cap: rim },
  end: { position: [120, 220], width: 18, cap: rim },
  curve: 'chord',
});
```

- **Endpoints & spine** — `start` and `end` accept `[x,y]` or `{position,width,tangent,direction,cap}`; `end` and each optional waypoint in `via` also accept `curve` and `tension` to override the incoming segment. Choose `'s-curve'` (default), `'line'`, `'smooth'` or `'chord'`. Use `'arc'` only on `end` or a `via` waypoint. Chords need `focus:[x,y]` or a shared cap center.
- **Width** — Default `width` is `24`. Pass a number or `{value,stops:[{offset:0.5,width:6}],interpolation:'smooth'|'linear'|'step'}` (defaults `value:24`, `interpolation:'smooth'`); override locally on `start`/`end`/`via`. Stops must have strictly increasing `offset` and override coincident point widths. Set `align:'center'|'left'|'right'` relative to travel. Zero pinches the band.
- **Cuts** — `direction` is an undirected cut axis (`'auto'`, `'vertical'`, `'horizontal'`, degrees or a nonzero vector). Under `'auto'`, `s-curve` infers horizontal or vertical tangents from the dominant axis; use a directed `tangent` for U-turns. Angles increase clockwise from the right. The default `crossSection:'normal'` measures width perpendicular to travel.
- **Caps** — Use `'flat'`, `'round'`, `'square'`, `'chevron'` or `'arrow'`. Set `end:{position:[200,0],cap:{kind:'arrow',length:18,wing:32,tip:'extend'}}` to project past the endpoint. Default `'align'` keeps the tip at the endpoint. For `kind:'arc'` choose one of `center` (optional `side:'inner'|'outer'`), signed `bulge` (positive outward), or `radius` (optional `bend` and `sweep`). Use `strokeSides:'edges'` or `'caps'` with `style.stroke` to stroke only the two side edges or only the two end caps.
- **Labels** — Supply one object or a non-empty array. `{text:'A'}` centers inside. Use a fraction or `{segment,offset}` with a zero-based segment (`0` for `start -> via[0]`, or `start -> end` when `via` is omitted). Only along-band `placement:'outside'` accepts `side:'left'|'right'`. Endpoint labels use `position:'start'|'end'` and default outside. Both endpoints and outside labels allow `distance` (default 6). Use `rotate:'tangent'|'radial'` or degrees and set `keepUpright:false` to preserve reversed text.
