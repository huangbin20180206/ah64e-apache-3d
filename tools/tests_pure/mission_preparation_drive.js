// 任务准备纯模型驱动：运行真实配置、关卡和 operations 源码。
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const HOST = {};
const source = ['src/app/05-config.js', 'src/app/91-levels.js', 'src/app/69-operations.js']
  .map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const loaded = new Function('HOST', `${source}\nreturn HOST;`)(HOST);
const operations = loaded.operations;
const pilotIds = ['2-1', '3-1'];
const levels = pilotIds.map(id => loaded.levels.byId(id));
const sourceLevelsBefore = JSON.stringify(levels);
const choices = [
  { routeId: 'direct', loadoutId: 'hellfire' },
  { routeId: 'direct', loadoutId: 'unguided' },
  { routeId: 'flank', loadoutId: 'hellfire' },
  { routeId: 'flank', loadoutId: 'unguided' },
];
const combinations = levels.map(level => ({
  id: level.id,
  supports: operations.supportsPreparation(level),
  cases: choices.map(selection => {
    const snapshot = operations.preparation(level, selection);
    const snapshotData = JSON.parse(JSON.stringify(snapshot));
    const deployment = operations.make(level, snapshot);
    const repeat = operations.preparation(level, selection);
    const referencesAreFresh = snapshot !== repeat && snapshot.ammo !== repeat.ammo &&
      snapshot.route !== repeat.route && snapshot.route[0] !== repeat.route[0];
    const deploymentIsDetached = deployment.route !== snapshot.route &&
      deployment.route.every((point, index) => point !== snapshot.route[index]);
    const originalRoute = JSON.stringify(snapshot.route);
    deployment.route[0].x = 9999;
    const deployMutationIsolated = JSON.stringify(snapshot.route) === originalRoute;
    const freshDeployment = operations.make(level, snapshot);
    const snapshotRouteOriginal = snapshot.route[0].x;
    snapshot.route[0].x = 8888;
    const snapshotMutationIsolated = freshDeployment.route[0].x !== snapshot.route[0].x;
    snapshot.route[0].x = snapshotRouteOriginal;
    const invalidRouteDeployment = operations.make(level, { ...snapshot, route: [] });
    const legacyDeployment = operations.make(level);
    return { selection, snapshot: snapshotData, deployment: {
      route: freshDeployment.route, rally: freshDeployment.rally, home: freshDeployment.home,
      ratingAllowance: freshDeployment.ratingAllowance,
    }, legacyRoute: legacyDeployment.route, referencesAreFresh, deploymentIsDetached,
    deployMutationIsolated, snapshotMutationIsolated,
    invalidRouteFallsBackToDirect: invalidRouteDeployment.route.length === 2 &&
      invalidRouteDeployment.route[0].x === 0 && invalidRouteDeployment.route[0].z === 0 };
  }),
}));
const unsupported = loaded.levels.byId('2-2');
const result = {
  combinations,
  validation: {
    incompleteLevelsSafe: [null, {id:'2-1'}, {id:'2-1',sortie:{}},
      {id:'2-1',sortie:{offset:{x:0,z:NaN}}}, {id:'2-1',sortie:{offset:{x:Infinity,z:0}}}]
      .every(level => !operations.supportsPreparation(level) && operations.preparation(level) === null),
    sourceLevelsUnchanged: JSON.stringify(levels) === sourceLevelsBefore,
    valid: operations.validPreparation(levels[0], { routeId: 'direct', loadoutId: 'hellfire' }),
    badRoute: operations.validPreparation(levels[0], { routeId: 'unknown', loadoutId: 'hellfire' }),
    badLoadout: operations.validPreparation(levels[0], { routeId: 'direct', loadoutId: null }),
    missingId: operations.validPreparation(levels[0], { routeId: 'direct' }),
    nullSelection: operations.validPreparation(levels[0], null),
    arraySelection: operations.validPreparation(levels[0], []),
    unsupportedLevel: operations.validPreparation(unsupported, { routeId: 'direct', loadoutId: 'hellfire' }),
    missingSelectionDefaults: operations.preparation(levels[0]),
    invalidFieldsNormalize: operations.preparation(levels[0], { routeId: 'north', loadoutId: 'unguided' }),
    unsupportedReturnsNull: operations.preparation(unsupported) === null,
    unsupportedIsNotPilot: operations.supportsPreparation(unsupported),
  },
};
process.stdout.write(JSON.stringify(result));
