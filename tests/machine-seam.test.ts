import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Machine } from '../src/ui3d/machine';

// 自动麻将机的升降板：停在上面时四周的缝要盖住（不然桌上露出几道黑线），沉下去时打开
const RECTS = [
  { x: 0, z: 9.45, hx: 8.66, hz: 0.68 },
  { x: 9.45, z: 0, hx: 0.68, hz: 8.66 },
  { x: 0, z: -9.45, hx: 8.66, hz: 0.68 },
  { x: -9.45, z: 0, hx: 0.68, hz: 8.66 },
];

const seams = (m: Machine) =>
  m.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && !(o.geometry instanceof THREE.BoxGeometry) && o.position.y > 0 && o.position.y < 0.05);

describe('自动麻将机升降板的缝', () => {
  it('升降板齐平时缝盖着，盖子和桌布、升降板接成一整块', () => {
    const m = new Machine();
    const felt = new THREE.MeshStandardMaterial();
    m.build(RECTS, felt, 11, 3, false);
    const covers = seams(m).filter((s) => s.material === felt);
    expect(covers).toHaveLength(4);
    expect(covers.every((s) => s.visible)).toBe(true);
    // 缝的盖子外圈压到桌布上挖的洞外面（桌角两家牌山只隔 0.11，洞往外扩 0.11 × 0.45），
    // 里圈盖住升降板的边，两道接缝都不漏
    const box = new THREE.Box3().setFromObject(covers[3]);
    const hole = -9.45 - 0.68 - 0.0495;
    expect(box.min.x).toBeLessThan(hole - 0.005);
    expect(box.max.z).toBeGreaterThan(8.66 + 0.0495 + 0.005);
    const ring = covers[3].geometry.getAttribute('position');
    // 左半边的顶点只有两种 x：外圈（洞外面）和里圈；升降板顶面左边在 hole + SEAM(0.03) 处，里圈要在它右边（盖住板子的边）
    const left = new Set<number>();
    for (let i = 0; i < ring.count; i++) if (ring.getX(i) < -9.45) left.add(+ring.getX(i).toFixed(4));
    expect(left.size).toBe(2);
    expect(Math.max(...left)).toBeGreaterThan(hole + 0.03 + 0.005);
  });

  it('升降板沉下去时缝打开，升回来卡住以后又盖上', () => {
    const m = new Machine();
    const felt = new THREE.MeshStandardMaterial();
    m.build(RECTS, felt, 11, 3, false);
    const covers = seams(m).filter((s) => s.material === felt);
    const tile = new THREE.Object3D();
    tile.position.set(-9.45, 0.4, 0);
    const ready = m.sweep([tile], 0);
    m.update(ready);
    expect(m.plateY).toBeLessThan(-0.5);
    expect(covers.every((s) => !s.visible)).toBe(true);
    const lead = m.rise(ready, ready);
    m.update(ready + lead + 0.5);
    expect(m.plateY).toBe(0);
    expect(covers.every((s) => s.visible)).toBe(true);
  });
});
