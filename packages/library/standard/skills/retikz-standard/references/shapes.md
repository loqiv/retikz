# Measured paths

Pass dimensions to [part](../SKILL.md); no vertex lists, Bézier approximations or endpoint calculations. Fields go beside `type`, not in `params`. Supply one sizing form. Angles in degrees start at the right and increase clockwise. For a measured outline use `style:{fill:'none'}` if needed.

- **rectangle**: `{corner1:[8,8],width:90,height:48,cornerRadius:6}`. Or use two opposite targets `corner1,corner2`, or `center` with `width,height` or `side`.
- **circle**: `{center:[80,60],radius:36}`; replace radius with diameter, or specify diameter endpoints `from,to`. Fit `box:{x,y,width,height}` or `corner1,corner2` with `fit:'contain'` (shorter side) or `'cover'` (longer side).
- **ellipse**: `{center:[80,60],radius:{x:50,y:28}}`, `center,diameterX,diameterY` or opposite corners or a box. For fitted boxes use either inset or outset, never both.
- **polygon**: `{center:[60,60],sides:5,radius:40}`; use `sideLength` instead of radius for measured edges. **star**: `{center:[60,60],points:7,outerRadius:40,innerRatio:0.6}` or use `innerRadius` instead of the ratio. Both use `rotate` for the first outer vertex (default −90, up).
- **arc**: `{center:[80,60],radius:45,startAngle:0,sweepAngle:-90}`. Choose exactly two of startAngle, endAngle and sweepAngle. `close:'open'` is the default; `'chord'` joins endpoints and `'sector'` joins both to the center. Partial circle and ellipse use `closed` instead of `close` and default to chord; omit closure on full shapes.
- **sector**: `{center:[80,60],radius:45,innerRadius:30,startAngle:15,endAngle:155}`. Omit innerRadius for a solid wedge. Arc and sector also take elliptical radii. For a ring, give a literal center and match inner and outer radius forms; neither inner axis can exceed its outer axis.

For related arcs, share the geometry, including the required radius. [Scene](../examples/outlines.json)

```js
const sweep = (x, y) => ({ center: [x, y], radius: 45, startAngle: 10, sweepAngle: 80 });
const curve = part('arc', sweep(50, 50));
const segment = part('arc', { ...sweep(160, 50), close: 'chord' });
const wedge = part('sector', { ...sweep(270, 50), innerRadius: 20 });
```

Use Core path style, e.g. `style:{stroke:'#245',strokeWidth:2,fill:'none'}`. Use a Core node instead when the shape must contain text or provide node anchors.
