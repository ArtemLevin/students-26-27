import {runDashboardTests} from '../../../../shared/student-dashboard/test-dashboard.mjs';
await runDashboardTests({student:'volodia_khachaturian',stateKey:'competence-state-v2',storageKey:'competency-map',catalog:{kind:'window-script',path:'students/volodia_khachaturian/competency-map-data.js',global:'COMPETENCY_MAP_DATA'}});
await import('./kinematics-model-regression.mjs');
await import('./mathml-20261016.test.mjs');
await import('./physics-forces-20261017.test.mjs');

await import('./gravity-20261024.test.mjs');
await import('./gravity-browser-20261024.test.mjs');
await import('./review-20261109.test.mjs');
await import('./statics-20261128.test.mjs');
await import('./statics-browser-20261128.test.mjs');
