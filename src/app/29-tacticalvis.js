// 战术场景薄层：只镜像任务状态，不持有第二套胜负规则，不参与敌方命中统计。
// 三辆友军运输车实例化渲染；航路/接力点使用低亮地面标记。
HOST.makeTacticalVisuals = function (scene) {
  let owner = null, root = null, convoy = null, markers = [], routeStartMarker = null, generation = 0;
  const geometries = new Set(), materials = new Set(), matrix = new THREE.Object3D();
  const ground = (x, z) => HOST.groundHeightAt ? HOST.groundHeightAt(x, z) : 0;
  const geo = g => { geometries.add(g); return g; };
  const mat = m => { materials.add(m); return m; };
  function clear() {
    if (root) scene.remove(root);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    geometries.clear(); materials.clear(); markers = []; routeStartMarker = null; convoy = null; root = null; owner = null;
  }
  function marker(p, radius, color, track = true) {
    const material = mat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .7,
      side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    const ring = new THREE.Mesh(geo(new THREE.RingGeometry(radius - .18, radius, 40)), material);
    ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, ground(p.x, p.z) + .09, p.z);
    root.add(ring); if (track) markers.push(ring);
    return ring;
  }
  function create(tact) {
    clear(); owner = tact; generation++;
    root = new THREE.Group(); root.name = '战术场景'; root.userData.noRefl = true; scene.add(root);
    if (tact.variant === 'convoy_escort') {
      const box = geo(new THREE.BoxGeometry(1, 1, 1));
      const tire = geo(new THREE.CylinderGeometry(.42, .42, .25, 10)); tire.rotateZ(Math.PI / 2);
      const bodyMat = mat(new THREE.MeshStandardMaterial({ color: 0x708467, roughness: .86, metalness: .08 }));
      const tireMat = mat(new THREE.MeshStandardMaterial({ color: 0x252c2b, roughness: .98 }));
      const glassMat = mat(new THREE.MeshStandardMaterial({ color: 0x9ecbd0, roughness: .3, metalness: .25 }));
      const beaconMat = mat(new THREE.MeshBasicMaterial({ color: 0xffc767 }));
      const bodies = new THREE.InstancedMesh(box, bodyMat, 9), wheels = new THREE.InstancedMesh(tire, tireMat, 18);
      const glass = new THREE.InstancedMesh(box, glassMat, 3), lamps = new THREE.InstancedMesh(box, beaconMat, 3);
      for (const mesh of [bodies, wheels, glass, lamps]) {
        mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(mesh);
      }
      bodies.castShadow = true;
      convoy = { bodies, wheels, glass, lamps, beaconMat, bodyMat };
      const c = tact.convoy, path = [];
      for (let i = 0; i <= 16; i++) {
        const k = i / 16, x = c.start.x + (c.end.x - c.start.x) * k, z = c.start.z + (c.end.z - c.start.z) * k;
        path.push(new THREE.Vector3(x, ground(x, z) + .12, z));
      }
      const line = new THREE.Line(geo(new THREE.BufferGeometry().setFromPoints(path)),
        mat(new THREE.LineDashedMaterial({ color: 0xe9b86c, dashSize: 2, gapSize: 2, transparent: true, opacity: .5 })));
      line.computeLineDistances(); root.add(line); marker(c.end, 5, 0xffc767);
    } else if (tact.variant === 'multi_rescue') {
      for (const h of tact.hostages) marker(h, 3.6, 0xffc767);
    } else if (tact.variant === 'low_radar_run') {
      if (tact.lowRadar.routeStart) routeStartMarker = marker(tact.lowRadar.routeStart, 3.8, 0x8ed4bd, false);
      for (const p of tact.lowRadar.checkpoints) marker(p, 5, 0xffc767);
      marker(tact.lowRadar.goal, 6, 0x8ed4bd);
    }
  }
  function place(mesh, i, x, y, z, sx, sy, sz, yaw) {
    matrix.position.set(x, y, z); matrix.rotation.set(0, yaw, 0); matrix.scale.set(sx, sy, sz);
    matrix.updateMatrix(); mesh.setMatrixAt(i, matrix.matrix);
  }
  function update(m, time) {
    const tact = m && m._tact;
    if (!tact) { if (root) clear(); return; }
    if (owner !== tact) create(tact);
    root.visible = m.phase !== 'failed';
    if (convoy) {
      const c = tact.convoy, yaw = Math.atan2(c.end.x - c.start.x, c.end.z - c.start.z);
      const sx = Math.sin(yaw), cz = Math.cos(yaw);
      // 三辆车共享一个护航完好度，跟随同一路线，不生成可误计数的敌方目标。
      for (let i = 0; i < 3; i++) {
        const along = c.dist - i * 6;
        const x = c.start.x + sx * along, z = c.start.z + cz * along, y = ground(x, z);
        place(convoy.bodies, i * 3, x, y + .65, z, 1.8, .45, 4.7, yaw);
        place(convoy.bodies, i * 3 + 1, x + sx * 1.5, y + 1.25, z + cz * 1.5, 1.8, 1.3, 1.5, yaw);
        place(convoy.bodies, i * 3 + 2, x - sx * .6, y + 1.35, z - cz * .6, 1.75, 1.5, 2.5, yaw);
        place(convoy.glass, i, x + sx * 2.3, y + 1.48, z + cz * 2.3, 1.5, .55, .045, yaw);
        place(convoy.lamps, i, x + sx * 1.4, y + 2.02, z + cz * 1.4, .45, .16, .3, yaw);
        for (let axle = 0; axle < 3; axle++) for (let side = 0; side < 2; side++) {
          const off = (side ? 1 : -1), a = 1.4 - axle * 1.5;
          place(convoy.wheels, i * 6 + axle * 2 + side, x + sx * a + cz * off, y + .44,
            z + cz * a - sx * off, 1, 1, 1, yaw);
        }
      }
      for (const mesh of [convoy.bodies, convoy.wheels, convoy.glass, convoy.lamps]) mesh.instanceMatrix.needsUpdate = true;
      convoy.beaconMat.color.setHex(c.underFire && Math.sin(time * 10) > 0 ? 0xff6a58 : 0xffc767);
      convoy.bodyMat.color.setHex(c.hp <= 30 ? 0x716056 : 0x708467);
    } else {
      const rescue = tact.variant === 'multi_rescue';
      const current = rescue ? tact.rescueIndex : tact.lowRadar.checkpoint;
      if (routeStartMarker) {
        routeStartMarker.material.color.setHex(tact.lowRadar.routeStarted ? 0x8ed4bd : 0x67cde0);
        routeStartMarker.material.opacity = tact.lowRadar.routeStarted ? .35 : .9;
      }
      for (let i = 0; i < markers.length; i++) {
        markers[i].material.color.setHex(i < current ? 0x8ed4bd : 0xffc767);
        markers[i].material.opacity = i === current ? .85 : .3;
      }
    }
  }
  return { update, clear, state: () => ({ variant: owner ? owner.variant : null, visible: !!(root && root.visible),
    vehicles: convoy ? 3 : 0, routeStart: !!routeStartMarker, markers: markers.length,
    generation, geometries: geometries.size, materials: materials.size }) };
};
