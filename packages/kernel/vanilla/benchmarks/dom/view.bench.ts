import { mountSceneView } from '@retikz/vanilla/dom';
import type { SceneView } from '@retikz/vanilla/dom';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import { pathScene } from '../_scene-workloads';

for (const operation of ['mount', 'hydrate', 'unbind', 'dispose']) {
  const initial = pathScene(1);
  defineBenchmark({ id: operation, dimensions: ['视图', operation, '1 路径'] }, () => {
    const container = document.createElement('div');
    let view: SceneView | undefined;
    let registration: ReturnType<SceneView['hydrate']>;
    const mount = () => mountSceneView(container, initial);
    return {
      beforeEach: () => {
        view?.dispose();
        view = operation === 'mount' ? undefined : mount();
        if (operation === 'unbind') registration = view!.hydrate({ handlers: {} });
      },
      run: () => {
        switch (operation) {
          case 'mount':
            view = mount();
            break;
          case 'hydrate':
            registration = view!.hydrate({ handlers: {} });
            break;
          case 'unbind':
            registration.dispose();
            break;
          case 'dispose':
            view!.dispose();
            break;
        }
        return view!.root;
      },
      verify: root => {
        expect(container.contains(root)).toBe(operation !== 'dispose');
        expect(root.getAttribute('width')).toBe('256');
      },
      dispose: () => view?.dispose(),
    };
  });
}
