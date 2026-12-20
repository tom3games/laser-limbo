// 骨格・関節の可動域・全身IK（重み付き最小二乗 = 減衰付き最小二乗の正規方程式）・重心と支持基底面・足の接地。
// 最終姿勢を決めるのはこのファイルの Body.step だけ（表示は Body の関節を読むだけ、物理エンジンは使わない）。
// 座標: X=左右（キャラの右が +X）, Y=上, Z=通路の奥行き（+Z が奥。キャラは -Z = 手前のカメラ側を向く）
import * as THREE from 'three'
const V = THREE.Vector3, Q = THREE.Quaternion
const R = Math.PI / 180

// ---------------------------------------------------------------- 骨格
// type: root | euler(3軸 ZXY) | euler2(2軸) | hinge(X軸の1軸) | swing(肩・股関節: 円錐+ねじれ) | fixed(関節なしの点)
// 角度の符号（右側の値。左は y と z を反転して作る）:
//   下向きの骨(脚・腕)  +X=前へ振る（股関節・肩の屈曲）, +Z=右へ開く（右の外転）
//   上向きの骨(背骨・首) +X=後ろへ反る（伸展）, -X=前へ丸まる（屈曲）, +Z=左へ傾く
//   膝 -X=曲げる / 肘 +X=曲げる / 足首 +X=つま先を上げる（背屈）
export const NODES = []
export const N = {}
function node(name, parent, off, type, o = {}) {
  const i = NODES.length
  NODES.push({ name, parent: parent == null ? -1 : N[parent], off: new V(...off), type, side: o.side || 0, lim: o.lim || null, axes: o.axes || null, rest: o.rest || [0, 0, 0] })
  N[name] = i; return i
}
const SPINE = () => ({ x: [-22, 14], y: [-10, 10], z: [-10, 10] })
node('pelvis', null, [0, 0, 0], 'root')
node('spineL', 'pelvis', [0, 0.10, 0], 'euler', { lim: SPINE() })   // 腰
node('spineM', 'spineL', [0, 0.10, 0], 'euler', { lim: SPINE() })   // 下部背骨
node('spineU', 'spineM', [0, 0.10, 0], 'euler', { lim: SPINE() })   // 上部背骨
node('chest', 'spineU', [0, 0.10, 0], 'euler', { lim: { x: [-12, 10], y: [-8, 8], z: [-8, 8] } }) // 胸部
node('neck', 'chest', [0, 0.13, 0], 'euler', { lim: { x: [-45, 50], y: [-70, 70], z: [-35, 35] } }) // 首（指示書12章の値）
node('head', 'neck', [0, 0.12, 0], 'fixed')
for (const s of [1, -1]) {
  const k = s > 0 ? 'R' : 'L'
  node('clav' + k, 'chest', [s * 0.03, 0.07, 0], 'euler2', { side: s, axes: ['y', 'z'], lim: { x: [0, 0], y: [-10, 15], z: [-8, 25] } })
  node('sh' + k, 'clav' + k, [s * 0.16, 0, 0], 'swing', { side: s, lim: { fwd: 170, out: 170, back: 50, in: 40, twist: 80 }, rest: [3, 0, 7] })
  node('elbow' + k, 'sh' + k, [0, -0.29, 0], 'hinge', { side: s, lim: { x: [0, 145] }, rest: [14, 0, 0] })
  node('wrist' + k, 'elbow' + k, [0, -0.26, 0], 'fixed')
  node('hand' + k, 'wrist' + k, [0, -0.08, 0], 'fixed')
}
for (const s of [1, -1]) {
  const k = s > 0 ? 'R' : 'L'
  node('hip' + k, 'pelvis', [s * 0.095, -0.07, 0], 'swing', { side: s, lim: { fwd: 120, out: 45, back: 25, in: 20, twist: 35 }, rest: [4, 0, 2] })
  node('knee' + k, 'hip' + k, [0, -0.43, 0], 'hinge', { side: s, lim: { x: [-135, 0] }, rest: [-8, 0, 0] })
  // 足首の背屈は指示書の目安20度より広い30度（私の調整: 20度だと両足を床に着けたまま腰を下げられる深さが浅すぎる）
  node('ankle' + k, 'knee' + k, [0, -0.42, 0], 'euler2', { side: s, axes: ['x', 'z'], lim: { x: [-45, 30], y: [0, 0], z: [-15, 15] }, rest: [4, 0, -2] })
  node('toe' + k, 'ankle' + k, [0, -0.065, -0.15], 'fixed')
  node('heel' + k, 'ankle' + k, [0, -0.065, 0.05], 'fixed')
}
// 左側は y・z の範囲を反転
for (const nd of NODES) {
  if (nd.side < 0 && nd.lim && nd.lim.y) for (const a of ['y', 'z']) nd.lim[a] = [-nd.lim[a][1], -nd.lim[a][0]]
  if (nd.side < 0) nd.rest = [nd.rest[0], -nd.rest[1], -nd.rest[2]]
  if (!nd.axes) nd.axes = nd.type === 'hinge' ? ['x'] : (nd.type === 'euler' || nd.type === 'swing') ? ['x', 'y', 'z'] : []
}
export const PELVIS_Y = 0.995
export const SOLE = 0.012   // つま先・かかとの点の床からの高さ（接地時）
export const ANKLE_Y = SOLE + 0.065

// 質量（kg・ゲーム用。人体の比率を参考）。重心は from→to の frac の位置
export const SEGS = [
  ['pelvis', 'spineL', -0.3, 11], ['spineL', 'spineM', 0.5, 6], ['spineM', 'spineU', 0.5, 8], ['spineU', 'chest', 0.5, 9],
  ['chest', 'neck', 0.4, 6], ['neck', 'head', 0.8, 5.5],
  ...['R', 'L'].flatMap(k => [['sh' + k, 'elbow' + k, 0.45, 2.0], ['elbow' + k, 'wrist' + k, 0.43, 1.2], ['wrist' + k, 'hand' + k, 0.5, 0.45],
    ['hip' + k, 'knee' + k, 0.43, 7.5], ['knee' + k, 'ankle' + k, 0.43, 3.4], ['ankle' + k, 'toe' + k, 0.45, 1.0]]),
].map(([a, b, f, m]) => ({ from: N[a], to: N[b], frac: f, m }))
export const MASS = SEGS.reduce((s, g) => s + g.m, 0)

// 操作できる9か所（指示書10章）
export const HANDLES = [
  { id: 'head', node: N.head }, { id: 'chest', node: N.chest }, { id: 'hips', node: N.pelvis },
  { id: 'handR', node: N.handR }, { id: 'handL', node: N.handL },
  { id: 'kneeR', node: N.kneeR }, { id: 'kneeL', node: N.kneeL },
  { id: 'footR', node: N.ankleR }, { id: 'footL', node: N.ankleL },
]
// 腰の前後は弱く追う: 腰を下げた時に、重心に合わせて腰が後ろへ出て上半身が前へ傾けるように（私の調整）
export const HIPS_WZ = 0.3
const FOOT_OF = { footR: 0, footL: 1, kneeR: 0, kneeL: 1 }

// 通路の中で動ける範囲（指示書20章）
export const BOUNDS = { x: 0.85, zMin: -0.55, zMax: 0.55 }

