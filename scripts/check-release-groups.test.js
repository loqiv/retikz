import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readPackageRecords,
  validateEsmPublishContract,
  validateReleaseGroupPackages,
} from './check-release-groups.js';
import { releaseGroups as configuredReleaseGroups } from './release-groups.config.js';

const createRootPublishContract = () => ({
  type: 'module',
  engines: {
    node: '>=22.12.0',
  },
  exports: {
    '.': './src/index.ts',
  },
  publishConfig: {
    main: './dist/index.js',
    module: './dist/index.js',
    types: './dist/types/index.d.ts',
    exports: {
      '.': {
        types: './dist/types/index.d.ts',
        import: './dist/index.js',
        default: './dist/index.js',
      },
    },
  },
});

const baseGroups = {
  kernel: {
    domain: 'kernel',
    kind: 'foundation',
    packages: ['@retikz/math', '@retikz/core'],
  },
  data: {
    domain: 'viz',
    kind: 'foundation',
    packages: ['@retikz/data'],
  },
  standard: {
    domain: 'library',
    kind: 'feature',
    packages: ['@retikz/standard'],
  },
  layout: {
    domain: 'library',
    kind: 'feature',
    packages: ['@retikz/layout', '@retikz/layout-react', '@retikz/layout-vanilla'],
  },
  link: {
    domain: 'diagram',
    kind: 'feature',
    packages: ['@retikz/link', '@retikz/link-react', '@retikz/link-vanilla'],
  },
  lane: {
    domain: 'diagram',
    kind: 'feature',
    packages: ['@retikz/lane', '@retikz/lane-react', '@retikz/lane-vanilla'],
  },
  plot: {
    domain: 'viz',
    kind: 'feature',
    packages: ['@retikz/plot', '@retikz/plot-react'],
  },
  table: {
    domain: 'viz',
    kind: 'feature',
    packages: ['@retikz/table', '@retikz/table-react', '@retikz/table-vanilla'],
  },
};

const basePackages = [
  {
    path: 'packages/kernel/math/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/math',
      version: '0.4.0-beta.1',
      retikz: {
        domain: 'kernel',
        releaseGroup: 'kernel',
        publishable: true,
      },
    },
  },
  {
    path: 'packages/kernel/core/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/core',
      version: '0.4.0-beta.1',
      retikz: {
        domain: 'kernel',
        releaseGroup: 'kernel',
        publishable: true,
      },
      dependencies: {
        '@retikz/math': 'workspace:*',
      },
    },
  },
  {
    path: 'packages/viz/data/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/data',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'data',
        publishable: true,
      },
      dependencies: {
        '@retikz/core': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/library/layout/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/layout',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'library',
        releaseGroup: 'layout',
        publishable: true,
      },
    },
  },
  {
    path: 'packages/library/layout-react/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/layout-react',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'library',
        releaseGroup: 'layout',
        publishable: true,
      },
      dependencies: {
        '@retikz/layout': 'workspace:*',
      },
    },
  },
  {
    path: 'packages/library/layout-vanilla/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/layout-vanilla',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'library',
        releaseGroup: 'layout',
        publishable: true,
      },
      dependencies: {
        '@retikz/layout': 'workspace:*',
      },
    },
  },
  {
    path: 'packages/library/standard/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/standard',
      version: '0.1.0-alpha.2',
      retikz: {
        domain: 'library',
        releaseGroup: 'standard',
        publishable: true,
      },
      dependencies: {
        '@retikz/layout': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/link/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/link',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'link',
        publishable: true,
      },
      dependencies: {
        '@retikz/core': 'workspace:^',
        '@retikz/math': 'workspace:^',
        '@retikz/layout': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/link-react/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/link-react',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'link',
        publishable: true,
      },
      dependencies: {
        '@retikz/link': 'workspace:*',
        '@retikz/link-vanilla': 'workspace:*',
        '@retikz/react': 'workspace:^',
        '@retikz/vanilla': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/link-vanilla/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/link-vanilla',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'link',
        publishable: true,
      },
      dependencies: {
        '@retikz/link': 'workspace:*',
        '@retikz/vanilla': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/lane/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/lane',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'lane',
        publishable: true,
      },
      dependencies: {
        '@retikz/core': 'workspace:^',
        '@retikz/math': 'workspace:^',
        '@retikz/layout': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/lane-react/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/lane-react',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'lane',
        publishable: true,
      },
      dependencies: {
        '@retikz/lane': 'workspace:*',
        '@retikz/lane-vanilla': 'workspace:*',
        '@retikz/react': 'workspace:^',
        '@retikz/vanilla': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/diagram/lane-vanilla/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/lane-vanilla',
      version: '0.1.0-alpha.1',
      retikz: {
        domain: 'diagram',
        releaseGroup: 'lane',
        publishable: true,
      },
      dependencies: {
        '@retikz/lane': 'workspace:*',
        '@retikz/vanilla': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/viz/plot/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/plot',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'plot',
        publishable: true,
      },
      dependencies: {
        '@retikz/data': 'workspace:^',
        '@retikz/layout': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/viz/plot-react/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/plot-react',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'plot',
        publishable: true,
      },
      dependencies: {
        '@retikz/data': 'workspace:^',
        '@retikz/plot': 'workspace:*',
      },
    },
  },
  {
    path: 'packages/viz/table/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/table',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'table',
        publishable: true,
      },
      dependencies: {
        '@retikz/data': 'workspace:^',
      },
    },
  },
  {
    path: 'packages/viz/table-react/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/table-react',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'table',
        publishable: true,
      },
      dependencies: {
        '@retikz/data': 'workspace:^',
        '@retikz/table': 'workspace:*',
      },
    },
  },
  {
    path: 'packages/viz/table-vanilla/package.json',
    manifest: {
      ...createRootPublishContract(),
      name: '@retikz/table-vanilla',
      version: '0.1.0-beta.1',
      retikz: {
        domain: 'viz',
        releaseGroup: 'table',
        publishable: true,
      },
      dependencies: {
        '@retikz/data': 'workspace:^',
        '@retikz/table': 'workspace:*',
      },
    },
  },
];

