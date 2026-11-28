// Estilo anime/aquarela (o mesmo do Kaitenmate e da Retrucada): cel shading (luz em duas cores chapadas com
// corte nítido) e contorno fino colorido por casco invertido.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

{
  const C = THREE.ShaderChunk as Record<string, string>;
  const src = C.lights_physical_pars_fragment;
  C.lights_physical_pars_fragment = src
    .replace(
      /(void RE_Direct_Physical\([^{]*\{\s*float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);)/,
      '$1\n\tdotNL = smoothstep( 0.12, 0.16, dotNL );',
    )
    .replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += 0.2 * irradiance * specularBRDF');
}

export function cel(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.12, ...params });
}

const celCache = new Map<number, THREE.MeshStandardMaterial>();
/** Material cel de uma cor só, compartilhado. */
export function col(color: number): THREE.MeshStandardMaterial {
  let m = celCache.get(color);
  if (!m) {
    celCache.set(color, (m = cel({ color })));
    m.userData.flat = color;
  }
  return m;
}

const texCache = new WeakMap<THREE.Texture, THREE.MeshStandardMaterial>();
/** Material cel com textura, um por textura. */
export function texMat(map: THREE.Texture): THREE.MeshStandardMaterial {
  let m = texCache.get(map);
  if (!m) texCache.set(map, (m = cel({ map })));
  return m;
}
const keyCache = new Map<string, THREE.Material>();
/** Material compartilhado por chave (os que têm brilho, transparência etc.). */
export function keyed<T extends THREE.Material>(key: string, make: () => T): T {
  let m = keyCache.get(key);
  if (!m) keyCache.set(key, (m = make()));
  return m as T;
}

/** Contorno "casco invertido": cópia inflada pela normal e vista só por dentro. */
export function outlineMat(color: number, width = 0.02): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n\ttransformed += normalize( normal ) * ${width.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `outline${width}`;
  return m;
}

const outlineGeoms = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function outlineGeom(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = outlineGeoms.get(geom);
  if (!g) {
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', geom.getAttribute('position'));
    if (geom.index) c.setIndex(geom.index);
    g = mergeVertices(c, 1e-4);
    g.computeVertexNormals();
    outlineGeoms.set(geom, g);
  }
  return g;
}

export function outlineAll(obj: THREE.Object3D, mat: THREE.Material) {
  const meshes: THREE.Mesh[] = [];
  obj.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noOutline && !o.userData.isOutline) meshes.push(o);
  });
  for (const m of meshes) {
    const o = new THREE.Mesh(outlineGeom(m.geometry), mat);
    o.userData.isOutline = true;
    o.raycast = () => {};
    m.add(o);
  }
}

export function noOutline<T extends THREE.Object3D>(o: T): T {
  o.traverse((x) => (x.userData.noOutline = true));
  return o;
}

export function mesh(geom: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geom, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

/** Peça posicionada para juntar com outras numa geometria só (menos desenhos por quadro). */
export function part(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1): THREE.BufferGeometry {
  const c = g.clone();
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  c.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc));
  return c;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map((p) => {
    const q = p.index ? p : p;
    if (!q.getAttribute('uv')) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.getAttribute('position').count * 2), 2));
    return q;
  });
  const g = mergeGeometries(norm, false);
  if (!g) throw new Error('merge: geometrias incompatíveis');
  return g;
}

/** Material único para tudo que é de cor chapada: a cor vai em cada vértice. */
const VC = cel({ vertexColors: true });

/** Junta malhas (já com a matriz relativa calculada) por material; cores chapadas viram uma malha só. */
function mergeMeshes(items: { mesh: THREE.Mesh; rel: THREE.Matrix4 }[]): THREE.Mesh[] {
  const groups = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; noOutline: boolean }>();
  for (const { mesh: o, rel } of items) {
    const mat = o.material as THREE.Material;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.clearGroups();
    g = g.applyMatrix4(rel);
    const flat = mat.userData.flat as number | undefined;
    if (flat !== undefined) {
      const c = new THREE.Color(flat);
      const n = g.getAttribute('position').count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    }
    const noOutline = !!o.userData.noOutline;
    const key = `${flat !== undefined ? 'vc' : mat.uuid}|${noOutline}`;
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { mat: flat !== undefined ? VC : mat, geos: [], noOutline }));
    e.geos.push(g);
  }
  const out: THREE.Mesh[] = [];
  for (const e of groups.values()) {
    const geo = mergeGeometries(e.geos, false);
    if (!geo) continue;
    const m = new THREE.Mesh(geo, e.mat);
    m.userData.noOutline = e.noOutline;
    out.push(m);
  }
  return out;
}

function shadows(root: THREE.Object3D, cast: boolean) {
  root.traverse((x) => {
    if (x instanceof THREE.Mesh && !x.userData.isOutline) {
      x.castShadow = cast;
      x.receiveShadow = true;
    }
  });
}

/**
 * "Assa" um objeto montado de várias peças: junta numa geometria só todas as peças com o mesmo material
 * (e as de cor chapada todas juntas), já na posição certa. Um prédio com 20 pecinhas vira uns poucos
 * desenhos por quadro. Peças com vários materiais e sprites passam como estão.
 */
export function bake(root: THREE.Object3D, outline?: THREE.Material, shadow = true): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const out = new THREE.Group();
  const items: { mesh: THREE.Mesh; rel: THREE.Matrix4 }[] = [];
  root.traverse((o) => {
    if (o.userData.isOutline) return;
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (o instanceof THREE.Mesh && !Array.isArray(o.material)) items.push({ mesh: o, rel });
    else if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
      const c = o instanceof THREE.Mesh ? new THREE.Mesh(o.geometry, o.material) : new THREE.Sprite(o.material);
      rel.decompose(c.position, c.quaternion, c.scale);
      c.userData = { ...o.userData };
      out.add(c);
    }
  });
  for (const m of mergeMeshes(items)) out.add(m);
  if (outline) outlineAll(out, outline);
  shadows(out, shadow);
  out.userData = { ...root.userData };
  return out;
}

/**
 * Como `bake`, mas mantém a hierarquia (para o que é animado, como o urubu): em cada grupo, junta só as
 * malhas que são filhas diretas dele.
 */
export function compact(root: THREE.Object3D, outline?: THREE.Material, shadow = true) {
  const nodes: THREE.Object3D[] = [];
  root.traverse((o) => !(o instanceof THREE.Mesh) && nodes.push(o));
  for (const node of nodes) {
    const kids = node.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && !Array.isArray(c.material) && c.children.length === 0 && !c.userData.animated);
    if (kids.length < 2) continue;
    const items = kids.map((k) => {
      k.updateMatrix();
      return { mesh: k, rel: k.matrix.clone() };
    });
    for (const k of kids) node.remove(k);
    for (const m of mergeMeshes(items)) node.add(m);
  }
  if (outline) outlineAll(root, outline);
  shadows(root, shadow);
}

/** Protótipos já assados, clonados a cada uso (clonar compartilha geometria e material). */
const protos = new Map<string, THREE.Object3D[]>();
export function proto(key: string, variety: number, make: () => THREE.Object3D): THREE.Object3D {
  let list = protos.get(key);
  if (!list) protos.set(key, (list = []));
  if (list.length < variety) list.push(make());
  return list[Math.floor(Math.random() * list.length)].clone();
}