// ---------------------------------------------------------------- 重み（姿勢の決まり方はここで決まる）
export const W = {
  drag: 1.6,     // 指で動かしている部位（最優先）
  hold: 0.9,     // 指を離した部位をその場に保つ力
  foot: 8.0,     // 接地した足（最後に解析解で厳密に合わせる）
  com: 9.0,      // 重心を支持基底面の中心へ
  comOut: 40.0,  // 重心が支持基底面の外に出た分
  floor: 25.0,   // 床にめり込まない
  step: 4.0,     // よろけた時の踏み出し（Phase 3）
}
// 関節ごとの「筋力」= 立ち姿勢へ戻ろうとする強さ（指示書14章の PD 制御の P に当たる）
export const STIFF = {
  root: { t: 0.3, ty: 0.10, r: 0.05 },
  spineL: 0.05, spineM: 0.05, spineU: 0.05, chest: 0.08, neck: 0.03,
  clav: 0.05, sh: 0.0015, elbow: 0.004, hip: 0.012, knee: 0.004, ankle: 0.03,
}
// PD 追従（Phase 3）: w0=固有角振動数[rad/s]・z=減衰比・maxW=最大角速度[rad/s]・acc=最大角加速度（筋力の上限）
// 腕は減衰を弱めにして振りの惰性が見えるように、脚と背骨は強めにして震えないように
export const PD = {
  root: { w0: 14, z: 0.85, maxW: 5, acc: 160 }, trans: { w0: 15, z: 0.9, maxV: 2.5, acc: 40 },
  spine: { w0: 14, z: 0.8, maxW: 7, acc: 200 }, chest: { w0: 14, z: 0.8, maxW: 7, acc: 200 }, neck: { w0: 15, z: 0.75, maxW: 9, acc: 260 },
  clav: { w0: 13, z: 0.6, maxW: 10, acc: 260 }, sh: { w0: 13, z: 0.55, maxW: 14, acc: 300 }, elbow: { w0: 14, z: 0.6, maxW: 16, acc: 320 },
  hip: { w0: 16, z: 0.85, maxW: 12, acc: 300 }, knee: { w0: 16, z: 0.85, maxW: 12, acc: 300 }, ankle: { w0: 16, z: 0.85, maxW: 12, acc: 300 },
}
for (const k of ['spineL', 'spineM', 'spineU']) PD[k] = PD.spine
// よろけ・転倒のしきい値（m・秒）と、ドラッグが届かない分のうち重心を押す割合（部位から先の重さの目安）
const DRAG_FOLLOW = 0.6 // 指で動かしている鎖の速度合わせ（1 なら IK の解に1コマで一致、小さいほど重い）
export const BAL = { step: 0.035, fall: 0.09, fallTime: 0.55, fallHard: 0.26 }
const BAL_K = { head: 0.35, chest: 0.5, hips: 0.6, handR: 0.12, handL: 0.12, kneeR: 0.2, kneeL: 0.2, footR: 0.1, footL: 0.1 }
const stiffOf = name => STIFF[name] ?? STIFF[name.replace(/[RL]$/, '')] ?? 0.03

// ---------------------------------------------------------------- 小道具
const _v1 = new V(), _v2 = new V(), _v3 = new V(), _v4 = new V(), _v5 = new V(), _v6 = new V(), _q1 = new Q(), _q2 = new Q(), _q3 = new Q(), _q4 = new Q(), _e = new THREE.Euler(), _m = new THREE.Matrix4()
const AX = { x: new V(1, 0, 0), y: new V(0, 1, 0), z: new V(0, 0, 1) }
const DOWN = new V(0, -1, 0)
const TOE_OFF = new V(0, -0.065, -0.15)
function rotvec(q, out) { // q の回転ベクトル（軸×角度）
  let w = q.w, x = q.x, y = q.y, z = q.z; if (w < 0) { w = -w; x = -x; y = -y; z = -z }
  const s = Math.sqrt(x * x + y * y + z * z); if (s < 1e-9) return out.set(2 * x, 2 * y, 2 * z)
  const a = 2 * Math.atan2(s, w); return out.set(x / s * a, y / s * a, z / s * a)
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
function swingMax(lim, alpha) { // 方位 alpha（0=前, +90=外, ±180=後ろ, -90=内）での最大の振り角
  const c = Math.cos(alpha), s = Math.sin(alpha)
  const a = (c >= 0 ? lim.fwd : lim.back) * R, b = (s >= 0 ? lim.out : lim.in) * R
  return 1 / Math.sqrt((c * c) / (a * a) + (s * s) / (b * b))
}
// 関節の可動域へ射影（measureOnly なら違反量[度]だけ返す）
export function project(nd, q, measureOnly = false) {
  let viol = 0
  if (nd.type === 'euler' || nd.type === 'euler2') {
    _e.setFromQuaternion(q, 'ZXY'); const L = nd.lim
    const x = clamp(_e.x, L.x[0] * R, L.x[1] * R), y = nd.type === 'euler2' && !nd.axes.includes('y') ? 0 : clamp(_e.y, L.y[0] * R, L.y[1] * R), z = clamp(_e.z, L.z[0] * R, L.z[1] * R)
    viol = Math.max(Math.abs(x - _e.x), Math.abs(y - _e.y), Math.abs(z - _e.z)) / R
    if (!measureOnly) { _e.set(x, y, z, 'ZXY'); q.setFromEuler(_e) }
  } else if (nd.type === 'hinge') {
    const off = Math.hypot(q.y, q.z) // ヒンジ軸以外の成分
    let a = 2 * Math.atan2(q.x, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI
    const c = clamp(a, nd.lim.x[0] * R, nd.lim.x[1] * R)
    viol = Math.max(Math.abs(c - a) / R, 2 * Math.asin(Math.min(1, off)) / R)
    if (!measureOnly) q.setFromAxisAngle(AX.x, c)
  } else if (nd.type === 'swing') {
    const d = _v1.copy(DOWN).applyQuaternion(q)
    const phi = Math.acos(clamp(-d.y, -1, 1)), alpha = Math.atan2(nd.side * d.x, -d.z)
    const pm = swingMax(nd.lim, alpha), phiC = Math.min(phi, pm)
    _q1.setFromUnitVectors(DOWN, d); const tw = _q2.copy(_q1).invert().multiply(q) // twist = swing^-1 * q（Y軸まわり）
    let ta = 2 * Math.atan2(tw.y, tw.w); if (ta > Math.PI) ta -= 2 * Math.PI; if (ta < -Math.PI) ta += 2 * Math.PI
    const taC = clamp(ta, -nd.lim.twist * R, nd.lim.twist * R)
    viol = Math.max((phi - phiC) / R, Math.abs(ta - taC) / R)
    if (!measureOnly && (phi > phiC + 1e-7 || Math.abs(ta - taC) > 1e-7)) {
      const sp = Math.sin(phiC), dir = _v2.set(nd.side * Math.sin(alpha) * sp, -Math.cos(phiC), -Math.cos(alpha) * sp)
      _q1.setFromUnitVectors(DOWN, dir); _q2.setFromAxisAngle(AX.y, taC); q.multiplyQuaternions(_q1, _q2)
    }
  }
  return viol
}
// 関節の角度（度）: 検査とデバッグ表示用
export function angles(nd, q) {
  if (nd.type === 'hinge') return { x: 2 * Math.atan2(q.x, q.w) / R }
  if (nd.type === 'swing') {
    const d = _v1.copy(DOWN).applyQuaternion(q)
    const phi = Math.acos(clamp(-d.y, -1, 1)), alpha = Math.atan2(nd.side * d.x, -d.z)
    _q1.setFromUnitVectors(DOWN, d); const tw = _q2.copy(_q1).invert().multiply(q)
    return { swing: phi / R, dir: alpha / R, max: swingMax(nd.lim, alpha) / R, twist: 2 * Math.atan2(tw.y, tw.w) / R, flex: Math.atan2(-d.z, -d.y) / R }
  }
  _e.setFromQuaternion(q, 'ZXY'); return { x: _e.x / R, y: _e.y / R, z: _e.z / R }
}
function restQuat(nd, out) {
  const [x, y, z] = nd.rest
  if (nd.type === 'hinge') return out.setFromAxisAngle(AX.x, x * R)
  _e.set(x * R, y * R, z * R, 'ZXY'); return out.setFromEuler(_e)
}

// 2Dの凸包（支持基底面）
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = [], up = []
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q) }
  up.pop(); lo.pop(); return lo.concat(up)
}
// 凸多角形（反時計回り）の中か、一番近い辺上の点
function closestIn(poly, x, z) {
  let inside = poly.length >= 3, best = [x, z], bd = 1e9
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0], ez = b[1] - a[1]
    if (ex * (z - a[1]) - ez * (x - a[0]) < 0) inside = false
    const t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1)
    const px = a[0] + ex * t, pz = a[1] + ez * t, d = (px - x) ** 2 + (pz - z) ** 2
    if (d < bd) { bd = d; best = [px, pz] }
  }
  return { inside, pt: best, dist: Math.sqrt(bd) }
}