test('有效的根和子路径 ESM 发布契约没有诊断', () => {
  const rootManifest = {
    ...createRootPublishContract(),
    name: '@retikz/core',
  };
  const renderSubpaths = ['./svg', './canvas', './canvas-node', './hydration', './animation'];
  const renderManifest = {
    name: '@retikz/render',
    type: 'module',
    engines: {
      node: '>=22.12.0',
    },
    exports: Object.fromEntries(renderSubpaths.map(subpath => [subpath, `./src/${subpath.slice(2)}/index.ts`])),
    publishConfig: {
      exports: Object.fromEntries(
        renderSubpaths.map(subpath => [
          subpath,
          {
            types: `./dist/types/${subpath.slice(2)}/index.d.ts`,
            import: `./dist/${subpath.slice(2)}/index.js`,
            default: `./dist/${subpath.slice(2)}/index.js`,
          },
        ]),
      ),
    },
  };

  renderManifest.exports['./canvas-node'] = { default: './src/canvas/node/index.ts' };
  renderManifest.publishConfig.exports['./canvas-node'] = {
    types: './dist/types/canvas/node/index.d.ts',
    import: './dist/canvas/node/index.js',
    default: './dist/canvas/node/index.js',
  };

  assert.deepEqual(validateEsmPublishContract(rootManifest), []);
  assert.deepEqual(validateEsmPublishContract(renderManifest), []);
});

test('报告遗留或不一致的 ESM 发布契约', () => {
  const invalidCases = [
    {
      label: 'package type',
      mutate: manifest => {
        manifest.type = 'commonjs';
      },
      expected: 'type',
    },
    {
      label: 'Node engine',
      mutate: manifest => {
        manifest.engines.node = '>=20';
      },
      expected: 'engines.node',
    },
    {
      label: 'require condition',
      mutate: manifest => {
        manifest.publishConfig.exports['.'].require = './dist/index.cjs';
      },
      expected: 'require',
    },
    {
      label: 'CJS path',
      mutate: manifest => {
        manifest.publishConfig.exports['.'].default = './dist/index.cjs';
      },
      expected: '.cjs',
    },
    {
      label: 'dist/es path',
      mutate: manifest => {
        manifest.publishConfig.exports['.'].import = './dist/es/index.js';
      },
      expected: './dist/index.js',
    },
    {
      label: 'dist/lib path',
      mutate: manifest => {
        manifest.publishConfig.main = './dist/lib/index.cjs';
      },
      expected: 'publishConfig.main',
    },
    {
      label: 'source and publish subpaths',
      mutate: manifest => {
        manifest.exports['./extra'] = './src/extra/index.ts';
      },
      expected: 'export keys',
    },
    {
      label: 'condition ordering',
      mutate: manifest => {
        manifest.publishConfig.exports['.'] = {
          import: './dist/index.js',
          types: './dist/types/index.d.ts',
          default: './dist/index.js',
        };
      },
      expected: 'condition order',
    },
    {
      label: 'root field synchronization',
      mutate: manifest => {
        manifest.publishConfig.types = './dist/index.d.ts';
      },
      expected: 'publishConfig.types',
    },
  ];

  for (const invalidCase of invalidCases) {
    const manifest = {
      ...structuredClone(createRootPublishContract()),
      name: '@retikz/core',
    };
    invalidCase.mutate(manifest);

    assert.ok(
      validateEsmPublishContract(manifest).some(diagnostic => diagnostic.includes(invalidCase.expected)),
      invalidCase.label,
    );
  }
});

