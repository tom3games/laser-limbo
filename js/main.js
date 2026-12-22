// 表示・カメラ・入力。技とラボで共通の Body を読む。ゲームの進行とレーザーは game.js
import * as THREE from 'three'
import { STRIDE } from './moves.js?v=2'
import { frameAction } from './framing.js?v=2'
import { Body, NODES, N, HANDLES, BOUNDS } from './body.js?v=7'
import JA from './lang-ja.js?v=6'
import { buildRoom, buildCorridor } from './room.js?v=2'
import EN from './lang-en.js?v=6'
import KO from './lang-ko.js?v=4'
import { createGame } from './game.js?v=6'

const qs = new URLSearchParams(location.search)
const store = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) {} } }
const nav = navigator.language || 'ja'
let lang = qs.get('lang') || store.get('ll_lang') || (nav.startsWith('ja') ? 'ja' : nav.startsWith('ko') ? 'ko' : 'en'); if (lang !== 'en' && lang !== 'ko') lang = (lang || '').startsWith('ko') ? 'ko' : lang === 'en' ? 'en' : 'ja'
const T = () => lang === 'en' ? EN : lang === 'ko' ? KO : JA
const $ = s => document.querySelector(s)
const coarse = matchMedia('(pointer:coarse)').matches
const DEBUG = qs.has('debug')
const STEP = 1 / 60

// ---------------------------------------------------------------- 描画の土台
const canvas = $('#c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: qs.has('shot') })
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x151a21); scene.fog = new THREE.Fog(0x151a21, 9, 22)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 96)
scene.add(new THREE.HemisphereLight(0xe9f0ff, 0x3a3f47, 1.25))
const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(1.6, 4.2, -2.4); sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.2, near: 0.5, far: 9 }); sun.shadow.bias = -0.0006
scene.add(sun, sun.target); sun.target.position.set(0, 0.9, 0)

