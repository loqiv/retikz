# Registering outside the CLI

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

## Custom ribbon behavior

Use `createRibbonPathDefinition({profiles, caps})` instead of `ribbonPathDefinition` in `paths`, or `createRibbonProviderContribution({profiles, caps})` in the dependency graph. Both keep `bulgeRibbonWidthProfileDefinition` and `extensionRibbonCapDefinitions` (butt, square, round, arc; individual exports e.g. `arcRibbonCapDefinition`). Use unique names. Only the references `{name,params}` go into cap JSON; width profiles also require `kind:"profile"`. The standard CLI cannot load your callbacks.

- `defineRibbonWidthProfile({name,paramsSchema,widthAt})`: validate custom JSON params with a Zod schema. `widthAt({offset,length,params})` receives normalized position and total length; return a finite nonnegative width. For a parameterless profile the schema may be omitted.
- `defineRibbonCap({name,paramsSchema,resolve})`: `paramsSchema` is required even without parameters (use Zod `strictObject({})`). The resolver receives endpoint, section center, unit `sectionAxis` (right to left), unit `outward`, width and parsed params. Return `{extension,commands}`. Shift both contacts by the finite signed extension along outward. Emit one continuous open contour starting with move, no further move or close; connect shifted contacts right-to-left at start and left-to-right at end.

Handle `RetikzExtensionError` by `RetikzExtensionErrorCode`: AuthoringInvalid, GeometryInvalid and ResolveInvalid indicate input issues. RegistryConflict means duplicate definitions; SchemaInvariant and PipelineInvariant are implementation failures, not repairable by guessing JSON fields.