test('没有根导出的包拒绝发布时根字段', () => {
  const manifest = {
    name: '@retikz/render',
    type: 'module',
    engines: {
      node: '>=22.12.0',
    },
    exports: {
      './svg': './src/svg/index.ts',
    },
    publishConfig: {
      main: './dist/index.js',
      exports: {
        './svg': {
          types: './dist/types/svg/index.d.ts',
          import: './dist/svg/index.js',
          default: './dist/svg/index.js',
        },
      },
    },
  };

  assert.ok(validateEsmPublishContract(manifest).some(diagnostic => diagnostic.includes('must not declare')));
});

test('有效的包拓扑没有版本组诊断', () => {
  const diagnostics = validateReleaseGroupPackages({
    releaseGroups: baseGroups,
    packageRecords: basePackages,
  });

  assert.deepEqual(diagnostics, []);
});

test('报告跨发布组的 workspace:* 依赖', () => {
  const packages = structuredClone(basePackages);
  packages.find(({ manifest }) => manifest.name === '@retikz/plot').manifest.dependencies['@retikz/data'] =
    'workspace:*';

  const diagnostics = validateReleaseGroupPackages({
    releaseGroups: baseGroups,
    packageRecords: packages,
  });

  assert.ok(
    diagnostics.some(diagnostic => diagnostic.includes('@retikz/plot depends on @retikz/data with workspace:*')),
  );
});

test('即功能发布组可以依赖于库功能发布组', () => {
  const packages = structuredClone(basePackages);
  packages.find(({ manifest }) => manifest.name === '@retikz/plot').manifest.dependencies['@retikz/standard'] =
    'workspace:^';

  const diagnostics = validateReleaseGroupPackages({
    releaseGroups: baseGroups,
    packageRecords: packages,
  });

  assert.deepEqual(diagnostics, []);
});

const chartGroup = dependsOn => ({
  domain: 'viz',
  kind: 'feature',
  ...(dependsOn === undefined ? {} : { dependsOn }),
  packages: ['@retikz/chart'],
});

const chartPackage = dependencies => ({
  path: 'packages/viz/chart/package.json',
  manifest: {
    ...createRootPublishContract(),
    name: '@retikz/chart',
    version: '0.1.0-alpha.1',
    retikz: {
      domain: 'viz',
      releaseGroup: 'chart',
      publishable: true,
    },
    ...(dependencies === undefined ? {} : { dependencies }),
  },
});

const withChartTopology = ({ dependsOn, dependencies } = {}) => ({
  releaseGroups: { ...baseGroups, chart: chartGroup(dependsOn) },
  packageRecords: [...structuredClone(basePackages), chartPackage(dependencies)],
});

test('当包使用 Plot 时，显式 Chart 到 Plot 功能依赖项有效', () => {
  const { releaseGroups, packageRecords } = withChartTopology({
    dependsOn: ['plot'],
    dependencies: { '@retikz/plot': 'workspace:^' },
  });

  assert.deepEqual(validateReleaseGroupPackages({ releaseGroups, packageRecords }), []);
});

test('显式功能依赖项必须命名现有版本组', () => {
  const { releaseGroups, packageRecords } = withChartTopology({ dependsOn: ['missing'] });
  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(diagnostics.some(diagnostic => diagnostic.includes('chart dependsOn references unknown group missing')));
});

test('显式功能依赖项不得重复发布组', () => {
  const { releaseGroups, packageRecords } = withChartTopology({
    dependsOn: ['plot', 'plot'],
    dependencies: { '@retikz/plot': 'workspace:^' },
  });
  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(
    diagnostics.some(diagnostic => diagnostic.includes('chart dependsOn must not contain duplicate group plot')),
  );
});

test('显式功能依赖项不得针对其自己的版本组', () => {
  const { releaseGroups, packageRecords } = withChartTopology({ dependsOn: ['chart'] });
  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(diagnostics.some(diagnostic => diagnostic.includes('chart dependsOn must not reference itself')));
});