// 研究施設の通路（最小限。作り込みは指示書の Phase 7）
function panelTex(base, line, w, h, cols, rows) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')
  x.fillStyle = base; x.fillRect(0, 0, w, h); x.strokeStyle = line; x.lineWidth = 3
  for (let i = 0; i <= cols; i++) { x.beginPath(); x.moveTo(i * w / cols, 0); x.lineTo(i * w / cols, h); x.stroke() }
  for (let j = 0; j <= rows; j++) { x.beginPath(); x.moveTo(0, j * h / rows); x.lineTo(w, j * h / rows); x.stroke() }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t
}
const CW = 1.05, CH = 2.5, Z0 = -9, Z1 = 18
// カメラは通路の外（+X 側）にいる。+X の壁はガラスにして「観察室から見ている」形にし、床と天井を観察室へ延ばす（外の何も無い所を見せない）
const lab = new THREE.Group()
scene.add(lab)
const corridor = buildCorridor(scene, CW)
const runFog = new THREE.Fog(0x1b394c, 11, 37), labFog = scene.fog
const OX = 9, TALL = 7 // 観察室の幅、上から見た時に外が見えない壁の高さ
{
  const ft = panelTex('#5d646d', '#3f454d', 256, 256, 2, 2); ft.repeat.set(2, (Z1 - Z0) / 1.05)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CW * 2, Z1 - Z0), new THREE.MeshStandardMaterial({ map: ft, metalness: 0.55, roughness: 0.42 }))
  floor.rotation.x = -Math.PI / 2; floor.position.z = (Z0 + Z1) / 2; floor.receiveShadow = true; lab.add(floor)
  // 観察室の床（暗く・艶を落とす）
  const ot = panelTex('#2c3138', '#23272d', 256, 256, 1, 1); ot.repeat.set(OX / 1.2, (Z1 - Z0) / 1.2)
  const of = new THREE.Mesh(new THREE.PlaneGeometry(OX, Z1 - Z0), new THREE.MeshStandardMaterial({ map: ot, metalness: 0.2, roughness: 0.7 }))
  of.rotation.x = -Math.PI / 2; of.position.set(CW + OX / 2, -0.002, (Z0 + Z1) / 2); lab.add(of)
  const wt = panelTex('#c9ced4', '#a9afb7', 256, 512, 1, 2); wt.repeat.set((Z1 - Z0) / 1.6, 1)
  // 奥の壁（-X）。天井より上も伸ばして、上から見た時に外が抜けないようにする
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(Z1 - Z0, CH), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.8 }))
  wall.rotation.y = Math.PI / 2; wall.position.set(-CW, CH / 2, (Z0 + Z1) / 2); wall.receiveShadow = true; lab.add(wall)
  const upper = new THREE.Mesh(new THREE.PlaneGeometry(Z1 - Z0, TALL - CH), new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.9 }))
  upper.rotation.y = Math.PI / 2; upper.position.set(-CW, (TALL + CH) / 2, (Z0 + Z1) / 2); lab.add(upper)
  const darkM = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.6, metalness: 0.3 })
  for (const s of [1, -1]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, Z1 - Z0), darkM); strip.position.set(s * (CW - 0.015), 0.03, (Z0 + Z1) / 2); lab.add(strip) }
  // ガラスの壁（+X）と上下の枠。縦の枠は人物の前に掛からない遠くだけ
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(Z1 - Z0, CH - 0.06), new THREE.MeshStandardMaterial({ color: 0xbfd6e6, transparent: true, opacity: 0.07, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }))
  glass.rotation.y = -Math.PI / 2; glass.position.set(CW, CH / 2, (Z0 + Z1) / 2); glass.renderOrder = 2; lab.add(glass)
  // ガラスの上の枠は人物の前に掛からない遠くだけ（遊ぶ時のカメラは枠より上から見下ろすので、全長だと人物に帯が掛かる）
  for (const [za, zb] of [[Z0, -6], [5, Z1]]) { const hf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, zb - za), darkM); hf.position.set(CW + 0.03, CH - 0.08, (za + zb) / 2); lab.add(hf) }
  for (let z = Z0 + 1.5; z < Z1; z += 3.2) {
    if (z > -6 && z < 5) continue
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, CH, 0.06), darkM); m.position.set(CW + 0.02, CH / 2, z); lab.add(m)
  }
  // 天井: 観察室まで続ける。下からの光が無く真っ黒になるので少し自分で光らせる
  const ceilM = new THREE.MeshStandardMaterial({ color: 0x9aa1a9, roughness: 0.9, emissive: 0x2c3138 })
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(CW * 2, Z1 - Z0), ceilM)
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CH, (Z0 + Z1) / 2); lab.add(ceil)
  const oc = new THREE.Mesh(new THREE.PlaneGeometry(OX, Z1 - Z0), new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.9, emissive: 0x15181c }))
  oc.rotation.x = Math.PI / 2; oc.position.set(CW + OX / 2, CH + 0.3, (Z0 + Z1) / 2); lab.add(oc)
  // 照明は下向きの面だけ（上から見るカメラでは消えて邪魔をしない）
  const lampM = new THREE.MeshBasicMaterial({ color: 0xf4f8ff })
  for (let z = Z0 + 1; z < Z1; z += 2.4) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.1), lampM); l.rotation.x = Math.PI / 2; l.position.set(0, CH - 0.004, z); lab.add(l) }
  // 突き当たり（通路の扉＋観察室の奥の壁）と観察室の外側の壁
  const door = new THREE.Mesh(new THREE.PlaneGeometry(CW * 2, CH), new THREE.MeshStandardMaterial({ color: 0x3b4149, roughness: 0.6, metalness: 0.4 }))
  door.position.set(0, CH / 2, Z1 - 0.01); door.rotation.y = Math.PI; lab.add(door)
  const endM = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.9 })
  const end = new THREE.Mesh(new THREE.PlaneGeometry(OX + CW * 2, TALL), endM); end.position.set(OX / 2, TALL / 2, Z1); end.rotation.y = Math.PI; lab.add(end)
  const side = new THREE.Mesh(new THREE.PlaneGeometry(Z1 - Z0, TALL), endM); side.rotation.y = -Math.PI / 2; side.position.set(CW + OX, TALL / 2, (Z0 + Z1) / 2); lab.add(side)
}

const room = buildRoom(lab, { CW, CH, Z0, Z1, OX }) // 観察室の作り込み（js/room.js）

