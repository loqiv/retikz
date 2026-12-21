# Animation and application hosts

## Presets produce tracks, not JSON names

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

| Factory               | Track and defaults                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------- |
| `grow()`              | `scale` 0 → 1 over 400 ms, ease-out; starts at zero, no `from` option.                                          |
| `growUp()`            | `scaleY` 0 → 1 over 500 ms, ease-out, origin bottom.                                                            |
| `pulse()`             | `scale` 1 → `peak` (1.1) → 1, 1000 ms ease-in-out, infinite.                                                    |
| `spin()`              | `rotate` 0 → 360 degrees, 1000 ms linear, infinite.                                                             |
| `flash()` / `blink()` | `opacity` 1 → `dim` (0) → 1, ease-in-out. Flash: 300 ms twice; blink: 800 ms forever. Both accept `iterations`. |
| `wiggle()`            | `rotate` 0 → angle → −angle → angle → 0. Default `angle` 5 degrees, 400 ms ease-in-out, `iterations` 3.         |

## Registering outside the CLI

The CLI already supplies these definitions. In a JS host, import from the package root and pass definitions to the compiler. Nothing registers globally. For example:

```js
import { extensionShapeDefinitions, diamondArrowDefinition, ribbonPathDefinition } from '@retikz/extension';
import { SceneReconciler } from '@retikz/reconciler';

const session = new SceneReconciler({
  shapes: extensionShapeDefinitions,
  arrows: [diamondArrowDefinition],
  paths: [ribbonPathDefinition],
});
```

For `shapes, boundaries, arrows, marks, clips, patterns` respectively use `extensionShapeDefinitions`, `extensionBoundaryDefinitions`, `extensionArrowDefinitions`, `extensionMarkDefinitions`, `extensionClipDefinitions` and `extensionPatternDefinitions`. To select individuals use the exact IR name plus the singular family and `Definition`, e.g. `starShapeDefinition`, `pathClipDefinition`; use `breakMarkDefinition` for `breakMark`. Name sets are `BuiltinExtensionShapeName`, `BuiltinExtensionBoundaryName`, `BuiltinExtensionArrowName`, `BuiltinExtensionMarkName` and `BuiltinExtensionPatternName`; clip definitions use their own kind.

Only for the six families above, replace `Definitions` / `Definition` with `Providers` / `Provider` for dependency resolution. Ribbon uses `createRibbonProviderContribution()` instead; it has no standalone path provider export. Supply requested roots and providers to Core rather than putting providers in scene JSON:

```js
import { resolveCoreProviderDependencies } from '@retikz/core';
import { extensionPatternProviders, createRibbonProviderContribution } from '@retikz/extension';

const options = resolveCoreProviderDependencies({
  contributions: [
    { roots: [{ capability: 'pattern', name: 'waves' }], providers: extensionPatternProviders },
    createRibbonProviderContribution(),
  ],
});
```

### Custom ribbon behavior

Use `createRibbonPathDefinition({profiles, caps})` instead of `ribbonPathDefinition` in `paths`, or `createRibbonProviderContribution({profiles, caps})` in the dependency graph. Both keep `bulgeRibbonWidthProfileDefinition` and `extensionRibbonCapDefinitions` (butt, square, round, arc; individual exports e.g. `arcRibbonCapDefinition`). Use unique names. Only the references `{name,params}` go into cap JSON; width profiles also require `kind:"profile"`. The standard CLI cannot load your callbacks.

- `defineRibbonWidthProfile({name,paramsSchema,widthAt})`: validate custom JSON params with a Zod schema. `widthAt({offset,length,params})` receives normalized position and total length; return a finite nonnegative width. For a parameterless profile the schema may be omitted.
- `defineRibbonCap({name,paramsSchema,resolve})`: `paramsSchema` is required even without parameters (use Zod `strictObject({})`). The resolver receives endpoint, section center, unit `sectionAxis` (right to left), unit `outward`, width and parsed params. Return `{extension,commands}`. Shift both contacts by the finite signed extension along outward. Emit one continuous open contour starting with move, no further move or close; connect shifted contacts right-to-left at start and left-to-right at end.

Handle `RetikzExtensionError` by `RetikzExtensionErrorCode`: AuthoringInvalid, GeometryInvalid and ResolveInvalid indicate input issues. RegistryConflict means duplicate definitions; SchemaInvariant and PipelineInvariant are implementation failures, not repairable by guessing JSON fields.
