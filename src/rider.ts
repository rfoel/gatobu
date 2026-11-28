// O gato caramelo (de óculos de aviador e lenço vermelho) montado no urubu.
// Coordenadas locais: o urubu olha para -z (para onde se voa), y = 0 é o centro do corpo dele.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cel, col, compact, mesh, outlineMat } from './toon';

const OUTLINE = outlineMat(0x2e2228, 0.018);

const C = {
  feather: 0x34303a,
  featherLight: 0x5a4a48,
  skin: 0x6a6266,
  beak: 0xeee4cf,
  patch: 0xd8d2c8,
  leg: 0x9a948c,
  cat: 0xe8994a,
  catDark: 0xc0702e,
  cream: 0xf8e6c6,
  pink: 0xee8a98,
  eye: 0x2a1e22,
  white: 0xffffff,
  scarf: 0xd94b3b,
  goggle: 0x7a4f2e,
  glass: 0x9fd6e0,
};

function limb(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 10), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

function sphere(r: number, color: number, x: number, y: number, z: number, s: [number, number, number] = [1, 1, 1], seg = 18): THREE.Mesh {
  const m = mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), col(color));
  m.position.set(x, y, z);
  m.scale.set(...s);
  return m;
}

export class Rider {
  readonly root = new THREE.Group();
  /** Inclina nas curvas e ao subir/descer. */
  readonly body = new THREE.Group();
  private wings: { s: number; shoulder: THREE.Group; hand: THREE.Group }[] = [];
  private tail: THREE.Group[] = [];
  private scarfTails: THREE.Mesh[] = [];
  private catHead = new THREE.Group();
  private cat = new THREE.Group();
  private urubuHead = new THREE.Group();
  private phase = 0;

  constructor() {
    this.root.add(this.body);
    this.buildUrubu();
    this.buildCat();
    compact(this.body, OUTLINE);
  }