// ---------------------------------------------------------------- 人（カプセルの簡易人体）
const body = new Body()
const mat = (c, r = 0.75, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
const M = { skin: mat(0xdcab8c, 0.65), shirt: mat(0xe3e7ec, 0.85), pants: mat(0x2b3546, 0.8), shoe: mat(0xf1f1ee, 0.55), sole: mat(0x2a2d33, 0.7), eye: new THREE.MeshBasicMaterial({ color: 0x1c1f24 }), hair: mat(0x2a2320, 0.9) }
const rig = new THREE.Group(); scene.add(rig)
const caps = []
const Y = new THREE.Vector3(0, 1, 0)
function cap(a, b, r, m) {
  const L = body.wp[a].distanceTo(body.wp[b])
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, L), 6, 14), m); mesh.castShadow = true
  rig.add(mesh); caps.push({ mesh, a, b }); return mesh
}
cap(N.clavR, N.shR, 0.064, M.shirt); cap(N.clavL, N.shL, 0.064, M.shirt) // 肩は左右別に（横一本の棒に見えないように）
cap(N.chest, N.neck, 0.05, M.skin)
for (const k of ['R', 'L']) {
  cap(N['sh' + k], N['elbow' + k], 0.05, M.shirt)
  cap(N['elbow' + k], N['wrist' + k], 0.041, M.skin)
  cap(N['hip' + k], N['knee' + k], 0.077, M.pants)
  cap(N['knee' + k], N['ankle' + k], 0.058, M.pants)
}
// 胴: 背骨の節ごとの楕円の輪を滑らかにつないだ1枚の形（太さの違うカプセルの重ねで出ていた段をなくす）。毎フレーム骨に合わせて作り直す
// [節, 節からの高さ, 左右の半幅, 前後の半幅]。腰の輪から下はズボン
const TR = [
  [N.pelvis, -0.135, 0.10, 0.08], [N.pelvis, -0.08, 0.162, 0.104], [N.pelvis, 0.0, 0.168, 0.106], [N.spineL, 0.0, 0.150, 0.098],
  [N.spineM, 0.0, 0.153, 0.100], [N.spineU, 0.0, 0.166, 0.107], [N.chest, 0.0, 0.176, 0.111], [N.chest, 0.07, 0.168, 0.10],
  [N.chest, 0.115, 0.10, 0.072], [N.chest, 0.14, 0.05, 0.048],
]
const T_BELT = 3, T_SUB = 4, T_SEG = 28, T_ROWS = (TR.length - 1) * T_SUB + 1
const torsoG = new THREE.BufferGeometry()
const torsoP = new THREE.BufferAttribute(new Float32Array((T_ROWS * T_SEG + 2) * 3), 3); torsoP.setUsage(THREE.DynamicDrawUsage)
torsoG.setAttribute('position', torsoP)
{
  const idx = [], ring = r => r * T_SEG, BOT = T_ROWS * T_SEG, TOP = BOT + 1
  for (let j = 0; j < T_SEG; j++) idx.push(BOT, ring(0) + j, ring(0) + (j + 1) % T_SEG)
  const beltRow = T_BELT * T_SUB
  for (let r = 0; r < T_ROWS - 1; r++) {
    if (r === beltRow) torsoG.userData.split = idx.length
    for (let j = 0; j < T_SEG; j++) {
      const a = ring(r) + j, b = ring(r) + (j + 1) % T_SEG, c = ring(r + 1) + j, d = ring(r + 1) + (j + 1) % T_SEG
      idx.push(a, c, b, b, c, d)
    }
  }
  for (let j = 0; j < T_SEG; j++) idx.push(TOP, ring(T_ROWS - 1) + (j + 1) % T_SEG, ring(T_ROWS - 1) + j)
  torsoG.setIndex(idx)
  torsoG.addGroup(0, torsoG.userData.split, 0); torsoG.addGroup(torsoG.userData.split, idx.length - torsoG.userData.split, 1)
}
// 観察室の被験者番号をシャツの背面に。体を反らしても同じ頂点に沿って曲がる。
const jersey = M.shirt.clone()
{
  const fabric = document.createElement('canvas')
  fabric.width = fabric.height = 512
  const ctx = fabric.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0,0,512,512)
  ctx.fillStyle = '#102641'
  ctx.fillRect(0,38,512,36)
  ctx.fillRect(0,450,512,14)
  ctx.fillRect(125,104,262,194)
  ctx.fillStyle = '#15e2ff'
  ctx.fillRect(0,62,512,12)
  ctx.fillRect(125,289,262,14)
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 164px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('07',256,257)
  jersey.map = new THREE.CanvasTexture(fabric)
  jersey.map.colorSpace = THREE.SRGBColorSpace
  const uv = new THREE.BufferAttribute(new Float32Array(torsoP.count*2),2)
  for(let r=0;r<T_ROWS;r++) for(let j=0;j<T_SEG;j++)
    uv.setXY(r*T_SEG+j, j<=T_SEG/2 ? 1-2*j/T_SEG : 0, (r-12)/19)
  torsoG.setAttribute('uv',uv)
}
const torso = new THREE.Mesh(torsoG, [M.pants, jersey]); torso.castShadow = true; torso.frustumCulled = false; rig.add(torso)
const TC = TR.map(() => new THREE.Vector3()), TQ = TR.map(() => new THREE.Quaternion())
const _tq = new THREE.Quaternion(), _tc = new THREE.Vector3(), _tv = new THREE.Vector3()
const crom = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3) }
function syncTorso() {
  const wp = body.wp, wq = body.wq, n = TR.length, A = torsoP.array
  for (let i = 0; i < n; i++) { TQ[i].copy(wq[TR[i][0]]); TC[i].set(0, TR[i][1], 0).applyQuaternion(TQ[i]).add(wp[TR[i][0]]) }
  let k = 0
  for (let r = 0; r < T_ROWS; r++) {
    const i = Math.min(n - 2, Math.floor(r / T_SUB)), t = r / T_SUB - i
    const i0 = Math.max(0, i - 1), i3 = Math.min(n - 1, i + 2)
    for (const ax of ['x', 'y', 'z']) _tc[ax] = crom(TC[i0][ax], TC[i][ax], TC[i + 1][ax], TC[i3][ax], t)
    const ha = crom(TR[i0][2], TR[i][2], TR[i + 1][2], TR[i3][2], t), hb = crom(TR[i0][3], TR[i][3], TR[i + 1][3], TR[i3][3], t)
    _tq.slerpQuaternions(TQ[i], TQ[i + 1], t)
    for (let j = 0; j < T_SEG; j++) {
      const th = j / T_SEG * Math.PI * 2
      _tv.set(Math.cos(th) * ha, 0, Math.sin(th) * hb).applyQuaternion(_tq).add(_tc)
      A[k++] = _tv.x; A[k++] = _tv.y; A[k++] = _tv.z
    }
  }
  _tv.set(0, -0.02, 0).applyQuaternion(TQ[0]).add(TC[0]); A[k++] = _tv.x; A[k++] = _tv.y; A[k++] = _tv.z
  _tv.set(0, 0.012, 0).applyQuaternion(TQ[n - 1]).add(TC[n - 1]); A[k++] = _tv.x; A[k++] = _tv.y; A[k++] = _tv.z
  torsoP.needsUpdate = true; torsoG.computeVertexNormals()
}
const head = new THREE.Group(); rig.add(head)
{
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 18), M.skin); s.scale.set(0.92, 1.05, 1); s.castShadow = true; head.add(s)
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.108, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), M.hair); hair.scale.set(0.94, 1.05, 1.02); hair.rotation.x = 0.25; head.add(hair)
  for (const s2 of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), M.eye); e.position.set(s2 * 0.036, 0.012, -0.094); head.add(e) }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), M.skin); nose.position.set(0, -0.012, -0.104); head.add(nose)
}
const hands = {}, feetM = {}
for (const k of ['R', 'L']) {
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 10), M.skin); h.scale.set(0.75, 1.25, 0.95); h.castShadow = true; rig.add(h); hands[k] = h
  const f = new THREE.Group(); rig.add(f); feetM[k] = f
  const up = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.26), M.shoe); up.position.set(0, -0.035, -0.055); up.castShadow = true; f.add(up)
  const so = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.022, 0.264), M.sole); so.position.set(0, -0.072 + 0.011 + 0.0, -0.055); f.add(so)
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion()
function syncRig() {
  const wp = body.wp, wq = body.wq
  for (const c of caps) {
    _a.copy(wp[c.a]); _b.subVectors(wp[c.b], _a)
    c.mesh.position.copy(_a).addScaledVector(_b, 0.5); c.mesh.quaternion.setFromUnitVectors(Y, _b.normalize())
  }
  syncTorso()
  head.position.copy(wp[N.head]); head.quaternion.copy(wq[N.neck])
  for (const k of ['R', 'L']) {
    hands[k].position.copy(wp[N['hand' + k]]).lerp(wp[N['wrist' + k]], 0.25); hands[k].quaternion.copy(wq[N['elbow' + k]])
    feetM[k].position.copy(wp[N['ankle' + k]]); feetM[k].quaternion.copy(wq[N['ankle' + k]])
  }
}

