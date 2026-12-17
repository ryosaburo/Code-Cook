import * as THREE from 'three';

const WIRE = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.8, roughness: 0.25 });
const GRIP = new THREE.MeshStandardMaterial({ color: 0x2f6f6a, roughness: 0.5 });

/** 泡立て器。原点は先端の下 */
export function createWhisk(): THREE.Group {
  const whisk = new THREE.Group();
  const head = new THREE.Group();
  const loop = new THREE.TorusGeometry(0.24, 0.016, 8, 32);
  for (let i = 0; i < 4; i++) {
    const wire = new THREE.Mesh(loop, WIRE);
    wire.scale.y = 1.7;
    wire.rotation.y = (i * Math.PI) / 4;
    head.add(wire);
  }
  head.position.y = 0.42;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.8, 16), GRIP);
  handle.position.y = 1.2;
  whisk.add(head, handle);
  return whisk;
}