// ---------------------------------------------------------------- 本体
export class Body {
  constructor() {
    const n = this.n = NODES.length
    this.q = NODES.map(() => new Q()); this.T = new V(0, PELVIS_Y, 0)
    this.wp = NODES.map(() => new V()); this.wq = NODES.map(() => new Q())
    this.qRest = NODES.map((nd, i) => i === 0 ? new Q() : restQuat(nd, new Q()))
    this.qLiftKnee = new Q().setFromAxisAngle(AX.x, -50 * R); this.qBuckle = new Q().setFromAxisAngle(AX.x, -80 * R)
    this.anc = NODES.map(() => new Uint8Array(n))  // anc[i][j]: j が i の祖先（自分を含む）
    NODES.forEach((nd, i) => { let j = i; while (j >= 0) { this.anc[i][j] = 1; j = NODES[j].parent } })
    const dofs = this.dofs = []
    for (const a of ['x', 'y', 'z']) dofs.push({ j: 0, kind: 't', ax: AX[a], c: 'xyz'.indexOf(a), rest: a === 'y' ? STIFF.root.ty : STIFF.root.t })
    for (const a of ['x', 'y', 'z']) dofs.push({ j: 0, kind: 'r', ax: AX[a], rest: STIFF.root.r })
    NODES.forEach((nd, i) => { if (i > 0) for (const a of nd.axes) dofs.push({ j: i, kind: 'r', ax: AX[a], rest: stiffOf(nd.name) }) })
    const nd = this.nd = dofs.length
    this.wAx = dofs.map(() => new V()); this.piv = dofs.map(() => new V()); this.comCol = dofs.map(() => new V())
    this.A = new Float64Array(nd * nd); this.b = new Float64Array(nd); this.dx = new Float64Array(nd)
    this.maxRows = 120; this.J = new Float64Array(this.maxRows * nd); this.err = new Float64Array(this.maxRows); this.wr = new Float64Array(this.maxRows)
    this.acc = NODES.map(() => new V())
    this.segP = SEGS.map(() => new V()); this.com = new V()
    this.tasks = new Map()   // id -> { node, target, goal, w, kind: drag|hold|drop }
    this.feet = [0, 1].map(i => { const k = i === 0 ? 'R' : 'L'; return { side: i === 0 ? 1 : -1, planted: true, A: new V(), Aeff: new V(), heel: 0, toe: new V(), yaw: 0, step: null, ankle: N['ankle' + k], toeN: N['toe' + k], heelN: N['heel' + k], hip: N['hip' + k], knee: N['knee' + k] } })
    this.support = []; this.supportC = [0, 0]; this.comInside = true; this.comMargin = 0
    this.restBoost = 1; this.resetT = 0; this.resetSteps = null; this.time = 0; this.iters = 4; this.nanCount = 0
    this.lenRest = NODES.map(nd => nd.off.length())
    // Phase 3: 慣性（関節の角速度）・IK の解を目標にした PD 追従・よろけ・転倒・起き上がり
    this.mode = 'pd'                                   // 'pd' = IK目標＋PD追従（採用） / 'ik' = IK の解をそのまま姿勢に（Phase 2 の方式・比較用）
    this.qPrev = NODES.map(() => new Q()); this.qD = NODES.map(() => new Q()); this.Tprev = new V(); this.TD = new V()
    this.w = NODES.map(() => new V()); this.vT = new V()   // 関節ごとの角速度（親の座標系・rad/s）と骨盤の速度
    this.pd = NODES.map((nd, i) => i === 0 ? PD.root : PD[nd.name.replace(/[RL]$/, '')] || PD.spine)
    this.wpD = NODES.map(() => new V()); this.chainMask = new Uint8Array(NODES.length)                // IK が出した目標姿勢の位置（ドラッグが届かない分を測る）
    this.comPrev = new V(); this.comVel = new V()
    this.state = 'stand'; this.fall = null; this.fallTasks = []; this.events = []
    this.outT = 0; this.fallT = 0; this.stepCool = 0; this.balCool = 0; this.balOut = 0; this.balP = [0, 0]; this.staggers = 0; this.riseT = 0
    this.reset(true)
  }

  fk() {
    const { wp, wq, q } = this
    for (let i = 0; i < this.n; i++) {
      const p = NODES[i].parent
      if (p < 0) { wp[i].copy(this.T); wq[i].copy(q[i]) }
      else { wq[i].multiplyQuaternions(wq[p], q[i]); wp[i].copy(NODES[i].off).applyQuaternion(wq[p]).add(wp[p]) }
    }
    this.com.set(0, 0, 0)
    for (let k = 0; k < SEGS.length; k++) { const s = SEGS[k]; this.segP[k].lerpVectors(wp[s.from], wp[s.to], s.frac); this.com.addScaledVector(this.segP[k], s.m / MASS) }
  }

  // 立ち姿勢へ（hard=true は一瞬で＝起動時。false は「戻ろうとする」＝姿勢リセット: 指示書19章）
  reset(hard) {
    this.tasks.clear()
    if (hard) {
      this.state = 'stand'; this.fall = null; this.fallTasks = []
      this.q.forEach((q, i) => q.copy(this.qRest[i])); this.T.set(0, PELVIS_Y, 0); this.fk()
      for (const f of this.feet) this.plantAt(f)
      for (let k = 0; k < 60; k++) this.solve()
      this.projectLegs(); this.updateSupport(); this.restBoost = 1; this.resetT = 0; this.resetSteps = null
      for (const w of this.w) w.set(0, 0, 0); this.vT.set(0, 0, 0); this.comPrev.copy(this.com); this.comVel.set(0, 0, 0)
      this.state = 'stand'; this.fall = null; this.fallTasks = []; this.outT = this.fallT = this.stepCool = this.balCool = 0
    } else if (this.state === 'fall' || this.state === 'down') {
      this.startRise() // 倒れている時の姿勢リセット = 起き上がり（瞬間移動しない）
    } else {
      this.resetT = 1.2
      this.resetSteps = this.feet.filter(f => !f.planted || Math.hypot(f.A.x - f.side * 0.122, f.A.z) > 0.03); this.resetStepping = false
    }
  }
  plantAt(f, x, z) {
    const a = this.wp[f.ankle], t = this.wp[f.toeN]
    f.yaw = Math.atan2(-(t.x - a.x), -(t.z - a.z))
    f.planted = true; f.step = null; f.heel = 0
    f.A.set(x ?? a.x, ANKLE_Y, z ?? a.z)
    f.toe.set(f.A.x - Math.sin(f.yaw) * 0.15, SOLE, f.A.z - Math.cos(f.yaw) * 0.15)
  }
  plantedCount() { return (this.feet[0].planted ? 1 : 0) + (this.feet[1].planted ? 1 : 0) }