// ---------------------------------------------------------------- 操作点・目標・重心の表示
function ringTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')
  x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.arc(32, 32, 24, 0, Math.PI * 2); x.stroke()
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(32, 32, 7, 0, Math.PI * 2); x.fill()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}
const RT = ringTex()
const handleS = {}
for (const h of HANDLES) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: RT, color: 0xffffff, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false }))
  s.renderOrder = 10; scene.add(s); handleS[h.id] = s
}
const tgtS = {}, tgtL = {}
for (const h of HANDLES) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: RT, color: 0xffb547, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false })); s.renderOrder = 11; s.visible = false; scene.add(s); tgtS[h.id] = s
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffb547, transparent: true, opacity: 0.8, depthTest: false })); l.renderOrder = 11; l.visible = false; scene.add(l); tgtL[h.id] = l
}
const comDot = new THREE.Mesh(new THREE.RingGeometry(0.028, 0.045, 24), new THREE.MeshBasicMaterial({ color: 0x67e08a, transparent: true, opacity: 0.85, depthWrite: false }))
comDot.rotation.x = -Math.PI / 2; comDot.renderOrder = 5; scene.add(comDot)
const supG = new THREE.BufferGeometry(); supG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3))
const supL = new THREE.LineLoop(supG, new THREE.LineBasicMaterial({ color: 0x67e08a, transparent: true, opacity: 0.45, depthWrite: false })); supL.renderOrder = 5; scene.add(supL)
// デバッグ: 骨格の線
const boneG = new THREE.BufferGeometry(); boneG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NODES.length * 6), 3))
const boneL = new THREE.LineSegments(boneG, new THREE.LineBasicMaterial({ color: 0x00e5ff, depthTest: false })); boneL.renderOrder = 12; boneL.visible = DEBUG; scene.add(boneL)

