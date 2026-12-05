import merge from 'lodash/merge';
import { appScenarios } from './scenarios';
import { PreparedApp } from 'scenario-tester';
import QUnit from 'qunit';
const { module: Qmodule, test } = QUnit;

appScenarios
  .only('ember3')
  .map('browser-targets', project => {
    project.addDevDependency('needs-babel', {
      files: {
        'index.js': `
        function returnUndefined() {
          // this should throw an error unless it's been transpiled
          return foo;
          let foo = 123;
        }

        export default function aModuleDependency() {
          try {
            if (returnUndefined() === undefined) {
              return 'let was transpiled';
            }
          } catch (e) {
            return 'let was not transpiled';
          }
        }`,
      },
    });
  })
  .expand({
    transpiled: project => {
      merge(project.files, {
        'ember-cli-build.js': `
          const EmberApp = require('ember-cli/lib/broccoli/ember-app');
          module.exports = function (defaults) {
            return new EmberApp(defaults, {
              'ember-cli-babel': {
                // needed because our unit test uses async functions
                includePolyfill: true
              }
            }).toTree();
          };
        `,
        'testem.js': `
          module.exports = {
            test_page: 'tests/index.html?hidepassed',
            disable_watching: true,
            launch_in_ci: [
              "${process.platform === 'win32' ? 'IE' : 'Chrome'}"
            ],
            launch_in_dev: [
              'Chrome'
            ],
            browser_args: {
              Chrome: {
                ci: [
                  // --no-sandbox is needed when running Chrome inside a container
                  process.env.CI ? '--no-sandbox' : null,
                  '--headless',
                  '--disable-dev-shm-usage',
                  '--disable-software-rasterizer',
                  '--mute-audio',
                  '--remote-debugging-port=0',
                  '--window-size=1440,900'
                ].filter(Boolean)
              }
            }
          };
        `,
        config: {
          // Old enough to need `let` transpiled, new enough to skip the
          // computed-properties transform. Since Babel 7.29.7 that transform uses
          // a `defineAccessor` helper, and ember-source 3.28 imports every
          // helper from its own `ember-babel` module, which doesn't have it.
          'targets.js': `
            module.exports = {
              browsers: ['chrome 49']
            };
          `,
        },
        tests: {
          unit: {
            'basic-test.js': `
              import { module, test } from 'qunit';
              import needsBabel from 'needs-babel';
              module('Unit | basic', function() {
                test('dependency was transpiled to match our targets', async function(assert) {
                  assert.equal(needsBabel(), 'let was transpiled');
                });
              });
            `,
          },
        },
      });
    },
    untranspiled: project => {
      merge(project.files, {
        config: {
          'targets.js': `
            module.exports = {
              browsers: ['last 1 Chrome versions']
            };
          `,
        },
        tests: {
          unit: {
            'basic-test.js': `
              import { module, test } from 'qunit';
              import needsBabel from 'needs-babel';
              module('Unit | basic', function() {
                test('dependency was transpiled to match our targets', async function(assert) {
                  assert.equal(needsBabel(), 'let was not transpiled');
                });
              });
            `,
          },
        },
      });
    },
  })
  .forEachScenario(scenario => {
    Qmodule(scenario.name, function (hooks) {
      let app: PreparedApp;
      hooks.before(async () => {
        app = await scenario.prepare();
      });
      test('yarn test', async function (assert) {
        let result = await app.execute('pnpm  run test');
        assert.equal(result.exitCode, 0, result.output);
      });
    });
  });