  // ---- 操作ターゲット（指示書9・18・19章）
  grab(id, goal) {
    const h = HANDLES.find(h => h.id === id); if (!h) return
    const t = this.tasks.get(id) || { node: h.node, target: this.wp[h.node].clone(), goal: new V(), w: W.drag, kind: 'drag' }
    if (t.kind !== 'drag') t.target.copy(this.wp[h.node])
    t.kind = 'drag'; t.w = W.drag; t.goal.copy(goal ?? this.wp[h.node]); this.tasks.set(id, t)
    this.resetSteps = null; this.resetT = 0; this.restBoost = 1
  }
  drag(id, goal) { const t = this.tasks.get(id); if (t && t.kind === 'drag') { t.goal.copy(goal); t.goal.y = Math.max(t.goal.y, 0.04) } }
  release(id) {
    const t = this.tasks.get(id); if (!t) return
    t.target.copy(this.wp[t.node]); t.goal.copy(t.target); t.kind = 'hold'; t.w = W.hold
    const fi = FOOT_OF[id]; if (fi == null) return
    const f = this.feet[fi], isFoot = id.startsWith('foot')
    if (f.planted && isFoot) { this.tasks.delete(id); return } // 床の上の足は、その場に接地したまま
    if (!f.planted && this.wp[f.ankle].y < ANKLE_Y + 0.07) { // 床の近くで離したら、その真下に下ろす
      this.tasks.delete(id); const a = this.wp[f.ankle]; f.step = { goal: new V(a.x, ANKLE_Y, a.z), t: 0 }
    }
  }
  held() { return [...this.tasks.entries()].filter(([, t]) => t.kind === 'hold').map(([k]) => k) }

  // ---- 1ステップ（固定 1/60 秒: 指示書44章）
  step(dt) {
    this.time += dt
    if (this.resetT > 0) { this.resetT = Math.max(0, this.resetT - dt); this.restBoost = 1 + 9 * Math.min(1, this.resetT / 0.6) }
    else this.restBoost = this.state === 'rise' ? 6 : 1
    // 指の目標へ、速さの上限つきで近づける（瞬間移動させない: 指示書9章）
    for (const t of this.tasks.values()) {
      if (t.kind === 'hold') continue
      const d = _v1.subVectors(t.goal, t.target), L = d.length(), mx = 3.0 * dt
      let s = L * (1 - Math.exp(-dt * 22)); if (s > mx) s = mx
      if (L > 1e-6) t.target.addScaledVector(d, s / L)
    }
    this.balance(dt); this.chk('bal')
    this.footLogic(dt); this.chk('foot')
    if (this.mode === 'ik') {
      for (let k = 0; k < this.iters; k++) this.solve()
      this.storeDesired(); this.projectLegs(); this.updateSupport()
    } else {
      // 1) 今の姿勢から IK を解いて「目標姿勢」を出す（実際の姿勢はまだ書かない）
      const { q, qPrev, qD } = this
      for (let i = 0; i < this.n; i++) qPrev[i].copy(q[i]); this.Tprev.copy(this.T)
      for (let k = 0; k < this.iters; k++) this.solve()
      this.storeDesired(); this.chk('ik')
      for (let i = 0; i < this.n; i++) { qD[i].copy(q[i]); q[i].copy(qPrev[i]) } this.TD.copy(this.T); this.T.copy(this.Tprev)
      // 2) 関節ごとのばね・ダンパ（PD）で目標へ。最大の加速度（筋力）と最大の角速度で制限
      const limp = this.state === 'fall' || this.state === 'down' ? 0.7 : 1
      // 指で動かしている部位から骨盤までの関節は、指に遅れないよう速度を直接合わせる（操作が最優先）。
      // それ以外の関節は、ばね・ダンパで追う（惰性で行き過ぎて戻る）
      const chain = this.chainMask.fill(0)
      for (const t of this.tasks.values()) if (t.kind === 'drag') for (let j = 0; j < this.n; j++) if (j > 0 && this.anc[t.node][j]) chain[j] = 1 // 骨盤（体全体）はばね・ダンパのまま
      // 接地した脚は床の拘束で決まる（この後 projectLegs が解析解で合わせる）ので、IK の解をそのまま使う
      for (const f of this.feet) if (f.planted) for (const j of [f.hip, f.knee, f.ankle]) chain[j] = 2
      for (let i = 0; i < this.n; i++) {
        const nd = NODES[i]; if (nd.type === 'fixed') continue
        const P = this.pd[i], w0 = P.w0 * limp, w = this.w[i]
        _q1.copy(qD[i]).multiply(_q2.copy(q[i]).invert()); rotvec(_q1, _v1)
        if (chain[i] === 2) { q[i].copy(qD[i]); continue }
        if (chain[i]) { _v1.multiplyScalar(1 / dt); w.lerp(_v1, DRAG_FOLLOW) }
        else {
          _v2.copy(_v1).multiplyScalar(w0 * w0).addScaledVector(w, -2 * P.z * w0)
          const a = _v2.length(); if (a > P.acc) _v2.multiplyScalar(P.acc / a)
          w.addScaledVector(_v2, dt)
        }
        const s = w.length(); if (s > P.maxW * (chain[i] ? 2 : 1)) w.multiplyScalar(P.maxW * (chain[i] ? 2 : 1) / s)
        const ang = w.length() * dt
        if (ang > 1e-12) { _q1.setFromAxisAngle(_v3.copy(w).normalize(), ang); q[i].premultiply(_q1).normalize() }
        if (i > 0) project(nd, q[i])
      }
      const P = PD.trans, w0 = P.w0 * limp, maxV = this.state === 'rise' ? 0.9 : P.maxV
      // 骨盤の位置（体全体の重さ）はいつもばね・ダンパで追う: 体の重さの惰性・IK の解のコマごとの揺れを均す
      _v2.subVectors(this.TD, this.T).multiplyScalar(w0 * w0).addScaledVector(this.vT, -2 * P.z * w0)
      const a = _v2.length(); if (a > P.acc) _v2.multiplyScalar(P.acc / a)
      this.vT.addScaledVector(_v2, dt); const sp = this.vT.length(); if (sp > maxV) this.vT.multiplyScalar(maxV / sp)
      this.T.addScaledVector(this.vT, dt)
      this.fk(); this.chk('pd')
      // 3) 接地した脚は解析解で厳密に合わせる（足が滑らない）。この後の姿勢が最終
      this.projectLegs(); this.updateSupport()
      // 4) 速度は「実際に動いた量 / dt」に置き直す（可動域や接地で止まった分は速度も消える = 跳ね返らない）
      for (let i = 0; i < this.n; i++) {
        if (NODES[i].type === 'fixed') continue
        _q1.copy(q[i]).multiply(_q2.copy(qPrev[i]).invert()); rotvec(_q1, this.w[i]).multiplyScalar(1 / dt)
      }
      this.vT.subVectors(this.T, this.Tprev).multiplyScalar(1 / dt); this.chk('vel')
    }
    _v1.subVectors(this.com, this.comPrev).multiplyScalar(1 / dt); this.comVel.lerp(_v1, 0.5); this.comPrev.copy(this.com)
    this.guard()
  }
  storeDesired() { for (let i = 0; i < this.n; i++) this.wpD[i].copy(this.wp[i]) }