  private buildUrubu() {
    const b = this.body;
    // corpo
    b.add(sphere(0.5, C.feather, 0, 0, 0, [0.84, 0.74, 1.5], 22));
    // peito um pouco mais claro
    b.add(sphere(0.3, C.featherLight, 0, -0.06, -0.42, [1.05, 0.95, 1.1]));
    // pescoço pelado e cabeça cinza enrugada
    b.add(limb(new THREE.Vector3(0, 0.06, -0.6), new THREE.Vector3(0, 0.2, -0.86), 0.12, col(C.skin)));
    // gola de penas
    const ruff = mesh(new THREE.TorusGeometry(0.15, 0.07, 8, 16), col(C.feather));
    ruff.position.set(0, 0.08, -0.62);
    ruff.rotation.x = 1.2;
    b.add(ruff);
    const h = this.urubuHead;
    h.position.set(0, 0.27, -0.98);
    b.add(h);
    h.add(sphere(0.2, C.skin, 0, 0, 0, [1, 0.92, 1.15]));
    // rugas
    for (const y of [0.1, 0.15]) {
      const w = mesh(new THREE.TorusGeometry(0.15, 0.012, 4, 16, Math.PI), col(0x564e52));
      w.position.set(0, y - 0.02, -0.02);
      w.rotation.x = -0.4;
      w.scale.set(1, 1, 0.9);
      h.add(w);
    }
    // bico de marfim com a ponta curva
    const beakBase = mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.16, 12), col(0x4a4245));
    beakBase.rotation.x = Math.PI / 2;
    beakBase.position.set(0, -0.02, -0.2);
    h.add(beakBase);
    const beak = mesh(new THREE.ConeGeometry(0.068, 0.24, 12), col(C.beak));
    beak.rotation.x = -Math.PI / 2;
    beak.position.set(0, -0.02, -0.38);
    h.add(beak);
    const hook = limb(new THREE.Vector3(0, -0.02, -0.45), new THREE.Vector3(0, -0.08, -0.5), 0.028, col(C.beak));
    h.add(hook);
    // olhos grandes de desenho
    for (const s of [-1, 1]) {
      h.add(sphere(0.06, C.white, s * 0.11, 0.07, -0.13, [1, 1.1, 0.8]));
      h.add(sphere(0.036, C.eye, s * 0.125, 0.07, -0.175, [1, 1.15, 0.6]));
      const hl = sphere(0.012, C.white, s * 0.115, 0.095, -0.2);
      hl.userData.noOutline = true;
      h.add(hl);
      // sobrancelha marrenta
      const brow = mesh(new RoundedBoxGeometry(0.1, 0.025, 0.03, 1, 0.01), col(0x2a2428));
      brow.position.set(s * 0.11, 0.15, -0.15);
      brow.rotation.z = s * 0.35;
      h.add(brow);
    }

    // asas: ombro → mão, com as "pontas dos dedos" (penas primárias) e a mancha clara
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.34, 0.16, -0.18);
      b.add(shoulder);
      const inner = mesh(new RoundedBoxGeometry(1.0, 0.08, 0.82, 2, 0.035), col(C.feather));
      inner.position.set(s * 0.48, 0, 0.04);
      shoulder.add(inner);
      // penas cobertoras em degrau
      const cov = mesh(new RoundedBoxGeometry(0.9, 0.05, 0.4, 2, 0.02), col(C.featherLight));
      cov.position.set(s * 0.46, 0.05, -0.14);
      shoulder.add(cov);
      const hand = new THREE.Group();
      hand.position.set(s * 0.96, 0, 0.02);
      shoulder.add(hand);
      const outer = mesh(new RoundedBoxGeometry(0.5, 0.07, 0.7, 2, 0.03), col(C.feather));
      outer.position.set(s * 0.24, 0, 0.04);
      hand.add(outer);
      const patch = mesh(new RoundedBoxGeometry(0.34, 0.02, 0.4, 1, 0.01), col(C.patch));
      patch.position.set(s * 0.3, -0.04, 0.02);
      hand.add(patch);
      for (let i = 0; i < 5; i++) {
        const f = mesh(new RoundedBoxGeometry(0.46, 0.04, 0.1, 1, 0.02), col(i % 2 ? C.feather : 0x2b2830));
        const a = (i - 2) * 0.16;
        f.position.set(s * (0.62 + Math.cos(a) * 0.04), 0, 0.04 + Math.sin(a) * 0.5 - 0.02);
        f.rotation.y = -s * a * 0.9;
        hand.add(f);
      }
      this.wings.push({ s, shoulder, hand });
    }
    // cauda em leque
    const tail = mesh(new RoundedBoxGeometry(0.62, 0.05, 0.6, 2, 0.02), col(C.feather));
    tail.position.set(0, 0.04, 0.92);
    tail.rotation.x = -0.1;
    b.add(tail);
    // pés recolhidos
    for (const s of [-1, 1]) b.add(limb(new THREE.Vector3(s * 0.14, -0.3, 0.3), new THREE.Vector3(s * 0.14, -0.34, 0.6), 0.04, col(C.leg)));
  }

  private buildCat() {
    const c = this.cat;
    c.position.set(0, 0.32, 0.12);
    this.body.add(c);
    // corpo sentado (inclinado para a frente, agarrado)
    c.add(sphere(0.3, C.cat, 0, 0.2, 0.08, [0.95, 0.85, 1.15]));
    c.add(sphere(0.2, C.cream, 0, 0.18, -0.2, [1, 1, 0.8]));
    // listras nas costas
    for (let i = 0; i < 3; i++) {
      const st = mesh(new THREE.TorusGeometry(0.25 - i * 0.02, 0.025, 6, 16, Math.PI), col(C.catDark));
      st.position.set(0, 0.2, 0.08 + i * 0.12);
      st.scale.set(1.08, 1, 1);
      c.add(st);
    }
    // patas da frente agarrando o pescoço do urubu
    for (const s of [-1, 1]) {
      c.add(limb(new THREE.Vector3(s * 0.15, 0.2, -0.22), new THREE.Vector3(s * 0.12, 0.0, -0.45), 0.065, col(C.cat)));
      c.add(sphere(0.07, C.cream, s * 0.12, -0.02, -0.48, [1, 0.8, 1.1]));
      // patas de trás
      c.add(sphere(0.09, C.cream, s * 0.25, 0.02, 0.22, [0.9, 0.6, 1.3]));
    }
    // lenço vermelho
    const scarf = mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 18), col(C.scarf));
    scarf.position.set(0, 0.42, -0.12);
    scarf.rotation.x = Math.PI / 2 - 0.3;
    c.add(scarf);
    for (const s of [-1, 1]) {
      const t = mesh(new RoundedBoxGeometry(0.1, 0.03, 0.34, 1, 0.012), col(C.scarf));
      t.geometry.translate(0, 0, 0.17);
      t.position.set(s * 0.05, 0.45, 0.03);
      t.userData.animated = true;
      c.add(t);
      this.scarfTails.push(t);
    }
    // cabeça
    const h = this.catHead;
    h.position.set(0, 0.62, -0.16);
    c.add(h);
    h.add(sphere(0.27, C.cat, 0, 0, 0, [1.1, 0.95, 1]));
    // bochechas e focinho
    for (const s of [-1, 1]) h.add(sphere(0.085, C.cream, s * 0.07, -0.08, -0.21, [1.1, 0.85, 0.8]));
    h.add(sphere(0.03, C.pink, 0, -0.03, -0.27, [1.2, 0.8, 0.8]));
    // listras na testa
    for (const x of [-0.07, 0, 0.07]) {
      const st = mesh(new RoundedBoxGeometry(0.03, 0.12, 0.03, 1, 0.012), col(C.catDark));
      st.position.set(x, 0.17, -0.2);
      st.rotation.x = -0.6;
      h.add(st);
    }
    // olhos de anime
    for (const s of [-1, 1]) {
      h.add(sphere(0.07, C.eye, s * 0.11, 0.03, -0.22, [0.8, 1.15, 0.5]));
      const hl = sphere(0.022, C.white, s * 0.1, 0.07, -0.255);
      hl.userData.noOutline = true;
      h.add(hl);
      // orelhas
      const ear = mesh(new THREE.ConeGeometry(0.11, 0.2, 4), col(C.cat));
      ear.position.set(s * 0.16, 0.24, 0);
      ear.rotation.set(0, Math.PI / 4, s * -0.35);
      h.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.06, 0.12, 4), col(C.pink));
      inner.position.set(s * 0.155, 0.22, -0.045);
      inner.rotation.set(-0.2, Math.PI / 4, s * -0.35);
      inner.userData.noOutline = true;
      h.add(inner);
      // bigodes
      for (const dy of [-0.06, -0.1]) {
        const w = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 4), col(0xfbf4e6), false);
        w.rotation.z = Math.PI / 2 + s * (dy + 0.08) * 1.5;
        w.position.set(s * 0.2, dy, -0.2);
        w.userData.noOutline = true;
        h.add(w);
      }
      // óculos de aviador na testa
      const ring = mesh(new THREE.TorusGeometry(0.065, 0.022, 8, 16), col(C.goggle));
      ring.position.set(s * 0.09, 0.18, -0.19);
      ring.rotation.x = 0.75;
      h.add(ring);
      const glass = mesh(new THREE.CircleGeometry(0.06, 16), cel({ color: C.glass, emissive: 0x2a5560, emissiveIntensity: 0.4 }));
      glass.position.set(s * 0.09, 0.183, -0.195);
      glass.rotation.set(0.75, Math.PI, 0);
      glass.userData.noOutline = true;
      h.add(glass);
    }
    const strap = mesh(new THREE.TorusGeometry(0.28, 0.018, 6, 28), col(C.goggle));
    strap.position.set(0, 0.1, 0);
    strap.rotation.x = -0.82;
    strap.scale.set(1.1, 1, 1);
    h.add(strap);
    // rabo: corrente de segmentos que balança
    let parent: THREE.Object3D = c;
    let pos = new THREE.Vector3(0, 0.12, 0.38);
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Group();
      seg.position.copy(pos);
      parent.add(seg);
      const len = 0.13;
      const r = 0.055 - i * 0.004;
      const m = mesh(new THREE.CapsuleGeometry(r, len, 4, 8), col(i === 5 ? C.catDark : i % 2 ? C.catDark : C.cat));
      m.rotation.x = Math.PI / 2;
      m.position.z = len / 2;
      seg.add(m);
      seg.rotation.x = i === 0 ? 0.5 : -0.22;
      this.tail.push(seg);
      parent = seg;
      pos = new THREE.Vector3(0, 0, len);
    }
  }

  /**
   * @param flap quão forte bate as asas (1 normal, >1 subindo)
   * @param bank inclinação lateral (rad)
   * @param pitch nariz para cima (+) ou para baixo (-)
   */
  update(dt: number, t: number, flap: number, bank: number, pitch: number, glide = false) {
    this.phase += dt * (glide ? 3 : 7 + flap * 3);
    const p = this.phase;
    const amp = glide ? 0.08 : 0.42 + 0.15 * flap;
    for (const w of this.wings) {
      w.shoulder.rotation.z = w.s * (Math.sin(p) * amp + 0.12);
      w.hand.rotation.z = w.s * (Math.sin(p - 0.9) * amp * 0.9 + 0.05);
      w.shoulder.rotation.x = Math.sin(p + 1.2) * 0.08;
    }
    this.body.position.y = -Math.sin(p) * 0.06;
    this.body.rotation.z = bank;
    this.body.rotation.x = pitch;
    this.urubuHead.rotation.y = Math.sin(t * 0.9) * 0.15;
    this.urubuHead.rotation.z = -bank * 0.4;
    this.cat.rotation.z = -bank * 0.5;
    this.catHead.rotation.y = Math.sin(t * 1.3 + 1) * 0.2;
    this.catHead.rotation.z = Math.sin(t * 0.7) * 0.06 - bank * 0.3;
    this.tail.forEach((s, i) => {
      s.rotation.y = Math.sin(t * 3 - i * 0.6) * 0.22;
      if (i > 0) s.rotation.x = -0.22 + Math.sin(t * 2.2 - i * 0.5) * 0.08 - pitch * 0.3;
    });
    this.scarfTails.forEach((m, i) => {
      m.rotation.x = 0.25 + Math.sin(t * 18 + i * 2) * 0.18 - pitch * 0.5;
      m.rotation.y = (i ? 1 : -1) * 0.25 + Math.sin(t * 14 + i) * 0.12;
    });
  }

  /** Pose de batida: asas abertas para cima. */
  crashPose(k: number) {
    for (const w of this.wings) {
      w.shoulder.rotation.z = w.s * (0.9 * k);
      w.hand.rotation.z = w.s * 0.6 * k;
    }
    this.catHead.rotation.x = -0.4 * k;
  }
}