// ---------------------------------------------------------------- カメラ（指示書6章の5案。固定。自由回転なし）
// az: キャラの正面(-Z)から右(+X)へ回した角度, el: 見下ろす角度
export const CAMS = {
  // play: 遊ぶ時の既定（Phase 4）。斜め前(38度)だと縦長の画面では通路の奥（レーザーが来る方）が画面の外に出るので、正面寄り・少し上から（tools/camprobe.mjs）
  play: { az: 14, el: 16 }, front: { az: 0, el: 6 }, frontOblique: { az: 38, el: 9 }, backOblique: { az: 145, el: 14 }, side: { az: 90, el: 4 }, high: { az: 12, el: 34 },
}
let camKey = CAMS[qs.get('cam')] ? qs.get('cam') : 'play'
const LOOK = new THREE.Vector3(0, 1.02, 0)
// 体が動ける範囲（腕を上げた時・横へ伸ばした時まで）の箱が、上の文字と下のボタンを避けて画面に収まる距離
const FIT = []; for (const x of [-0.95, 0.95]) for (const y of [-0.02, 2.25]) for (const z of [-0.6, 0.6]) FIT.push(new THREE.Vector3(x, y, z))
let VW = 1, VH = 1, framing=''
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const baseCamera = new THREE.Vector3(), baseRotation = new THREE.Quaternion()
function cameraMode() {
  return ['intro','play','dying'].includes(game.mode) ? 'play' : game.mode
}
function actionCamera() {
  if (cameraMode() !== framing) placeCamera()
  const r = game.G.action
  if (!r) return
  corridor.scroll(r.distance)
  camera.position.copy(baseCamera)
  camera.quaternion.copy(baseRotation)
  if (!reduced.matches) {
    const stride = r.distance * Math.PI * 2 / STRIDE
    const dying = game.mode === 'dying'
    const pulse = dying ? Math.exp(-5 * game.G.phaseT) * 3 :
      r.wave ? Math.max(0, 1 - Math.abs(r.age - r.wave.arrival - 2) / 13) : 0
    const t = dying ? game.G.phaseT * 60 : r.clock
    camera.position.x += .014 * Math.sin(stride) + pulse * .021 * Math.sin(t * 1.71)
    camera.position.y += .017 * Math.sin(2 * stride) + pulse * .018 * Math.sin(t * 2.1)
    camera.rotateZ(.009 * pulse * Math.sin(t * .84))
  }
  // 被弾後は体が手前に飛ぶ分だけ引いて着地点を追う。
  if (game.mode === 'dying' || game.mode === 'result') {
    const u = Math.min(1, Math.max(0, (game.G.phaseT-.14) / .65))
    camera.position.z -= 1.7 * u
    camera.rotateX(-.07 * u)
  }
  camera.updateMatrixWorld()
}
function placeCamera() {
  framing = cameraMode()
  if (framing === 'how' || framing === 'result') return
  camera.zoom=1
  camera.clearViewOffset()
  lab.visible = framing === 'practice'
  corridor.root.visible = !lab.visible
  scene.fog = lab.visible ? labFog : runFog
  if (!lab.visible) {
    const title = framing === 'title'
    if (title) corridor.scroll(0)
    const top = $(title ? '#tLead' : '#topPlay').getBoundingClientRect().bottom
    const bottom = $(title ? '#tBest' : '#pad').getBoundingClientRect().top
    frameAction(camera, game.tracks, VW, VH, top, bottom, title)
    baseCamera.copy(camera.position)
    baseRotation.copy(camera.quaternion)
    return
  }
  const c = CAMS[camKey], az = c.az * Math.PI / 180, el = c.el * Math.PI / 180
  const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az))
  const topPx = 64, botPx = 80, yHi = 1 - 2 * topPx / VH, yLo = -1 + 2 * botPx / VH
  let lo = 1.5, hi = 30, look = LOOK.clone()
  for (let it = 0; it < 30; it++) {
    const d = (lo + hi) / 2; camera.position.copy(look).addScaledVector(dir, d); camera.lookAt(look); camera.updateMatrixWorld(); camera.updateProjectionMatrix()
    let ok = true, ymin = 9, ymax = -9
    for (const p of FIT) { const v = p.clone().project(camera); ymin = Math.min(ymin, v.y); ymax = Math.max(ymax, v.y); if (Math.abs(v.x) > 0.94 || v.y > yHi || v.y < yLo) ok = false }
    if (ok) hi = d; else lo = d
    // 縦の余白の真ん中へ寄せる
    if (it === 14) { const mid = (ymin + ymax) / 2, want = (yHi + yLo) / 2; look.y += (mid - want) * 0.6 }
  }
  camera.position.copy(look).addScaledVector(dir, hi); camera.lookAt(look); camera.updateMatrixWorld()
  $('#camName').textContent = T().camNames[camKey]
}
function resize() {
  VW = canvas.clientWidth; VH = canvas.clientHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2)); renderer.setSize(VW, VH, false)
  camera.aspect = VW / VH; camera.updateProjectionMatrix(); placeCamera()
}
addEventListener('resize', resize)
window.visualViewport?.addEventListener('resize', resize)

