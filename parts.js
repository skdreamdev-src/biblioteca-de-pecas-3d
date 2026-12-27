import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V2 = (x, y) => new THREE.Vector2(x, y);

export const MAT = {
  steel: new THREE.MeshStandardMaterial({ color: 0xb9c0bd, metalness: 0.85, roughness: 0.34 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x59635f, metalness: 0.8, roughness: 0.42 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd2a458, metalness: 0.9, roughness: 0.3 }),
  cast: new THREE.MeshStandardMaterial({ color: 0x3f7565, metalness: 0.3, roughness: 0.55 }),
};
const edgeMat = new THREE.LineBasicMaterial({ color: 0x081512, transparent: true, opacity: 0.55 });
export const hotMat = new THREE.LineBasicMaterial({ color: 0xff6a3d, depthTest: false, transparent: true });

function circle(r, x = 0, y = 0) { return new THREE.Path().absarc(x, y, r, 0, TAU, true); }
function disc(r, holes = []) { const s = new THREE.Shape().absarc(0, 0, r, 0, TAU, false); s.holes.push(...holes); return s; }
function poly(pts) { return new THREE.Shape(pts.map(p => V2(...p))); }
function roundRect(w, h, r) {
  const x = w / 2, y = h / 2, s = new THREE.Shape();
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
function extrude(shape, depth, z = 0, chamfer = 0) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * chamfer, curveSegments: 40, bevelEnabled: chamfer > 0,
    bevelThickness: chamfer, bevelSize: chamfer, bevelOffset: -chamfer, bevelSegments: 1,
  });
  g.translate(0, 0, z + chamfer);
  return toCreasedNormals(g, 0.45);
}
function lathe(pts) {
  const g = new THREE.LatheGeometry(pts.map(p => V2(Math.max(p[0], 0.001), p[1])), 72);
  g.rotateX(Math.PI / 2);
  return toCreasedNormals(g, 0.45);
}
function solid(geo, mat = MAT.steel, keepEdge) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  let e = new THREE.EdgesGeometry(geo, 25);
  if (keepEdge) {
    const p = e.attributes.position, out = [];
    for (let i = 0; i < p.count; i += 2) {
      const a = [p.getX(i), p.getY(i), p.getZ(i)], b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
      if (keepEdge(a, b)) out.push(...a, ...b);
    }
    e = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  }
  const l = new THREE.LineSegments(e, edgeMat); l.name = 'edges';
  m.add(l);
  return m;
}
function loop(path, z, place) {
  const pts = path.getPoints(48).map(p => new THREE.Vector3(p.x, p.y, z));
  if (place) pts.forEach(p => p.applyMatrix4(place));
  const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), hotMat);
  l.renderOrder = 5; l.name = 'hot';
  return l;
}
const group = (...o) => { const g = new THREE.Group(); g.add(...o.flat().filter(Boolean)); return g; };

// ---- engrenagem de perfil evolvente (angulo de pressao 20 graus)
export function gearShape(z, m, cut = z, holes = []) {
  const r = m * z / 2, rb = r * Math.cos(Math.PI / 9), ra = r + m, rf = r - 1.25 * m;
  const inv = a => Math.tan(a) - a;
  const half = q => Math.PI / (2 * z) - 0.004 + inv(Math.PI / 9) - inv(Math.acos(Math.min(1, rb / Math.max(q, rb))));
  const radii = Array.from({ length: 9 }, (_, i) => rf + (ra - rf) * i / 8);
  const at = (q, a) => V2(q * Math.cos(a), q * Math.sin(a));
  const pts = [], step = TAU / z;
  for (let i = 0; i < z; i++) {
    const a = i * step, b = a + step;
    if (i < cut) {
      [...radii].reverse().forEach(q => pts.push(at(q, a + half(q))));
      radii.forEach(q => pts.push(at(q, b - half(q))));
    } else for (let k = 0; k <= 5; k++) pts.push(at(ra, a + half(ra) + (step - 2 * half(ra)) * k / 5));
  }
  const s = new THREE.Shape(pts); s.holes.push(...holes); return s;
}
function keyedBore(r, w, d) {
  const a = Math.asin(w / 2 / r), p = new THREE.Path();
  p.absarc(0, 0, r, Math.PI / 2 + a, Math.PI / 2 - a + TAU, false);
  p.lineTo(w / 2, r + d); p.lineTo(-w / 2, r + d); p.closePath();
  return p;
}

