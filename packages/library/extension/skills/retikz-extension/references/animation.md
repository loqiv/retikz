# Presets produce tracks, not JSON names

In JavaScript, import factories from `@retikz/extension` and assign e.g. `animations: [pulse({peak:1.15})]` to a node. In CLI JSON, write the resulting tracks directly. See the [rotating star](../examples/windows.json) and `retikz schema core node --path animations`. SVG playback depends on the viewer and trigger; check render warnings. A PNG is static.

Each factory accepts `duration` and `delay` in milliseconds, `easing` and `trigger`. For example, this is `flash()` expressed as a track:

```json
{
  "property": "opacity",
  "duration": 300,
  "easing": "ease-in-out",
  "iterations": 2,
  "keyframes": [
    { "at": 0, "value": 1 },
    { "at": 0.5, "value": 0 },
    { "at": 1, "value": 1 }
  ]
}
```

Values below use evenly spaced `at` fractions from 0 to 1. Transform presets accept `origin`. For infinite repetitions set `iterations:"infinite"` in JSON.

- `grow()`: `scale` 0 → 1 over 400 ms, ease-out; starts at zero, no `from` option.
- `growUp()`: `scaleY` 0 → 1 over 500 ms, ease-out, origin bottom.
- `pulse()`: `scale` 1 → `peak` (1.1) → 1, 1000 ms ease-in-out, infinite.
- `spin()`: `rotate` 0 → 360 degrees, 1000 ms linear, infinite.
- `flash()` / `blink()`: `opacity` 1 → `dim` (0) → 1, ease-in-out. Flash: 300 ms twice; blink: 800 ms forever. Both accept `iterations`.
- `wiggle()`: `rotate` 0 → angle → −angle → angle → 0. Default `angle` 5 degrees, 400 ms ease-in-out, `iterations` 3.
