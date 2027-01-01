// The first capture identifies the owning module in docs/rules/api-architecture.md.
const applicationModule = '^src/(?!common/|database/)([^/]+)/';
const service = `${applicationModule}.*\\.service\\.ts$`;
const entity = `${applicationModule}entities/([^/]+)\\.entity\\.ts$`;

export default {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      // Check the whole cycle so a relation cannot hide a service or mapper.
      to: { circular: true, via: { pathNot: entity } },
    },
    {
      name: 'no-entity-self-import',
      severity: 'error',
      from: { path: entity },
      to: { path: '^src/$1/entities/$2\\.entity\\.ts$' },
    },
    {
      name: 'no-unresolved',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-tests-in-src',
      severity: 'error',
      from: { path: '^src/' },
      to: { path: '^test/' },
    },
    {
      name: 'no-foreign-module-internals',
      severity: 'error',
      from: { path: applicationModule },
      to: {
        path: '^src/.*\\.(guards|rules|repository)\\.ts$',
        pathNot: '^src/$1/',
      },
    },
    {
      name: 'no-direct-repository-access',
      severity: 'error',
      from: {
        path: `${applicationModule}.*\\.(controller|action|query|mapper)\\.ts$`,
      },
      to: { path: '\\.repository\\.ts$' },
    },
    {
      name: 'no-service-to-service',
      severity: 'error',
      from: { path: service },
      to: { path: service },
    },
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: '(^|/)node_modules/' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['node', 'require', 'default', 'types'],
    },
  },
};