// ---- pecas
const ringHoles = () => Array.from({ length: 6 }, (_, i) => circle(5.5, 46 * Math.cos(i * TAU / 6), 46 * Math.sin(i * TAU / 6)));
const flange = {
  id: 'flange', name: 'Flange com cubo', level: 'Básico', upright: true,
  steps: [
    ['Esboço', 'Círculo Ø120', () => loop(circle(60), 0)],
    ['Extrusão', '14 mm', () => group(solid(extrude(disc(60), 14)), loop(circle(60), 14)), true],
    ['Ressalto', 'Ø64 × 30 mm', () => group(solid(extrude(disc(60), 14)), solid(extrude(disc(32), 30, 14)), loop(circle(32), 44), loop(circle(32), 14))],
    ['Furo central', 'Ø36 passante', () => group(solid(extrude(disc(60, [circle(18)]), 14)), solid(extrude(disc(32, [circle(18)]), 30, 14)), loop(circle(18), 44), loop(circle(18), 0))],
    ['Padrão circular', '6 furos Ø11 em Ø92', () => group(solid(extrude(disc(60, [circle(18), ...ringHoles()]), 14)), solid(extrude(disc(32, [circle(18)]), 30, 14)), ringHoles().map(h => loop(h, 14)))],
    ['Chanfro', '1,5 mm × 45°', () => group(solid(extrude(disc(60, [circle(18), ...ringHoles()]), 14, 0, 1.5)), solid(extrude(disc(32, [circle(18)]), 32, 12, 1.5)), loop(circle(60), 12.5), loop(circle(32), 42.5))],
  ],
};

const wallM = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 30, 0);
const ribM = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)).setPosition(-5, 0, 0);
const wallShape = hole => {
  const s = new THREE.Shape();
  s.moveTo(-37, 12).lineTo(37, 12).lineTo(28, 62).absarc(0, 62, 28, 0, Math.PI, false).lineTo(-37, 12);
  if (hole) s.holes.push(circle(15, 0, 62));
  return s;
};
const ribShape = () => poly([[-20, 12], [18, 12], [18, 42]]);
const baseHoles = () => [circle(5.5, -31, -12), circle(5.5, 31, -12)];
const bracket = ({ holes, wall, bore, rib }) => {
  const b = roundRect(90, 60, 8); if (holes) b.holes.push(...baseHoles());
  return [solid(extrude(b, 12)),
    wall && solid(extrude(wallShape(bore), 12).applyMatrix4(wallM)),
    rib && solid(extrude(ribShape(), 10).applyMatrix4(ribM))];
};
const suporte = {
  id: 'suporte', name: 'Suporte com nervura', level: 'Básico', upright: true,
  steps: [
    ['Esboço', 'Retângulo 90 × 60, R8', () => loop(roundRect(90, 60, 8), 0)],
    ['Extrusão', 'Base de 12 mm', () => group(bracket({}), loop(roundRect(90, 60, 8), 12)), true],
    ['Extrusão', 'Parede de 12 mm', () => group(bracket({ wall: 1 }), loop(wallShape(), 12, wallM))],
    ['Furo', 'Ø30 passante', () => group(bracket({ wall: 1, bore: 1 }), loop(circle(15, 0, 62), 12, wallM))],
    ['Nervura', '10 mm de espessura', () => group(bracket({ wall: 1, bore: 1, rib: 1 }), loop(ribShape(), 0, ribM), loop(ribShape(), 10, ribM))],
    ['Furos de fixação', '2 × Ø11', () => group(bracket({ wall: 1, bore: 1, rib: 1, holes: 1 }), baseHoles().map(h => loop(h, 12)))],
  ],
};