// ---------------------------------------------------------------- 入力（Pointer Events・pointerId ごと: 指示書16〜18章）
const ptrs = new Map()      // pointerId -> { id(部位), plane, off, depth, sx, sy, start, k }
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), _p = new THREE.Vector3()
let depthMode = false, hinted = store.get('ll_hinted') === '1'
function toScreen(v) { const p = _p.copy(v).project(camera); return { x: (p.x + 1) / 2 * VW, y: (1 - p.y) / 2 * VH, z: p.z } }
function heldIds() { return new Set([...ptrs.values()].map(p => p.id)) }
// 骨の線のどこを触っても近い操作点を取る（腕なら手・太ももなら膝・すねなら足・首と頭なら胸）。頭そのものはつかめない（2026-12-20 本人「頭は掴めないようにして」）
const GRAB_OF = n => /^(head|neck|chest|spineU|clav|sh)/.test(n) ? 'chest' : /^(spineM|spineL|pelvis|hip)/.test(n) ? 'hips' : /^(elbow|wrist|hand)/.test(n) ? 'hand' + n.slice(-1) : /^knee/.test(n) ? 'knee' + n.slice(-1) : /^(ankle|toe|heel)/.test(n) ? 'foot' + n.slice(-1) : null
const NO_GRAB = new Set(['head'])
function segDist(px, py, a, b) { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, t = L > 0 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / L)) : 0; return Math.hypot(a.x + dx * t - px, a.y + dy * t - py) }
function pick(x, y, touch) {
  const R = touch ? 54 : 34, held = heldIds(); let best = null
  for (const h of HANDLES) {
    if (held.has(h.id) || NO_GRAB.has(h.id)) continue // 同じ部位を2本の指で取らない
    const s = toScreen(body.wp[h.node]), d = Math.hypot(s.x - x, s.y - y)
    if (d > R) continue
    const cd = camera.position.distanceTo(body.wp[h.node])
    // 近い順。ほぼ同じ近さならカメラに近い方
    if (!best || d < best.d - 10 || (Math.abs(d - best.d) <= 10 && cd < best.cd - 0.04)) best = { id: h.id, d, cd }
  }
  if (!best) { // 操作点から外れていても、体の線の近くなら取る
    let bd = touch ? 40 : 24
    for (let i = 1; i < NODES.length; i++) {
      const id = GRAB_OF(NODES[i].name); if (!id || held.has(id)) continue
      const d = segDist(x, y, toScreen(body.wp[NODES[i].parent]), toScreen(body.wp[i])); if (d < bd) { bd = d; best = { id } }
    }
  }
  return best && best.id
}
function rayAt(x, y) { ndc.set(x / VW * 2 - 1, -(y / VH) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.ray }
function clampGoal(g) { g.x = Math.max(-BOUNDS.x - 0.1, Math.min(BOUNDS.x + 0.1, g.x)); g.y = Math.max(0.02, Math.min(2.3, g.y)); g.z = Math.max(BOUNDS.zMin - 0.15, Math.min(BOUNDS.zMax + 0.15, g.z)); return g }
const camFwd = new THREE.Vector3(), camRight = new THREE.Vector3()
function goalFor(p, x, y) {
  if (p.depth) { // 奥行き: 横の動き=カメラの右、縦の動き=奥へ（地面と平行）
    camera.getWorldDirection(camFwd); camFwd.y = 0; camFwd.normalize(); camRight.crossVectors(camFwd, Y).normalize()
    return clampGoal(p.start.clone().addScaledVector(camRight, (x - p.sx) * p.k).addScaledVector(camFwd, -(y - p.sy) * p.k))
  }
  const hit = rayAt(x, y).intersectPlane(p.plane, new THREE.Vector3()); if (!hit) return null
  return clampGoal(hit.add(p.off))
}
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (!inputOn) return
  const id = pick(e.clientX, e.clientY, e.pointerType !== 'mouse'); if (!id) return
  e.preventDefault(); try { canvas.setPointerCapture(e.pointerId) } catch (_) {}
  const node = HANDLES.find(h => h.id === id).node, pos = body.wp[node].clone()
  camera.getWorldDirection(camFwd)
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camFwd, pos)
  const hit = rayAt(e.clientX, e.clientY).intersectPlane(plane, new THREE.Vector3()) || pos.clone()
  const dist = camera.position.distanceTo(pos), k = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / VH
  ptrs.set(e.pointerId, { id, plane, off: pos.clone().sub(hit), depth: depthMode || e.shiftKey, sx: e.clientX, sy: e.clientY, start: pos, k })
  body.grab(id, pos)
  if (!hinted) { hinted = true; store.set('ll_hinted', '1'); $('#hint').style.opacity = 0; $('#finger').classList.remove('on') }
})
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) return
  const g = goalFor(p, e.clientX, e.clientY); if (g) body.drag(p.id, g)
})
function endPtr(e) { const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId); body.release(p.id) }
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr); canvas.addEventListener('lostpointercapture', endPtr)
// 拡大・スクロールを止める（iOS）
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, e => e.preventDefault(), { passive: false })
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || e.target === canvas) e.preventDefault() }, { passive: false })
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault() }, { passive: false })

