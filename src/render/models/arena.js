import { COLORS, SHEET } from './constants.js';

function addPerimeterDashers(THREE, group) {
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6ec,
    roughness: 0.72,
    metalness: 0.06,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x39b5c8,
    roughness: 0.35,
    metalness: 0.2,
  });

  const sideX = 5.75;
  const startZ = -2.5;
  const endZ = SHEET.length + 2.2;
  const spanZ = endZ - startZ;
  const midZ = (startZ + endZ) / 2;
  const wallH = 1.05;

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.22, wallH, spanZ), wallMat);
    wall.position.set(side * sideX, wallH / 2, midZ);
    group.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, spanZ), railMat);
    rail.position.set(side * sideX, wallH + 0.04, midZ);
    group.add(rail);
  }

  const endSpanX = sideX * 2 + 0.22;
  const farWall = new THREE.Mesh(new THREE.BoxGeometry(endSpanX, wallH, 0.22), wallMat);
  farWall.position.set(0, wallH / 2, endZ);
  group.add(farWall);

  const farRail = new THREE.Mesh(new THREE.BoxGeometry(endSpanX + 0.06, 0.08, 0.28), railMat);
  farRail.position.set(0, wallH + 0.04, endZ);
  group.add(farRail);
}

function addSideStands(THREE, group) {
  const tiers = 4;
  const startZ = -2.5;
  const endZ = SHEET.length + 2.2;
  const spanZ = endZ - startZ;
  const midZ = (startZ + endZ) / 2;

  const matA = new THREE.MeshStandardMaterial({ color: 0x354f5e, roughness: 0.9, metalness: 0.04 });
  const matB = new THREE.MeshStandardMaterial({ color: 0x263c49, roughness: 0.92, metalness: 0.04 });

  for (const side of [-1, 1]) {
    for (let t = 0; t < tiers; t += 1) {
      const tierH = 0.62;
      const tierW = 1.05;
      const y = 0.95 + t * 0.58;
      const x = side * (6.45 + t * 1.02);
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(tierW, tierH, spanZ),
        t % 2 === 0 ? matA : matB,
      );
      bench.position.set(x, y, midZ);
      group.add(bench);
    }
  }

  // Far end-zone tiered seating behind the far dasher wall.
  for (let t = 0; t < 3; t += 1) {
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(11.6, 0.62, 1.05),
      t % 2 === 0 ? matA : matB,
    );
    bench.position.set(0, 0.95 + t * 0.58, SHEET.length + 3.0 + t * 1.05);
    group.add(bench);
  }
}

function addCeilingTrusses(THREE, group) {
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x21313d,
    roughness: 0.55,
    metalness: 0.45,
  });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xf4fcff });

  const spanX = 21.8;
  const trussY = 9.2;
  const colX = spanX / 2;

  for (const z of [12, 26, 40]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.24, 0.34), steelMat);
    beam.position.set(0, trussY, z);
    group.add(beam);

    // Sleek linear LED bar mounted flush underneath each truss.
    const led = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.18), ledMat);
    led.position.set(0, trussY - 0.15, z);
    group.add(led);

    // Side columns anchoring the truss cleanly to the arena perimeter.
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, trussY, 0.32), steelMat);
      col.position.set(side * colX, trussY / 2, z);
      group.add(col);
    }
  }

  // Clean overhead point lights aligned with the trusses (no floating spheres).
  for (const z of [14, SHEET.hackToTee]) {
    const light = new THREE.PointLight(0xeef9ff, 260, 52, 1.8);
    light.position.set(0, trussY - 0.5, z);
    group.add(light);
  }
}

function addScoreboardMount(THREE, group) {
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x182530,
    roughness: 0.5,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x39b5c8,
    roughness: 0.35,
    metalness: 0.25,
  });

  const sbY = 5.6;
  const sbZ = SHEET.length + 2.05;

  const housing = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.75, 0.24), bezelMat);
  housing.position.set(0, sbY, sbZ);
  group.add(housing);

  const bottomTrim = new THREE.Mesh(new THREE.BoxGeometry(6.04, 0.08, 0.28), trimMat);
  bottomTrim.position.set(0, sbY - 1.38, sbZ);
  group.add(bottomTrim);

  // Twin vertical hanger struts up to the ceiling line.
  for (const x of [-2.1, 2.1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.12), bezelMat);
    strut.position.set(x, sbY + 3.15, sbZ);
    group.add(strut);
  }
}

export function buildArena(THREERef = globalThis.THREE) {
  const THREE = THREERef ?? globalThis.THREE;
  if (!THREE) {
    throw new Error('buildArena requires a THREE namespace');
  }
  const group = new THREE.Group();
  group.name = 'curling-arena';

  // Outer arena floor slab.
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.25, SHEET.length + 24),
    new THREE.MeshStandardMaterial({
      color: COLORS.arenaDark,
      roughness: 0.96,
      metalness: 0.02,
    }),
  );
  floor.position.set(0, -0.18, SHEET.length / 2);
  group.add(floor);

  // Clean recessed ice-side walkway apron.
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(11.4, 0.08, SHEET.length + 4.8),
    new THREE.MeshStandardMaterial({
      color: 0x627c8a,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  apron.position.set(0, -0.05, SHEET.length / 2);
  group.add(apron);

  // Subtle architectural arena shell enclosing the full WCF sheet.
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(22.4, 11.5, SHEET.length + 22),
    new THREE.MeshStandardMaterial({
      color: COLORS.arenaLight,
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
    }),
  );
  shell.position.set(0, 5.6, SHEET.length / 2);
  group.add(shell);

  addPerimeterDashers(THREE, group);
  addSideStands(THREE, group);
  addCeilingTrusses(THREE, group);
  addScoreboardMount(THREE, group);

  const ambient = new THREE.AmbientLight(0xd4e6f0, 0.9);
  group.add(ambient);

  const rim = new THREE.DirectionalLight(0xdff6ff, 0.9);
  rim.position.set(-8, 12, SHEET.hackToTee - 10);
  group.add(rim);

  return group;
}