const Z = v => v - 90;
const shaftPts = c => [[0, 0], [12 - c, 0], [12, c], [12, 30], [17, 30], [17, 80], [22, 80], [22, 95], [17, 95], [17, 100]];
const shaftEnd = c => [[17, 132], [17, 140], [12, 140], [12, 180 - c], [12 - c, 180], [0, 180]];
const latheZ = pts => lathe(pts.map(([r, z]) => [r, Z(z)]));
function notch() {
  const a = Math.asin(4 / 17), s = new THREE.Shape();
  s.absarc(0, 0, 17, Math.PI / 2 + a, Math.PI / 2 - a + TAU, false); s.lineTo(4, 12); s.lineTo(-4, 12); s.closePath(); return s;
}
const slot = () => poly([[-4, 12], [4, 12], [4, 16.5], [-4, 16.5]]);
const seam = zs => (a, b) => !(zs.some(z => Math.abs(a[2] - z) < 0.01 && Math.abs(b[2] - z) < 0.01) && Math.hypot(a[0], a[1]) > 16.9 && Math.hypot(b[0], b[1]) > 16.9);
const shaft = (c, key) => key
  ? [solid(latheZ([...shaftPts(c), [0, 100]]), MAT.steel, seam([Z(100)])), solid(extrude(notch(), 32, Z(100)), MAT.steel, seam([Z(100), Z(132)])), solid(latheZ([[0, 132], ...shaftEnd(c)]), MAT.steel, seam([Z(132)]))]
  : [solid(latheZ([...shaftPts(c), ...shaftEnd(c)]))];
const halfProfile = () => {
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
  return loop(poly([...shaftPts(0), ...shaftEnd(0)].map(([r, z]) => [r, Z(z)])), 0, m);
};
const eixo = {
  id: 'eixo', name: 'Eixo escalonado', level: 'Intermediário', upright: false,
  steps: [
    ['Esboço', 'Meio perfil, 180 mm', halfProfile],
    ['Revolução', '360° no eixo Z', () => group(shaft(0), halfProfile())],
    ['Chanfro', '2 mm × 45° nas pontas', () => group(shaft(2), loop(circle(12), Z(2)), loop(circle(12), Z(178)))],
    ['Rasgo de chaveta', '8 × 32 × 5 mm', () => group(shaft(2, true), loop(slot(), Z(100)), loop(slot(), Z(132)))],
  ],
};

const lite = () => Array.from({ length: 5 }, (_, i) => circle(5, 23.5 * Math.cos(i * TAU / 5 + 0.31), 23.5 * Math.sin(i * TAU / 5 + 0.31)));
const gearSolid = (cut, holes = [], ch = 0) => solid(extrude(cut ? gearShape(20, 4, cut, holes) : disc(44, holes), 20, 0, ch), MAT.brass);
const engrenagem = {
  id: 'engrenagem', name: 'Engrenagem reta', level: 'Intermediário', upright: true,
  steps: [
    ['Esboço', 'Círculo Ø88', () => loop(circle(44), 0)],
    ['Extrusão', '20 mm', () => group(gearSolid(0), loop(circle(44), 20)), true],
    ['Corte do dente', 'Módulo 4, evolvente 20°', () => group(gearSolid(1), loop(gearShape(20, 4, 1), 20))],
    ['Padrão circular', '20 dentes', () => group(gearSolid(20), loop(gearShape(20, 4), 20))],
    ['Furo e chaveta', 'Ø24, rasgo de 8 mm', () => group(gearSolid(20, [keyedBore(12, 8, 3.5)]), loop(keyedBore(12, 8, 3.5), 20))],
    ['Furos de alívio', '5 × Ø10', () => group(gearSolid(20, [keyedBore(12, 8, 3.5), ...lite()]), lite().map(h => loop(h, 20)))],
  ],
};

