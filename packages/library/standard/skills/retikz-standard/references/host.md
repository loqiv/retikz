# JavaScript hosts

For library hosts only. The [CLI](../SKILL.md) already registers built-ins: send plain JSON, not factories or callbacks. The package root exposes the namespace and errors. Use the five public subpaths for schemas, factories and registrations.

```js
import { resolveCoreProviderDependencies } from '@retikz/core';
import { codeEntityProviderContribution } from '@retikz/standard/block';
import { queueProviderContribution } from '@retikz/standard/collection';
import { legendProviderContribution } from '@retikz/standard/presentation';
import { createArc, arcDefinition } from '@retikz/standard/shape';

const options = resolveCoreProviderDependencies({
  contributions: [legendProviderContribution, queueProviderContribution, codeEntityProviderContribution],
  definitions: { composites: [arcDefinition] },
});
const child = createArc({ center: [60, 60], radius: 42, startAngle: 20, sweepAngle: 80 });
```

Pass the resolved options to the host compiler and use the child in the scene. Imports do not register components. Shape, ribbon, grid and axes definitions (`ribbonDefinition`, etc.) can be supplied directly. Prefer the corresponding provider contributions for Surface, Legend, collections and cards to include clip, layout and field dependencies. Use blockProviderContribution for structural cards alone; codeEntityProviderContribution also brings the built-in entity family. Include the array and map contributions when expanding nested data into those components.

For a custom card use `defineCodeBlock` with your own namespace, type, input schema and compose function. Register the result with `createCodeBlockProviderContribution`. The block subpath provides structural builders and CodeBlockFieldsSchema, CodeParameterSchema, CodeSignatureSchema, CodePropertySchema, CodeLogicSchema and CodeMethodSchema for composing custom inputs. A custom host definition is not available in the stock CLI.