  // ---- よろけ・転倒・起き上がり（指示書13・21章）
  // 「押されている点」P = 重心 + 重心の速度×0.3秒（捕まえ点）+ ドラッグが届かない分×部位の重さの割合。
  // P が支持基底面から出たら、操作されていない足を自動で1歩踏み出す。さらに外れ続けたら転ぶ。
  balance(dt) {
    this.stepCool = Math.max(0, this.stepCool - dt); this.balCool = Math.max(0, this.balCool - dt)
    if (this.state === 'fall') return this.fallStep(dt)
    if (this.state === 'down') {
      const ht = this.tasks.get('hips')
      if (ht && ht.kind === 'drag' && ht.goal.y > this.T.y + 0.3) this.startRise() // 腰を上へドラッグして起き上がる
      return
    }
    if (this.state === 'rise') {
      this.riseT += dt
      const up = this.T.y > PELVIS_Y - 0.04 && Math.hypot(this.T.x - this.footMid(0), this.T.z - this.footMid(2)) < 0.07
      if ((up && this.riseT > 0.4) || this.riseT > 4) { this.state = 'stand'; this.balCool = 1.0; this.reset(false) }
      return
    }
    let px = this.com.x + this.comVel.x * 0.3, pz = this.com.z + this.comVel.z * 0.3
    for (const [id, t] of this.tasks) {
      if (t.kind !== 'drag') continue
      const k = BAL_K[id] || 0, d = this.wpD[t.node]
      px += k * (t.target.x - d.x); pz += k * (t.target.z - d.z) * (id === 'hips' ? HIPS_WZ : 1)
    }
    this.balP = [px, pz]
    const nPl = this.plantedCount(), r = this.support.length >= 3 ? closestIn(this.support, px, pz) : { inside: true, dist: 0 }
    const out = this.balOut = r.inside ? 0 : r.dist
    if (this.balCool > 0 || this.resetT > 0) { this.outT = this.fallT = 0; return }
    this.outT = out > BAL.step ? this.outT + dt : Math.max(0, this.outT - 2 * dt)
    this.fallT = out > BAL.fall ? this.fallT + dt : Math.max(0, this.fallT - dt)
    this.hardT = out > BAL.fallHard ? (this.hardT || 0) + dt : 0
    const stepping = this.feet.some(f => !f.planted && f.step)
    if (this.outT > 0.1 && this.stepCool <= 0 && !stepping) this.tryStep(px, pz, out)
    if (this.fallT > BAL.fallTime || this.hardT > 0.1) this.startFall(px - this.supportC[0], pz - this.supportC[1])
  }
  footDragged(i) { const k = i === 0 ? 'R' : 'L', a = this.tasks.get('foot' + k), b = this.tasks.get('knee' + k); return (a && a.kind === 'drag') || (b && b.kind === 'drag') }
  tryStep(px, pz, out) {
    const [cx, cz] = this.supportC; let ux = px - cx, uz = pz - cz; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L
    let best = -1, bs = -1e9
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]; if (this.footDragged(i)) continue
      // 浮いている（指で上げて離した）足があれば、それを下ろして支える
      const s = !f.planted ? 1e6 : this.plantedCount() < 2 ? -1e9 : (f.A.x - this.footMid(0)) * ux + (f.A.z - this.footMid(2)) * uz + 0.3 * Math.hypot(f.A.x - this.com.x, f.A.z - this.com.z)
      if (s > bs) { bs = s; best = i }
    }
    if (best < 0 || bs < -1e8) return
    const f = this.feet[best], other = this.feet[1 - best]
    const from = f.planted ? f.A : this.wp[f.ankle], len = clamp((out + 0.1) * 1.8, 0.15, 0.4)
    let x = clamp(from.x + ux * len, -BOUNDS.x, BOUNDS.x), z = clamp(from.z + uz * len, BOUNDS.zMin, BOUNDS.zMax)
    const dx = x - other.A.x, dz = z - other.A.z, dd = Math.hypot(dx, dz)
    if (other.planted && dd < 0.16) { x = other.A.x + dx / (dd || 1) * 0.16 + (dd < 1e-3 ? f.side * 0.16 : 0); z = other.A.z + dz / (dd || 1) * 0.16 }
    this.tasks.delete(best === 0 ? 'footR' : 'footL'); this.tasks.delete(best === 0 ? 'kneeR' : 'kneeL')
    f.planted = false; f.step = { goal: new V(x, ANKLE_Y, z), t: 0, auto: true, bal: true }
    this.stepCool = 0.45; this.outT = 0; this.staggers++; this.events.push('stagger')
  }
  startFall(dx, dz) {
    const L = Math.hypot(dx, dz); if (L < 1e-6) { dx = 0; dz = 1 } else { dx /= L; dz /= L }
    for (const [id, t] of [...this.tasks]) if (t.kind === 'hold') this.tasks.delete(id) // 保持は外す（崩れる）
    this.resetSteps = null; this.resetT = 0; this.hardT = 0
    for (const f of this.feet) if (!f.planted && f.step) { const a = this.wp[f.ankle]; f.step.goal.set(a.x, ANKLE_Y, a.z); f.step.bal = false } // 踏み出し途中なら、その場に下ろす
    const piv = new V(this.supportC[0], 0, this.supportC[1]), ch = this.wp[N.chest]
    const Lc = Math.max(0.6, Math.hypot(ch.x - piv.x, ch.y, ch.z - piv.z))
    const lean = Math.atan2((ch.x - piv.x) * dx + (ch.z - piv.z) * dz, ch.y)
    this.fall = { dir: new V(dx, 0, dz), side: new V(-dz, 0, dx), piv, L: Lc, th: Math.max(0.12, lean), om: Math.max(0.6, this.comVel.x * dx + this.comVel.z * dz), t: 0 }
    this.state = 'fall'; this.fallT = this.outT = 0; this.events.push('fall')
  }
  fallStep(dt) {
    const F = this.fall; F.t += dt
    F.om += 9.8 / F.L * Math.sin(F.th) * dt; F.th = Math.min(1.5, F.th + F.om * dt)
    const s = Math.sin(F.th), c = Math.cos(F.th), T = this.fallTasks = []
    // 胸は足元を軸に倒れる弧の上（膝が崩れて腰が落ちる・腕は倒れる先の床へ伸びて支えようとする）
    T.push({ node: N.chest, target: new V(F.piv.x + F.dir.x * s * F.L, Math.max(0.16, c * F.L), F.piv.z + F.dir.z * s * F.L), w: 2.2 })
    T.push({ node: N.pelvis, pull: new V(F.dir.x * 0.05, -0.25, F.dir.z * 0.05), w: 1.0 })
    if (F.th > 0.25) for (const [id, sg] of [['handR', 1], ['handL', -1]]) {
      const reach = s * F.L + 0.12, sd = sg * 0.24 * (F.dir.z > 0 ? -1 : 1)
      T.push({ node: N[id], target: new V(F.piv.x + F.dir.x * reach + F.side.x * sd, 0.05, F.piv.z + F.dir.z * reach + F.side.z * sd), w: 0.8 })
    }
    if (this.wp[N.chest].y < 0.45 || F.t > 2.5) {
      // 床に着いた: その場の形で止まる（筋力は弱いまま・床に押しつける弱い力だけ）
      this.state = 'down'; this.events.push('down')
      this.fallTasks = [{ node: N.chest, target: this.wp[N.chest].clone(), w: 0.6 }, { node: N.pelvis, pull: new V(0, -0.15, 0), w: 0.5 }, { node: N.head, pull: new V(0, -0.1, 0), w: 0.3 },
        { node: N.handR, target: this.wp[N.handR].clone(), w: 0.4 }, { node: N.handL, target: this.wp[N.handL].clone(), w: 0.4 }]
    }
  }
  startRise() {
    if (this.state !== 'fall' && this.state !== 'down') return
    this.state = 'rise'; this.riseT = 0; this.fall = null; this.fallTasks = []
    for (const [id, t] of [...this.tasks]) if (t.kind === 'hold') this.tasks.delete(id)
    this.events.push('rise')
  }
  getUp() { if (this.state === 'fall' || this.state === 'down') this.startRise(); else this.reset(false) }
  fallen() { return this.state === 'fall' || this.state === 'down' }

  footLogic(dt) {
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], other = this.feet[1 - i]
      const ft = this.tasks.get(i === 0 ? 'footR' : 'footL'), kt = this.tasks.get(i === 0 ? 'kneeR' : 'kneeL')
      if (ft && ft.kind === 'drag') {
        // 足のドラッグ: 床すれすれなら床の上をずらす、上げたら持ち上げる（もう片方が接地している時だけ）
        if (f.planted && ft.target.y > ANKLE_Y + 0.035 && other.planted) { f.planted = false; f.step = null }
        if (f.planted) {
          let x = clamp(ft.target.x, -BOUNDS.x, BOUNDS.x), z = clamp(ft.target.z, BOUNDS.zMin, BOUNDS.zMax)
          const dx = x - other.A.x, dz = z - other.A.z, dd = Math.hypot(dx, dz)
          if (other.planted && dd < 0.14) { x = other.A.x + dx / (dd || 1) * 0.14; z = other.A.z + dz / (dd || 1) * 0.14 }
          // 骨盤から脚が届く範囲だけ（届かない分は骨盤が付いてくる）
          f.A.set(x, ANKLE_Y, z); f.toe.set(x - Math.sin(f.yaw) * 0.15, SOLE, z - Math.cos(f.yaw) * 0.15)
        }
        if (!f.planted && ft.target.y < ANKLE_Y) ft.target.y = ANKLE_Y
        if (!f.planted && ft.goal.y < ANKLE_Y + 0.02 && this.wp[f.ankle].y < ANKLE_Y + 0.012) this.plantAt(f) // 床に下ろしたら接地
      } else if (kt && kt.kind === 'drag' && f.planted && other.planted) {
        // 膝を上へ引いたら、その足を持ち上げる
        if (kt.goal.y > this.wp[f.knee].y + 0.10) { f.planted = false; f.step = null }
      }
      if (!f.planted && f.step) { // 自動で下ろす・踏み直す
        f.step.t += dt
        const a = this.wp[f.ankle], near = Math.hypot(a.x - f.step.goal.x, a.z - f.step.goal.z) < 0.05
        // 届いたらそこへ下ろす。届かないまま時間切れなら、今の足の真下へ（足を瞬間移動させない）
        if ((f.step.t > 0.15 && a.y < ANKLE_Y + 0.02 && near) || f.step.t > 1.5) this.plantAt(f, a.x, a.z)
      }
      if (!f.planted && !other.planted) this.plantAt(f) // 両足とも浮かない（指示書20章。今の段階ではジャンプなし）
    }
    // 姿勢リセット: ずれた足を1本ずつ踏み直す
    if (this.resetSteps && this.resetSteps.length) {
      const f = this.resetSteps[0], other = this.feet[f === this.feet[0] ? 1 : 0]
      if (this.resetStepping) { if (f.planted) { this.resetSteps.shift(); this.resetStepping = false } }
      else if (other.planted) { f.planted = false; f.step = { goal: new V(f.side * 0.122, ANKLE_Y, 0), t: 0, auto: true }; this.tasks.delete(f.side > 0 ? 'footR' : 'footL'); this.resetStepping = true }
      else this.resetSteps.shift()
    }
  }

  // 支持基底面（接地している足の範囲: 指示書13章）
  updateSupport() {
    this.fk()
    const pts = []
    for (const f of this.feet) if (f.planted) {
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw)
      const rear = 0.06 - 0.15 * clamp((f.heel - 3 * R) / (15 * R), 0, 1) // かかとが上がるほど支えはつま先側だけ
      for (const [fx, fz] of [[0.045, -0.17], [-0.045, -0.17], [0.05, rear], [-0.05, rear]]) pts.push([f.A.x + fx * c + fz * s, f.A.z - fx * s + fz * c])
    }
    this.support = hull(pts)
    // 重心を置きたい所: 両足なら足首の少し前の中点、片足ならその足の中ほど
    let cx = 0, cz = 0, n = 0; const fw = this.plantedCount() === 1 ? 0.04 : 0.01
    for (const f of this.feet) if (f.planted) { const w = fw + 0.09 * clamp((f.heel - 3 * R) / (15 * R), 0, 1); cx += f.A.x - Math.sin(f.yaw) * w; cz += f.A.z - Math.cos(f.yaw) * w; n++ }
    this.supportC = n ? [cx / n, cz / n] : [this.com.x, this.com.z]
    const r = closestIn(this.support, this.com.x, this.com.z); this.comInside = r.inside; this.comMargin = r.inside ? r.dist : -r.dist
  }

  // ---- 全身IK: 重み付き最小二乗（タスク: ドラッグ・保持・接地・重心・床）+ 立ち姿勢への引き戻し + 反復ごとの減衰
  solve() {
    this.updateSupport()
    const { dofs, wp, wq, nd, J, err, wr, A, b, dx } = this
    for (let d = 0; d < nd; d++) {
      const D = dofs[d]
      if (D.kind === 't') { this.wAx[d].copy(D.ax); continue }
      const p = NODES[D.j].parent
      if (p < 0) this.wAx[d].copy(D.ax); else this.wAx[d].copy(D.ax).applyQuaternion(wq[p])
      this.piv[d].copy(wp[D.j])
    }
    for (let d = 0; d < nd; d++) { // 重心のヤコビアン列
      const D = dofs[d], c = this.comCol[d].set(0, 0, 0)
      if (D.kind === 't') { c.copy(D.ax); continue }
      for (let k = 0; k < SEGS.length; k++) if (this.anc[SEGS[k].from][D.j]) c.addScaledVector(_v1.crossVectors(this.wAx[d], _v2.subVectors(this.segP[k], this.piv[d])), SEGS[k].m / MASS)
    }
    let rows = 0
    const pointRows = (node, target, w, mask = 7, wz = 1) => {
      const p = wp[node]
      for (let a = 0; a < 3; a++) {
        if (!(mask & (1 << a)) || rows >= this.maxRows) continue
        const o = rows * nd
        for (let d = 0; d < nd; d++) {
          const D = dofs[d]
          if (!this.anc[node][D.j]) { J[o + d] = 0; continue }
          if (D.kind === 't') { J[o + d] = D.c === a ? 1 : 0; continue }
          const w_ = this.wAx[d], pv = this.piv[d], rx = p.x - pv.x, ry = p.y - pv.y, rz = p.z - pv.z
          J[o + d] = a === 0 ? w_.y * rz - w_.z * ry : a === 1 ? w_.z * rx - w_.x * rz : w_.x * ry - w_.y * rx
        }
        err[rows] = (a === 0 ? target.x - p.x : a === 1 ? target.y - p.y : target.z - p.z); wr[rows] = a === 2 ? w * wz : w; rows++
      }
    }
    for (const f of this.feet) if (f.planted) { pointRows(f.ankle, f.heel > 0 ? f.Aeff : f.A, W.foot); pointRows(f.toeN, f.toe, W.foot) }
    for (const [id, t] of this.tasks) {
      const fi = FOOT_OF[id]
      if (fi != null && id[0] === 'f' && this.feet[fi].planted) continue // 床の上の足は接地の行で動かす
      pointRows(t.node, t.target, t.w, 7, t.node === N.pelvis ? HIPS_WZ : 1)
    }
    for (const ft of this.fallTasks) { // 転倒中・倒れた後の力（指で動かしている部位には掛けない: 操作が最優先）
      let dragged = false; for (const t of this.tasks.values()) if (t.kind === 'drag' && t.node === ft.node) dragged = true
      if (dragged) continue
      pointRows(ft.node, ft.pull ? _v3.copy(wp[ft.node]).add(ft.pull) : ft.target, ft.w)
    }
    for (const f of this.feet) if (!f.planted && f.step) { // 浮いた足の自動の踏み直し（少し持ち上げて運ぶ）
      const g = f.step.goal, a = wp[f.ankle], k = Math.min(1, f.step.t / 0.35)
      const lift = f.step.auto && k < 0.7 ? 0.08 : 0
      pointRows(f.ankle, _v3.set(a.x + (g.x - a.x) * 0.5, g.y + lift, a.z + (g.z - a.z) * 0.5), f.step.bal ? W.step : W.drag)
    }
    // 重心（水平2成分）: 中心へ弱く、外へ出た分は強く（指示書13章）
    const nPl = this.plantedCount()
    const balanceOn = this.state === 'stand' || (this.state === 'rise' && this.T.y > 0.8)
    if (balanceOn && nPl > 0 && this.support.length >= 3) {
      const r = closestIn(this.support, this.com.x, this.com.z)
      // よろけの踏み出し中は、重心を今の足の上へ戻す力を弱める（踏み出す足で受け止める）
      const balStep = this.feet.some(f => !f.planted && f.step && f.step.bal) ? 0.25 : 1
      for (const a of [0, 2]) {
        const o = rows * nd; for (let d = 0; d < nd; d++) J[o + d] = a === 0 ? this.comCol[d].x : this.comCol[d].z
        err[rows] = (a === 0 ? this.supportC[0] - this.com.x : this.supportC[1] - this.com.z); wr[rows] = W.com * (nPl === 1 ? 1.6 : 1) * balStep; rows++
        if (!r.inside) { const o2 = rows * nd; for (let d = 0; d < nd; d++) J[o2 + d] = J[o + d]; err[rows] = a === 0 ? r.pt[0] - this.com.x : r.pt[1] - this.com.z; wr[rows] = W.comOut * balStep; rows++ }
      }
    }
    for (const nm of FLOOR_PTS) { // 床にめり込まない（接地した足の点は接地の行に任せる）
      const i = N[nm[0]], rad = nm[1]
      if (nm[2] != null && this.feet[nm[2]].planted) continue
      // 床の手前 2cm から重みを連続的に上げる（入ったり切れたりで震えないように）
      const k = (rad + 0.02 - wp[i].y) / 0.02
      if (k > 0) pointRows(i, _v3.set(wp[i].x, Math.max(wp[i].y, rad + 0.006), wp[i].z), W.floor * Math.min(1, k), 2) // 押し上げるだけ
    }
    // 正規方程式 A = J^T W J + diag(減衰 + 引き戻し), b = J^T W e + 引き戻し
    A.fill(0); b.fill(0)
    for (let r = 0; r < rows; r++) {
      const o = r * nd, w2 = wr[r] * wr[r], e = err[r]
      for (let i = 0; i < nd; i++) {
        const ji = J[o + i]; if (ji === 0) continue
        const wji = w2 * ji; b[i] += wji * e
        const ro = i * nd; for (let k = i; k < nd; k++) { const jk = J[o + k]; if (jk !== 0) A[ro + k] += wji * jk }
      }
    }
    const boost = this.restBoost, fallen = this.state === 'fall' || this.state === 'down'
    for (let d = 0; d < nd; d++) {
      const D = dofs[d]; let rest = D.rest * boost * (fallen ? (D.j === 0 ? 0 : 0.35) : 1), re
      if (D.kind === 't') {
        // 骨盤は両足の上・立った高さへ戻ろうとする
        re = D.c === 0 ? this.footMid(0) - this.T.x : D.c === 2 ? this.footMid(2) + 0.005 - this.T.z : PELVIS_Y - this.T.y
        if (D.c !== 1) rest *= 0.5
      } else {
        _q1.copy(this.restFor(D.j)).multiply(_q2.copy(this.q[D.j]).invert()); rotvec(_q1, _v1); re = _v1.dot(D.ax)
      }
      A[d * nd + d] += rest + 0.02
      b[d] += rest * re
    }
    for (let i = 0; i < nd; i++) for (let k = 0; k < i; k++) A[i * nd + k] = A[k * nd + i]
    if (!cholSolve(A, b, dx, nd)) return
    let m = 0; for (let d = 0; d < nd; d++) m = Math.max(m, Math.abs(dx[d]) / (dofs[d].kind === 't' ? 0.03 : 0.12))
    const sc = m > 1 ? 1 / m : 1
    const acc = this.acc; for (const v of acc) v.set(0, 0, 0)
    for (let d = 0; d < nd; d++) { const D = dofs[d], v = dx[d] * sc; if (D.kind === 't') this.T.addScaledVector(D.ax, v); else acc[D.j].addScaledVector(D.ax, v) }
    for (let i = 0; i < this.n; i++) {
      const v = acc[i], a = v.length(); if (a < 1e-12) continue
      _q1.setFromAxisAngle(_v1.copy(v).multiplyScalar(1 / a), a)
      this.q[i].premultiply(_q1).normalize()
      if (i > 0) project(NODES[i], this.q[i])
    }
    this.fk()
  }
  footMid(c) { // 接地した足の真ん中
    let s = 0, n = 0; for (const f of this.feet) if (f.planted) { s += c === 0 ? f.A.x : f.A.z; n++ }
    return n ? s / n : (c === 0 ? 0 : 0)
  }
  restFor(j) { // 浮いた足は膝を軽く曲げた形が自然
    const f = j === this.feet[0].knee ? this.feet[0] : j === this.feet[1].knee ? this.feet[1] : null
    if (this.state === 'fall' && (j === this.feet[0].knee || j === this.feet[1].knee)) return this.qBuckle // 転ぶ時は膝が崩れる
    return f && !f.planted && !f.step ? this.qLiftKnee : this.qRest[j]
  }

  // 接地した脚を解析解（2本の骨のIK）で厳密に合わせる: 足が滑らない・骨の長さが変わらない
  projectLegs() {
    this.fk()
    for (let pass = 0; pass < 4; pass++) {
      let moved = false
      for (let it = 0; it < 3; it++) { // 届かない時は骨盤を足の方へ寄せる（手足を伸ばさない）
        let m = false
        for (const f of this.feet) if (f.planted) {
          const d = _v1.subVectors(f.heel > 0 ? f.Aeff : f.A, this.wp[f.hip]), L = d.length(), mx = 0.85 * 0.9995
          if (L > mx) { this.T.addScaledVector(d, (L - mx) / L); m = moved = true }
        }
        if (!m) break; this.fk()
      }
      for (const f of this.feet) if (f.planted) this.legIK(f)
      // 股関節・膝の可動域で足首が届かなかった分は、体ごと（骨盤を）ずらして足を床に合わせる
      let ex = 0, ey = 0, ez = 0, n = 0, big = 0
      for (const f of this.feet) if (f.planted) { const A = f.heel > 0 ? f.Aeff : f.A, a = this.wp[f.ankle]; ex += A.x - a.x; ey += A.y - a.y; ez += A.z - a.z; n++; big = Math.max(big, a.distanceTo(A)) }
      if (big < 0.001) break
      this.T.x += ex / n; this.T.y += ey / n; this.T.z += ez / n; this.fk()
    }
    for (const f of this.feet) if (f.planted) this.legIK(f)
    this.fk()
  }
  legIK(f) {
    // かかと上げ: 足首の背屈が限界を超える時は、つま先を軸に足を回してかかとを上げる（つま先は滑らない）
    let e = f.heel
    for (let it = 0; it < 4; it++) {
      _q1.setFromAxisAngle(AX.y, f.yaw); _q2.setFromAxisAngle(AX.x, -e); const Qf = _q3.multiplyQuaternions(_q1, _q2)
      f.Aeff.copy(TOE_OFF).applyQuaternion(Qf).negate().add(f.toe)
      this.leg2(f, f.Aeff)
      _q1.copy(this.wq[f.knee]).invert().multiply(Qf); _e.setFromQuaternion(_q1, 'ZXY')
      const lim = NODES[f.ankle].lim.x[1] * R, x = _e.x
      if (x > lim + 1e-4) e += x - lim
      else if (e > 0 && x < lim - 1e-4) e = Math.max(0, e - (lim - x))
      else break
      e = Math.min(e, 85 * R)
    }
    f.heel = e
    _q1.setFromAxisAngle(AX.y, f.yaw); _q2.setFromAxisAngle(AX.x, -e)
    this.q[f.ankle].copy(this.wq[f.knee]).invert().multiply(_q1).multiply(_q2); project(NODES[f.ankle], this.q[f.ankle])
  }
  leg2(f, A) { // 2本の骨のIK（太ももの基底を直接決める）
    const { wp, wq, q } = this
    const H = _v4.copy(wp[f.hip]), a = 0.43, b = 0.42
    const u = _v1.subVectors(A, H); let d = u.length(); u.multiplyScalar(1 / d)
    d = clamp(d, Math.abs(a - b) + 1e-4, a + b - 1e-5)
    const hint = _v2.subVectors(wp[f.knee], H); hint.addScaledVector(u, -hint.dot(u)) // 膝の向き: ソルバーが出した膝の位置
    if (hint.lengthSq() < 1e-8) { hint.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)); hint.addScaledVector(u, -hint.dot(u)) }
    hint.normalize()
    const cb = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sb = Math.sqrt(1 - cb * cb)
    const K = _v3.copy(H).addScaledVector(u, a * cb).addScaledVector(hint, a * sb)
    const Yb = _v5.subVectors(H, K).normalize(), Zb = _v6.copy(hint).negate(); Zb.addScaledVector(Yb, -Zb.dot(Yb)).normalize()
    const Xb = _v2.crossVectors(Yb, Zb)
    const qT = _q4.setFromRotationMatrix(_m.makeBasis(Xb, Yb, Zb))
    q[f.hip].copy(wq[NODES[f.hip].parent]).invert().multiply(qT); project(NODES[f.hip], q[f.hip])
    const cosK = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)
    q[f.knee].setFromAxisAngle(AX.x, -(Math.PI - Math.acos(cosK))); project(NODES[f.knee], q[f.knee])
    this.fk()
  }

  // NaN・異常値の検出と安全な姿勢への復帰（指示書48章）
  chk(tag) { const bad = !isFinite(this.T.x+this.T.y+this.T.z) || this.q.some(q=>!isFinite(q.x+q.y+q.z+q.w)) || this.w.some(w=>!isFinite(w.x+w.y+w.z)||w.lengthSq()>1e4) || this.vT.lengthSq()>100; if (bad) { console.log('BAD at', tag, this.T.toArray(), this.Tprev.toArray(), this.vT.toArray(), this.feet.map(f=>f.planted+' '+f.A.toArray()), this.w.map(w=>w.length().toFixed(1)).join(' ')); process.exit() } }
  guard() {
    let bad = !isFinite(this.T.x + this.T.y + this.T.z) || Math.abs(this.T.x) > 5 || this.T.y > 3 || this.T.y < -1
    for (const q of this.q) if (!isFinite(q.x + q.y + q.z + q.w)) bad = true
    for (const w of this.w) if (!isFinite(w.x + w.y + w.z) || w.lengthSq() > 1e4) bad = true
    if (!isFinite(this.vT.x + this.vT.y + this.vT.z) || this.vT.lengthSq() > 100) bad = true
    if (bad) { this.nanCount++; this.reset(true) }
  }

  // ---- 検査・デバッグ用の数値
  measure() {
    this.fk()
    let maxViol = 0, worst = ''
    NODES.forEach((nd, i) => { if (i === 0 || nd.type === 'fixed') return; const v = project(nd, this.q[i].clone(), true); if (v > maxViol) { maxViol = v; worst = nd.name } })
    let lenErr = 0
    NODES.forEach((nd, i) => { if (i === 0) return; lenErr = Math.max(lenErr, Math.abs(this.wp[i].distanceTo(this.wp[nd.parent]) - this.lenRest[i])) })
    const ang = {}; NODES.forEach((nd, i) => { if (i > 0 && nd.type !== 'fixed') ang[nd.name] = angles(nd, this.q[i]) })
    const r3 = a => a.map(v => Math.round(v * 1000) / 1000)
    let minY = 9; for (const nm of FLOOR_PTS) minY = Math.min(minY, this.wp[N[nm[0]]].y - nm[1])
    return {
      maxViol, worst, lenErr, minY, nan: this.nanCount, state: this.state, balOut: this.balOut, staggers: this.staggers,
      spineExt: ['spineL', 'spineM', 'spineU', 'chest'].reduce((s, k) => s + ang[k].x, 0), neckX: ang.neck.x,
      kneeR: -ang.kneeR.x, kneeL: -ang.kneeL.x, shR: ang.shR.flex, shL: ang.shL.flex,
      pelvis: r3(this.T.toArray()), com: r3(this.com.toArray()), comInside: this.comInside, comMargin: this.comMargin,
      head: r3(this.wp[N.head].toArray()), chest: r3(this.wp[N.chest].toArray()), handR: r3(this.wp[N.handR].toArray()), handL: r3(this.wp[N.handL].toArray()),
      heel: this.feet.map(f => f.heel / R), planted: this.feet.map(f => f.planted), ankles: this.feet.map(f => this.wp[f.ankle].toArray()), toes: this.feet.map(f => this.wp[f.toeN].toArray()),
      ang,
    }
  }
}
const FLOOR_PTS = [['head', 0.11], ['chest', 0.1], ['spineM', 0.1], ['pelvis', 0.1], ['handR', 0.04], ['handL', 0.04], ['elbowR', 0.04], ['elbowL', 0.04], ['kneeR', 0.05], ['kneeL', 0.05], ['toeR', SOLE - 0.002, 0], ['toeL', SOLE - 0.002, 1], ['heelR', SOLE - 0.002, 0], ['heelL', SOLE - 0.002, 1]]

// 対称正定値の連立一次方程式（コレスキー分解）
function cholSolve(A, b, x, n) {
  for (let j = 0; j < n; j++) {
    let s = A[j * n + j]; for (let k = 0; k < j; k++) s -= A[j * n + k] * A[j * n + k]
    if (!(s > 1e-12)) return false
    const d = Math.sqrt(s); A[j * n + j] = d
    for (let i = j + 1; i < n; i++) { let t = A[i * n + j]; for (let k = 0; k < j; k++) t -= A[i * n + k] * A[j * n + k]; A[i * n + j] = t / d }
  }
  for (let i = 0; i < n; i++) { let t = b[i]; for (let k = 0; k < i; k++) t -= A[i * n + k] * x[k]; x[i] = t / A[i * n + i] }
  for (let i = n - 1; i >= 0; i--) { let t = x[i]; for (let k = i + 1; k < n; k++) t -= A[k * n + i] * x[k]; x[i] = t / A[i * n + i] }
  return true
}