// ---- redutor 2:1 (18 e 36 dentes, modulo 4, entre-eixos 108 mm)
export function buildReducer() {
  const root = new THREE.Group(), items = [];
  const add = (key, obj, home, off) => {
    obj.userData = { key, home: new THREE.Vector3(...home), off: new THREE.Vector3(...off) };
    obj.position.set(...home); root.add(obj); items.push(obj); return obj;
  };
  const C = 108, spin = [];
  const base = roundRect(212, 116, 10);
  add('Base', solid(extrude(base, 14, 0, 1.5).rotateX(-Math.PI / 2), MAT.cast), [C / 2, -108, 0], [0, -46, 0]);

  const pillar = () => {
    const s = new THREE.Shape();
    s.moveTo(-36, -94).lineTo(36, -94).lineTo(36, -82).lineTo(24, -78).lineTo(30, 0).absarc(0, 0, 30, 0, Math.PI, false).lineTo(-24, -78).lineTo(-36, -82).closePath();
    s.holes.push(circle(22)); return solid(extrude(s, 14, -7, 1), MAT.cast);
  };
  const bearing = () => {
    const g = group(solid(extrude(disc(22, [circle(18.6)]), 12, -6, 0.6)), solid(extrude(disc(15.4, [circle(12)]), 12, -6, 0.6)));
    const ball = new THREE.SphereGeometry(3.2, 24, 16);
    for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(ball, MAT.steel); b.position.set(17 * Math.cos(i * TAU / 9), 17 * Math.sin(i * TAU / 9), 0); g.add(b); }
    return g;
  };
  const bolt = () => {
    const hex = poly(Array.from({ length: 6 }, (_, i) => [6 * Math.cos(i * TAU / 6), 6 * Math.sin(i * TAU / 6)]));
    return group(solid(extrude(hex, 5, 0, 0.5), MAT.dark), solid(extrude(disc(3.2), 22, -22), MAT.dark)).rotateX(-Math.PI / 2);
  };
  for (const x of [0, C]) for (const s of [1, -1]) {
    add('Mancais', pillar(), [x, 0, 38 * s], [0, 0, 78 * s]);
    add('Rolamentos', bearing(), [x, 0, 38 * s], [0, 0, 46 * s]);
    for (const dx of [-30, 30]) add('Parafusos', bolt(), [x + dx, -83, 38 * s], [0, 44, 78 * s]);
  }
  const web = Array.from({ length: 6 }, (_, i) => circle(12, 42 * Math.cos(i * TAU / 6), 42 * Math.sin(i * TAU / 6)));
  const mk = (z, x, holes, dir) => {
    const g = group(solid(extrude(gearShape(z, 4, z, [circle(12), ...holes]), 26, -13, 0.7), MAT.brass), solid(extrude(disc(20, [circle(12)]), 44, -22, 0.8), MAT.brass));
    add(z === 18 ? 'Pinhão' : 'Coroa', g, [x, 0, 0], [0, 58, 0]); spin.push([g, dir]);
    const len = 130, sh = group(solid(extrude(disc(12), len, -len / 2, 1.5)), solid(extrude(poly([[-3, 10], [3, 10], [3, 13.5], [-3, 13.5]]), 18, 45), MAT.dark));
    if (dir[0] < 0) sh.children.forEach(c => { c.geometry = c.geometry.clone().rotateY(Math.PI); c.children[0].geometry = c.children[0].geometry.clone().rotateY(Math.PI); });
    add('Eixos', sh, [x, 0, dir[0] > 0 ? 16 : -16], [0, 0, dir[0] > 0 ? 150 : -150]); spin.push([sh, dir]);
  };
  mk(18, 0, [], [1, 0]);
  mk(36, C, web, [-0.5, Math.PI + Math.PI / 36]);
  root.children.forEach(o => { o.position.x -= C / 2; o.userData.home.x -= C / 2; });
  return {
    root, items,
    explode(t) { items.forEach(o => o.position.copy(o.userData.home).addScaledVector(o.userData.off, t)); },
    turn(a) { spin.forEach(([o, [k, p]]) => { o.rotation.z = a * k + p; }); },
    focus(key) { items.forEach(o => o.traverse(m => { if (m.name === 'edges') m.material = o.userData.key === key ? hotMat : edgeMat; })); },
  };
}
const redutor = {
  id: 'redutor', name: 'Redutor 2:1', level: 'Avançado', assembly: true,
  steps: [['Base', '212 × 116 mm'], ['Mancais', '4 peças'], ['Rolamentos', '4 peças, 9 esferas cada'], ['Eixos', '2 × Ø24 mm'], ['Pinhão', '18 dentes'], ['Coroa', '36 dentes'], ['Parafusos', '8 peças sextavadas']],
};

export const PARTS = [flange, suporte, eixo, engrenagem, redutor];