test('显式特征依赖图必须是非循环的', () => {
  const { releaseGroups, packageRecords } = withChartTopology({
    dependsOn: ['plot'],
    dependencies: { '@retikz/plot': 'workspace:^' },
  });
  releaseGroups.plot.dependsOn = ['chart'];
  packageRecords.find(({ manifest }) => manifest.name === '@retikz/plot').manifest.dependencies['@retikz/chart'] =
    'workspace:^';

  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(diagnostics.some(diagnostic => diagnostic.includes('release group dependsOn contains a cycle')));
});

test('显式的功能依赖必须由真正的包依赖支持', () => {
  const { releaseGroups, packageRecords } = withChartTopology({ dependsOn: ['plot'] });
  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(
    diagnostics.some(diagnostic =>
      diagnostic.includes('chart dependsOn plot but no package consumes that feature group'),
    ),
  );
});

test('真正的功能依赖必须由其发布组直接声明', () => {
  const { releaseGroups, packageRecords } = withChartTopology({
    dependencies: { '@retikz/plot': 'workspace:^' },
  });
  const diagnostics = validateReleaseGroupPackages({ releaseGroups, packageRecords });

  assert.ok(diagnostics.some(diagnostic => diagnostic.includes('chart has an undeclared feature dependency on plot')));
});

test('Foundation 属于 kernel 发布组且发布契约仅依赖 Zod', async () => {
  assert.ok(configuredReleaseGroups.kernel.packages.includes('@retikz/foundation'));

  const packageRecords = await readPackageRecords();
  const foundationRecord = packageRecords.find(({ manifest }) => manifest.name === '@retikz/foundation');

  assert.ok(foundationRecord, 'Foundation package manifest must be discoverable');
  assert.equal(foundationRecord.manifest.retikz?.releaseGroup, 'kernel');
  assert.equal(foundationRecord.manifest.sideEffects, false);
  assert.deepEqual(Object.keys(foundationRecord.manifest.exports), ['.']);
  assert.deepEqual(Object.keys(foundationRecord.manifest.publishConfig.exports), ['.']);
  assert.deepEqual(foundationRecord.manifest.dependencies ?? {}, { zod: 'catalog:' });
  assert.deepEqual(foundationRecord.manifest.peerDependencies ?? {}, {});

  const kernelRecords = packageRecords.filter(({ manifest }) =>
    configuredReleaseGroups.kernel.packages.includes(manifest.name),
  );

  assert.equal(kernelRecords.length, configuredReleaseGroups.kernel.packages.length);
  assert.ok(kernelRecords.every(({ manifest }) => manifest.version === foundationRecord.manifest.version));
});

test('Link 与 Lane 是 Diagram 域下的独立功能发布组', async () => {
  assert.deepEqual(configuredReleaseGroups.link, {
    domain: 'diagram',
    kind: 'feature',
    packages: ['@retikz/link', '@retikz/link-react', '@retikz/link-vanilla'],
  });
  assert.deepEqual(configuredReleaseGroups.lane, {
    domain: 'diagram',
    kind: 'feature',
    packages: ['@retikz/lane', '@retikz/lane-react', '@retikz/lane-vanilla'],
  });

  const packageRecords = await readPackageRecords();
  const linkRecords = packageRecords.filter(({ manifest }) =>
    configuredReleaseGroups.link.packages.includes(manifest.name),
  );
  const laneRecords = packageRecords.filter(({ manifest }) =>
    configuredReleaseGroups.lane.packages.includes(manifest.name),
  );

  assert.deepEqual(linkRecords.map(({ manifest }) => manifest.name).sort(), [
    '@retikz/link',
    '@retikz/link-react',
    '@retikz/link-vanilla',
  ]);
  assert.ok(linkRecords.every(({ manifest }) => manifest.version === '0.1.0-alpha.1'));
  assert.ok(linkRecords.every(({ manifest }) => manifest.retikz?.domain === 'diagram'));
  assert.ok(linkRecords.every(({ manifest }) => manifest.retikz?.releaseGroup === 'link'));

  assert.deepEqual(laneRecords.map(({ manifest }) => manifest.name).sort(), [
    '@retikz/lane',
    '@retikz/lane-react',
    '@retikz/lane-vanilla',
  ]);
  assert.ok(laneRecords.every(({ manifest }) => manifest.version === '0.1.0-alpha.1'));
  assert.ok(laneRecords.every(({ manifest }) => manifest.retikz?.domain === 'diagram'));
  assert.ok(laneRecords.every(({ manifest }) => manifest.retikz?.releaseGroup === 'lane'));
});
