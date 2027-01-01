# Registering outside the CLI

The CLI already supplies these definitions. In a JS host, import from the package root and pass definitions to the compiler. Nothing registers globally. For example:

```js
import { extensionShapeDefinitions, diamondArrowDefinition } from '@retikz/extension';
import { SceneReconciler } from '@retikz/reconciler';

const session = new SceneReconciler({
  shapes: extensionShapeDefinitions,
  arrows: [diamondArrowDefinition],
});
```

For `shapes, boundaries, arrows, marks, clips, patterns` respectively use `extensionShapeDefinitions`, `extensionBoundaryDefinitions`, `extensionArrowDefinitions`, `extensionMarkDefinitions`, `extensionClipDefinitions` and `extensionPatternDefinitions`. To select individuals use the exact IR name plus the singular family and `Definition`, e.g. `starShapeDefinition`, `pathClipDefinition`; use `breakMarkDefinition` for `breakMark`. Name sets are `BuiltinExtensionShapeName`, `BuiltinExtensionBoundaryName`, `BuiltinExtensionArrowName`, `BuiltinExtensionMarkName` and `BuiltinExtensionPatternName`; clip definitions use their own kind.

For dependency resolution, replace `Definitions` / `Definition` with `Providers` / `Provider`. Pass the requested roots and providers to Core. Keep providers out of scene JSON.

```js
import { resolveCoreProviderDependencies } from '@retikz/core';
import { extensionPatternProviders } from '@retikz/extension';

const options = resolveCoreProviderDependencies({
  contributions: [{ roots: [{ capability: 'pattern', name: 'waves' }], providers: extensionPatternProviders }],
});
```

Handle `RetikzExtensionError` by `RetikzExtensionErrorCode`. `GeometryInvalid` indicates invalid input. `SchemaInvariant` and `PipelineInvariant` indicate implementation failures.
