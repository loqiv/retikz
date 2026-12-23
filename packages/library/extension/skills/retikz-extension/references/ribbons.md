# Ribbon paths

[Compare an annotated stream and a two-edge band](../examples/ribbons.json). A ribbon is a `path` with `kind:"ribbon"`, not a new element type. Use `style.fill` for the band and `style.stroke` for the outline; stroke width does not set band width. Fill falls back to `color`, then `currentColor`. Do not rely on `arrow` or `marks` to decorate a ribbon: the path wrapper accepts them, but the ribbon emits an outline and labels. Overlay a separate ordinary path for ticks or arrowheads. Use `retikz schema extension ribbon` for the complete path or `retikz schema extension ribbon-options` to compare only the two `kindOptions` branches. Do not use a top-level `label` in either mode.

## One route, controlled width

Put a single open centerline in `children`. Start with a move step, then draw a nonzero length. Avoid multiple moves, cycles, closed shapes, exact reversals and widths that fold over tight bends. Use Core step syntax (`retikz schema core path --path children`). Set `kindOptions` like this:

```json
{
  "mode": "centerline",
  "width": {
    "kind": "stops",
    "stops": [
      { "offset": 0, "value": 6 },
      { "offset": 0.45, "value": 18 },
      { "offset": 1, "value": 12 }
    ],
    "interpolation": "smooth"
  },
  "align": "center",
  "start": { "cap": { "name": "round" } },
  "end": { "cap": { "name": "arc", "params": { "center": [0, 0], "radius": 6 } } }
}
```

`mode` defaults to `centerline`. Width is required and nonnegative, in user units. Query `retikz schema extension ribbon-width --depth 0`. Choose one:

- `{"kind":"fixed","value":12}` for uniform thickness.
- `{"kind":"taper","start":20,"end":0}` for a pointed end. Interpolation is `linear` (default) or `smooth` along arc length.
- `stops` for at least two offset/value pairs. Offsets in [0,1] are sorted before evaluation. Prefer distinct offsets. Interpolation is `linear` by default; choose `smooth` for soft transitions or `step` for jumps.
- `{"kind":"profile","name":"bulge","params":{"base":8,"peak":24}}` for a sine half-wave. Both numbers required; peak is the midpoint width and can be smaller than base. Query `retikz schema extension ribbon-bulge`.

`align` defaults to `center`. For tangent (dx,dy), `left` extends toward (−dy,dx), `right` the opposite. With screen y increasing downward, a left-to-right band uses `right` **above** the line and `left` **below** it.

Omit `sampling` for ordinary drawings. Denser sampling increases SVG size; override it only for a requested resolution or visible faceting. Use `{"kind":"fixed","samples":64}` (default) or `{"kind":"adaptive","tolerance":3,"maxSamples":256}` for a positive target segment length. Counts are integers 2–512; adaptive maximum defaults to 512. Feature points such as stops are additional. Query `retikz schema extension ribbon-sampling`.

### Ends and text

Each `start` / `end` under `kindOptions` accepts `direction`, `cap` and `label`. Direction means **section axis**, not tangent. Default `auto` follows the normal. Supply degrees from +x, a nonzero [x,y] vector, or a polar position with angle and radius (no named origin, even nested). Never set the axis parallel to the tangent.

`cap.name`: `butt` ends flush (default), `square` extends half the local width, `round` makes a semicircle. Omit their params. For `arc` use a nonzero width, cap-local `params.center` (outward x, section-axis y), positive `radius` reaching **both** side points and optional `sweep` `short` (default) or `long`. For center [x,0] set radius to `hypot(x, width / 2)`. At [0,0] both sweeps give the same outward semicircle. Query `retikz schema extension ribbon-endpoint ribbon-arc`.

For a cap caption set e.g. `kindOptions.end.label` to `{"text":"Out"}`. For a band caption use `kindOptions.label` (one object or nonempty list), e.g. `{"text":"Flow","position":0.5,"placement":"inside","textColor":"#fff"}`. Inside defaults to centered. Outside (default) can use `"side":"bottom","distance":6`. Use `sloped` for tangent alignment. No `interrupt` or `gap`. Query `retikz schema extension ribbon-centerline --path "label,end"` or `retikz schema extension ribbon-label`.

## Two explicit edges

Use `kindOptions: {mode:"boundary", upper:[…], lower:[…]}`. Give **each** edge at least two Core steps forming a single nonzero open path, running from the same end to the other. The outline joins the ends and reverses the lower edge. This preserves authored curves rather than resampling a centerline. Omit path `children`, width, sampling, align, endpoint configuration and band labels. Use separate text nodes if needed. Query `retikz schema extension ribbon-boundary`. Custom caps and profiles need a [programmatic host](host.md).