// ---------------------------------------------------------------- UI
function applyText() {
  document.documentElement.lang = lang
  document.querySelectorAll('[data-t]').forEach(el => { const v = T()[el.dataset.t]; if (typeof v === 'string') el.textContent = v })
  const lead = $('#tLead'); lead.textContent = ''; for (const p of T().lead) { const s = document.createElement('span'); s.textContent = p; lead.appendChild(s) }
  document.querySelectorAll('.langName').forEach(el => { el.textContent = T().lang })
  document.title = T().title; placeCamera(); resetLabel = ''; if (typeof syncResetLabel === 'function') syncResetLabel()
  if (typeof game !== 'undefined' && game) game.applyText()
}
const LANGS = ['ja', 'en', 'ko']
for (const b of ['#bLang', '#bLang2']) $(b).addEventListener('click', () => { lang = LANGS[(LANGS.indexOf(lang) + 1) % 3]; store.set('ll_lang', lang); applyText() })
// 姿勢リセット（倒れている時は「起き上がる」）: どちらも瞬間移動せず、なめらかに戻る
function releaseAll() { for (const [pid, p] of ptrs) { ptrs.delete(pid); body.release(p.id) } }
$('#bReset').addEventListener('click', () => { releaseAll(); body.getUp(); toast('') })
let resetLabel = ''
function syncResetLabel() { const k = body.fallen() ? 'rise' : 'reset'; if (k !== resetLabel) { resetLabel = k; $('#bReset span').textContent = T()[k]; $('#bReset').classList.toggle('rise', k === 'rise') } }
$('#bDepth').addEventListener('click', () => { depthMode = !depthMode; $('#bDepth').classList.toggle('on', depthMode); $('#bDepth').setAttribute('aria-pressed', depthMode); toast(depthMode ? T().depthOn : '') })
const camOrder = Object.keys(CAMS)
$('#bCam').addEventListener('click', () => { camKey = camOrder[(camOrder.indexOf(camKey) + 1) % camOrder.length]; placeCamera() })
let toastT = 0
function toast(s) { const t = $('#toast'); if (!s) { t.classList.remove('show'); toastT = 0; return } t.textContent = s; t.classList.add('show'); toastT = 1.4 }
addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') { boneL.visible = !boneL.visible; $('#dbg').hidden = !boneL.visible } })
if (DEBUG) $('#dbg').hidden = false
if (hinted) $('#hint').style.opacity = 0
let inputOn = false, LLhide = false

// ---------------------------------------------------------------- ループ（固定 60Hz: 指示書44章）
const activeIds = new Set()
let acc = 0, last = performance.now(), paused = false, simMs = 0, fps = 60, limitShown = 0
function simStep() { const t0 = performance.now(); if (!game.holdBody()) body.step(STEP); game.step(STEP); simMs = simMs * 0.9 + (performance.now() - t0) * 0.1 }
function draw() {
  actionCamera()
  comDot.visible=supL.visible=game.mode==='practice'
  syncRig()
  const camD = camera.position.distanceTo(LOOK)
  let gapMax = 0
  activeIds.clear(); for (const p of ptrs.values()) activeIds.add(p.id)
  for (const h of HANDLES) {
    const s = handleS[h.id], active = activeIds.has(h.id), held = body.tasks.get(h.id)?.kind === 'hold'
    s.visible = inputOn && !LLhide && h.id !== 'head'; s.position.copy(body.wp[h.node]); const sc = camD * (coarse ? 0.034 : 0.026) * (active ? 1.25 : 1); s.scale.set(sc, sc, 1)
    s.material.color.set(active ? 0xffb547 : held ? 0x9fd3ff : 0xffffff); s.material.opacity = active ? 1 : held ? 0.7 : 0.42
    const t = body.tasks.get(h.id), ts = tgtS[h.id], tl = tgtL[h.id]
    const gap = t && t.kind === 'drag' ? t.goal.distanceTo(body.wp[h.node]) : 0
    gapMax = Math.max(gapMax, gap)
    ts.visible = tl.visible = gap > 0.03
    if (ts.visible) {
      ts.position.copy(t.goal); ts.scale.set(sc * 0.6, sc * 0.6, 1)
      const a = tl.geometry.attributes.position, w = body.wp[h.node]; a.setXYZ(0, w.x, w.y, w.z); a.setXYZ(1, t.goal.x, t.goal.y, t.goal.z); a.needsUpdate = true
      tl.material.color.set(gap > 0.08 ? 0xff7a4d : 0xffb547)
    }
  }
  if (gapMax > 0.1 && performance.now() - limitShown > 2500) { limitShown = performance.now(); toast(T().limit) }
  const col = body.comMargin < 0 ? 0xff4a3d : body.comMargin < 0.03 ? 0xffb547 : 0x67e08a
  comDot.position.set(body.com.x, 0.004, body.com.z); comDot.material.color.set(col); supL.material.color.set(col)
  const pa = supG.attributes.position, sp = body.support
  for (let i = 0; i < 16; i++) { const p = sp[Math.min(i, sp.length - 1)] || [0, 0]; pa.setXYZ(i, p[0], 0.003, p[1]) }
  pa.needsUpdate = true; supG.setDrawRange(0, sp.length)
  if (boneL.visible) {
    const a = boneG.attributes.position; let k = 0
    NODES.forEach((nd, i) => { if (nd.parent < 0) return; a.setXYZ(k++, ...body.wp[nd.parent].toArray()); a.setXYZ(k++, ...body.wp[i].toArray()) })
    a.needsUpdate = true; boneG.setDrawRange(0, k)
    const m = body.measure()
    $('#dbg').textContent = `fps ${fps.toFixed(0)}  sim ${simMs.toFixed(2)}ms\nspine ext ${m.spineExt.toFixed(1)}  neck ${m.neckX.toFixed(1)}\nknee R ${m.kneeR.toFixed(1)} L ${m.kneeL.toFixed(1)}\nshoulder flex R ${m.shR.toFixed(1)} L ${m.shL.toFixed(1)}\nstate ${m.state}  push-out ${(m.balOut * 100).toFixed(1)}cm  staggers ${m.staggers}\nCOM margin ${(m.comMargin * 100).toFixed(1)}cm  feet ${m.planted.map(b => b ? 'down' : 'up').join('/')}\nmax limit viol ${m.maxViol.toFixed(2)}°  len err ${m.lenErr.toExponential(1)}`
  }
  game.draw()
  renderer.render(scene, camera)
  game.afterRender()
  if (inputOn && !hinted) { const f = $('#finger'), p = toScreen(body.wp[N.chest]); f.style.left = p.x + 'px'; f.style.top = p.y + 'px'; f.classList.add('on') } else $('#finger').classList.remove('on')
}
// 描画のコマ間隔がいくつでも、体は固定 1/60 秒で進める（30fps なら1コマに2ステップ）
function tick(dt) { acc += dt; let n = 0; while (acc >= STEP - 1e-9 && n < 5) { simStep(); acc -= STEP; n++ } if (n === 5) acc = 0 }
function events() {
  const prac = game.mode === 'practice'
  for (const e of body.events) { if (e === 'stagger' && prac) toast(T().stagger); else if (e === 'fall' && prac) toast(T().fell); else if (e === 'stood') toast('') }
  if (body.state === 'rise' && toastT > 0) toast('') // 起き上がり中は「転んだ！」を消す
  body.events.length = 0; syncResetLabel()
}
function frame(now) {
  if (VW!==canvas.clientWidth || VH!==canvas.clientHeight) resize()
  const dt = Math.max(0,Math.min(0.1, (now - last) / 1000)); last = now; fps = fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05
  if (!paused && !game.G.paused) tick(dt)
  game.frame(dt)
  events()
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast('') }
  if (game.mode === 'practice') room.update(dt, body)
  draw(); requestAnimationFrame(frame)
}
document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0 })

const game = createGame({ THREE, scene, body, room, renderer, canvas, store, T, releaseAll, toScreen, onInput(b) { inputOn = b; if (!b) releaseAll() } })
resize(); applyText(); syncRig(); draw(); requestAnimationFrame(frame)
if (window.ResizeObserver) {
  const layout=new ResizeObserver(()=>requestAnimationFrame(placeCamera))
  for (const id of ['#pad','#tLead','#tBest','.tsp','#topPlay']) layout.observe($(id))
  const ads = new MutationObserver(() => requestAnimationFrame(placeCamera))
  ads.observe($('#vTitle .wrap'), {childList:true})
}
{ const l = $('#loading'); l.style.opacity = 0; l.style.pointerEvents = 'none'; setTimeout(() => { l.hidden = true }, 450) }

// ---------------------------------------------------------------- 検査用の窓口
window.LL = {
  body, camera, scene, renderer, THREE, N, HANDLES, CAMS, ptrs, room, corridor, game,
  get camKey() { return camKey }, setCam(k) { camKey = k; placeCamera(); draw() },
  pause(b = true) { paused = b }, step(n = 1) { for (let i = 0; i < n; i++) simStep(); events(); draw() }, sim(n = 1) { for (let i = 0; i < n; i++) { simStep(); if (body.events.length) events() } }, // 描かずに進める（検査用）
  // 描画のコマ間隔 frameDt で sec 秒ぶん進める（fps 差の検査用。毎コマ input(t) を呼んでから進める）
  advance(sec, frameDt, input) { let t = 0; acc = 0; while (t < sec - 1e-9) { t += frameDt; if (input) input(t); tick(frameDt) } events(); draw() },
  handleXY(id) { const h = HANDLES.find(h => h.id === id); const s = toScreen(body.wp[h.node]); return { x: s.x, y: s.y } },
  screenOf(arr) { const s = toScreen(new THREE.Vector3(...arr)); return { x: s.x, y: s.y } },
  measure: () => body.measure(), lang: () => lang, texts: { ja: JA, en: EN, ko: KO }, get inputOn() { return inputOn }, hideHandles(b) { LLhide = b },
}
window.__jsUp = true; window.__llReady = true
