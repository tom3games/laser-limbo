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
  step: 8.0,     // よろけた時の踏み出し（Phase 3）・踏ん張り。4 だと踏み出す足が重心の釣り合いに使われて後ろへ蹴り上がった（2026-12-20）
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
// 倒れた後の重さ（下へ引くだけ。床の行が受け止める）
const DOWN_PULL = [['pelvis', 0.6], ['chest', 1.2], ['head', 0.8], ['handR', 0.25], ['handL', 0.25], ['elbowR', 0.2], ['elbowL', 0.2], ['kneeR', 0.3], ['kneeL', 0.3], ['ankleR', 0.3], ['ankleL', 0.3]]
const FALL_DOWN_Y = 0.45 // 転んでいる胸がこの高さより下がったら「倒れた」（0.3 にすると転ぶ途中の骨盤の動きと床への入り込みが増えた）
const ARM_LIFT = 0.02 // 手・肘だけが床に入っている時に体ごと持ち上げる量の上限（m/コマ）
const DOWN_ROT = 0.04 // 横たわっている間の IK の1反復の回転の上限（rad）
const SOLVE_T = 1.2 // 立っている間、IK の解き進めで骨盤が動ける速さ（m/s）
// 踏ん張り（2026-12-20 本人「上半身が傾きすぎると、足などを使ってこけないように少し踏ん張る体勢をとる」）:
// 上半身（骨盤→胸）の傾きが 前後 fb 度・左右 lr 度（だ円で合わせる）を超えたら、傾いた側の足を外へ踏み出して足を開く。
// 前後の閾値は、ふつうに反る（24度）・前屈する（29度）より上。左右は体の作りで 20度ほどまでしか傾かないので低め
export const BRACE = { fb: 34, lr: 19, again: 0.75, spreadFB: 0.34, spreadLR: 0.4, lenFB: 0.22, lenLR: 0.16, cool: 0.5 }
export const SHUFFLE = { max: 0.06, perSec: 0.3 } // 立っていて脚が届かない足を、その場で着け直してよいずれ（m）と1秒あたりの量
export const ROOT_ROLL = 6, ROOT_ROLL1 = 3, ROOT_ROLL_CHEST = 1 // 骨盤のロールを戻す強さの倍率（両足・片足）
export const LEG = { shift: 0.03 }
const STAND_MAX = 0.028 // 立っている間に骨盤が1コマで動ける上限（m） // 脚が届かない時に骨盤をずらす量の上限（m/コマ。1コマの projectLegs 全部で）。届かない分は reachFail（踏み直す・転ぶ）へ
const REACH_TOL = 0.002 // 接地した足首が床の足から これ以上離れたら「届かない」（m）
const RISE_SEG =[0.6, 0.45, 0.55] // 座るまで・しゃがむまで・立つまで（秒）
const RISE_TIME = RISE_SEG.reduce((a, b) => a + b, 0)
const LIE_BOUNDS = { x: 0.75, z: 1.2 } // 倒れている時の骨盤の範囲（通路の中）
const TORSO_FLOOR = { head: 1, chest: 1, spineM: 1, pelvis: 1, shR: 1, shL: 1, kneeR: 1, kneeL: 1, toeR: 1, toeL: 1, heelR: 1, heelL: 1 } // 転倒中に「床に着いた」と見る点（手は支えに行くので含めない）
const ARM_J = ['clavR', 'shR', 'elbowR', 'clavL', 'shL', 'elbowL']
const DRAG_FOLLOW = 0.6 // 指で動かしている鎖の速度合わせ（1 なら IK の解に1コマで一致、小さいほど重い）
export const BAL = { legFail: 0.2, pelvisOut: 0.3, capT: 0.25, capMax: 0.05, stuckTime: 1.2, step: 0.035, fall: 0.09, fallTime: 0.55, fallHard: 0.26, pushCap: 0.07 }
// 立っている間の骨盤（目標姿勢）を置ける範囲: 高さの下限・着いた足の真ん中からの水平の距離（両足/片足）・1コマに寄せる量（2026-12-20 本人「すぐこける」）
export const PELVIS_REACH = { minY: 0.6, r2: 0.24, r1: 0.15, maxMove: 0.015, heel: 40 }
const BAL_K = { head: 0.35, chest: 0.75, hips: 0.6, handR: 0.12, handL: 0.12, kneeR: 0.2, kneeL: 0.2, footR: 0.1, footL: 0.1 }
const stiffOf = name => STIFF[name] ?? STIFF[name.replace(/[RL]$/, '')] ?? 0.03

// ---------------------------------------------------------------- 小道具
const _v1 = new V(), _v2 = new V(), _v3 = new V(), _v4 = new V(), _v5 = new V(), _v6 = new V(), _q1 = new Q(), _q2 = new Q(), _q3 = new Q(), _q4 = new Q(), _q5 = new Q(), _e = new THREE.Euler(), _m = new THREE.Matrix4()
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
const RESET_SLIDE = 0.5 // 姿勢リセットで足が立ち位置へ戻る速さ m/s

// 通常走行でも同じ関節と親子関係から補間中の当たり判定を作る。
export function forwardKinematics({ wp, wq, q, T }) {
  for (let i = 0; i < NODES.length; i++) {
    const p = NODES[i].parent
    if (p < 0) { wp[i].copy(T); wq[i].copy(q[i]) }
    else { wq[i].multiplyQuaternions(wq[p], q[i]); wp[i].copy(NODES[i].off).applyQuaternion(wq[p]).add(wp[p]) }
  }
}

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
    this.outT = 0; this.fallT = 0; this.stepCool = 0; this.balCool = 0; this.balOut = 0; this.balP = [0, 0]; this.staggers = 0; this.riseT = 0; this.stepTimes = []; this.stuckT = 0
    this.reset(true)
    this.qStand = this.q.map(q => q.clone()); this.Tstand = this.T.clone() // 起き上がりの行き先（その場で立った姿勢）
    // 起き上がりの段取りの姿勢（足を原点に置いた形を、起動時に IK で一度だけ作る）: 座る → しゃがむ → 立つ
    this.riseKeys = [
      this.makeKey(-0.42, [['hips', [0, 0.17, 0]], ['chest', [0, 0.55, 0.06]], ['handR', [0.28, 0.06, 0.16]], ['handL', [-0.28, 0.06, 0.16]]]), // 座って両手を後ろの床に
      this.makeKey(0, [['hips', [0, 0.52, 0.14]], ['chest', [0, 0.88, -0.1]], ['handR', [0.2, 0.42, -0.28]], ['handL', [-0.2, 0.42, -0.28]]]),   // 足の上にしゃがむ（腕は前へ）
      { q: this.qStand.map(q => q.clone()), T: this.Tstand.clone(), feetZ: 0 },
    ]
    this.reset(true)
  }

  fk() {
    const { wp } = this
    forwardKinematics(this)
    this.com.set(0, 0, 0)
    for (let k = 0; k < SEGS.length; k++) { const s = SEGS[k]; this.segP[k].lerpVectors(wp[s.from], wp[s.to], s.frac); this.com.addScaledVector(this.segP[k], s.m / MASS) }
  }

  // 立ち姿勢へ（hard=true は一瞬で＝起動時。false は「戻ろうとする」＝姿勢リセット: 指示書19章）
  reset(hard) {
    this.tasks.clear()
    if (hard) {
      this.state = 'stand'; this.fall = null; this.fallTasks = []; this.staggers = 0
      this.q.forEach((q, i) => q.copy(this.qRest[i])); this.T.set(0, PELVIS_Y, 0); this.fk()
      for (const f of this.feet) this.plantAt(f)
      for (let k = 0; k < 60; k++) this.solve()
      this.projectLegs(); this.updateSupport(); this.restBoost = 1; this.resetT = 0; this.resetSteps = null
      for (const w of this.w) w.set(0, 0, 0); this.vT.set(0, 0, 0); this.comPrev.copy(this.com); this.comVel.set(0, 0, 0)
      this.state = 'stand'; this.fall = null; this.fallTasks = []; this.outT = this.fallT = this.stepCool = this.balCool = 0
      if (this.qD) this.syncDesired()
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
  drag(id, goal) {
    const t = this.tasks.get(id); if (!t || t.kind !== 'drag') return
    t.goal.copy(goal); t.goal.y = Math.max(t.goal.y, 0.04)
    // 腰は脚が届く範囲までしか追わない（深くしゃがみすぎ・足の外へ出しすぎで転ばない。2026-12-20 本人「すぐこける」）
    if (id === 'hips' && this.state === 'stand' && this.plantedCount() === 2) {
      const mx = this.footMid(0), mz = this.footMid(2)
      t.goal.y = Math.max(t.goal.y, PELVIS_REACH.minY)
      const dx = t.goal.x - mx, dz = t.goal.z - mz, d = Math.hypot(dx, dz)
      if (d > PELVIS_REACH.r2 - 0.1) { t.goal.x = mx + dx / d * PELVIS_REACH.r2 - 0.1; t.goal.z = mz + dz / d * PELVIS_REACH.r2 - 0.1 }
    }
  }
  release(id) {
    const t = this.tasks.get(id); if (!t) return
    if (this.state === 'rise') { this.tasks.delete(id); return } // 起き上がり中に離した部位は保持しない（立った後にしゃがんだままにならない）
    t.target.copy(this.wp[t.node]); t.goal.copy(t.target); t.kind = 'hold'; t.w = W.hold * (id === 'chest' && this.state === 'stand' ? 1.4 : 1) // 胸は重い所なので離した姿勢を少し強く保つ（踏ん張った後に戻りすぎない。2026-12-20）
    const fi = FOOT_OF[id]; if (fi == null) return
    const f = this.feet[fi], isFoot = id.startsWith('foot')
    if (f.planted && isFoot) { this.tasks.delete(id); return } // 床の上の足は、その場に接地したまま
    if (!f.planted && this.wp[f.ankle].y < ANKLE_Y + 0.07) { // 床の近くで離したら、その真下に下ろす
      this.tasks.delete(id); const a = this.wp[f.ankle]; f.step = { goal: new V(a.x, ANKLE_Y, a.z), t: 0 }
    }
  }
  held() { return [...this.tasks.entries()].filter(([, t]) => t.kind === 'hold').map(([k]) => k) }

  makeKey(feetZ, goals) { // 起き上がりの段取りの姿勢を1つ作る（起動時だけ）
    this.reset(true); this.state = 'key'
    for (const f of this.feet) { this.plantAt(f, f.side * 0.122, feetZ); f.yaw = 0; f.toe.set(f.A.x, SOLE, f.A.z - 0.15) }
    this.T.z = feetZ * 0.5; this.fk()
    for (const [id, p] of goals) { this.grab(id); const t = this.tasks.get(id); t.target.set(...p); t.goal.set(...p) }
    for (let k = 0; k < 160; k++) { this.solve(); if (k % 4 === 3) this.projectLegs() }
    this.projectLegs()
    const key = { q: this.q.map(q => q.clone()), T: this.T.clone(), feetZ }
    this.tasks.clear(); this.state = 'stand'; return key
  }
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
    this.balance(dt)
    const hd = this.tasks.get('hips'); this.tBudget = hd && hd.kind === 'drag' ? 3.2 * dt : (this.state === 'down' ? 2 : 1) * SOLVE_T * dt // 立っている間の解き進めで骨盤が動ける量（このコマ）
    this.legBudget = LEG.shift * (this.state === 'fall' ? 2 : 1) // 脚を床に合わせるために骨盤をずらせる量（このコマの projectLegs 全部で。転んでいる間は落ちる速さの分だけ多く）
    this.footLogic(dt)
    const solveAll = () => { if (this.state === 'rise') this.riseDesired(); else for (let k = 0; k < this.iters; k++) this.solve() }
    if (this.mode === 'ik') {
      solveAll()
      this.storeDesired(); this.projectLegs(); this.fallTouchdown(); this.clampFreeFeet(); this.floorLift(); this.updateSupport(); this.landTouchingFeet(); if (this.reachFail()) { this.projectLegs(); this.clampFreeFeet(); this.floorLift(); this.updateSupport() }
    } else {
      // 1) IK の「目標姿勢」を前のコマの目標姿勢から解き進める（実際の姿勢はまだ書かない）。
      //    目標姿勢は IK だけが持つ状態、実際の姿勢は PD だけが書く状態 = 同じ関節を取り合わない
      const { q, qPrev, qD } = this
      for (let i = 0; i < this.n; i++) { qPrev[i].copy(q[i]); q[i].copy(qD[i]) } this.Tprev.copy(this.T); this.T.copy(this.TD); this.fk()
      solveAll(); this.keepPelvisReach(); if (this.state !== 'rise') this.projectLegs(); if (this.plantedCount() === 0) this.floorLift()
      this.storeDesired()
      for (let i = 0; i < this.n; i++) { qD[i].copy(q[i]); q[i].copy(qPrev[i]) } this.TD.copy(this.T); this.T.copy(this.Tprev); this.fk()
      // 2) 関節ごとのばね・ダンパ（PD）で目標へ。最大の加速度（筋力）と最大の角速度で制限
      const limp = this.state === 'fall' || this.state === 'down' ? 0.7 : 1
      // 指で動かしている部位から骨盤までの関節は、指に遅れないよう速度を直接合わせる（操作が最優先）。
      // それ以外の関節は、ばね・ダンパで追う（惰性で行き過ぎて戻る）
      const chain = this.chainMask.fill(0)
      for (const t of this.tasks.values()) if (t.kind === 'drag') for (let j = 0; j < this.n; j++) if (j > 0 && this.anc[t.node][j]) chain[j] = 1 // 骨盤（体全体）はばね・ダンパのまま
      // 接地した脚は床の拘束で決まる（この後 projectLegs が解析解で合わせる）ので、IK の解をそのまま使う
      for (const f of this.feet) if (f.planted) for (const j of [f.hip, f.knee, f.ankle]) chain[j] = 2
      // 足で立っている間は骨盤も脚と一緒に床の拘束で決まる（骨盤だけ遅れると脚が届かず体ごと跳ぶ）
      // 倒れて床に横たわっている間は、床の行を含む IK の解をそのまま使う（床の上で跳ねない・揺れない）
      const lying = this.state === 'down'; if (lying) chain.fill(2)
      const rootFixed = lying || this.plantedCount() > 0; if (rootFixed) chain[0] = 2
      // 転んでいる間・倒れた後の腕は、床をつかみに行く（IK の解に素直に従う = 手が床を抜けない）
      if (this.state === 'fall' || this.state === 'down') for (const nm of ARM_J) if (!chain[N[nm]]) chain[N[nm]] = 2
      // 自動の踏み出し中の脚も IK に素直に従わせる（床をすり抜けない）
      for (const f of this.feet) if (!f.planted && f.step) for (const j of [f.hip, f.knee, f.ankle]) chain[j] = 1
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
      // 骨盤の位置: 立っている時は IK の解（脚と一緒）、倒れた・起き上がり中はばね・ダンパ（体の重さの惰性）
      // 立っている間の骨盤は1コマ STAND_MAX まで（目標姿勢が大きく跳んでも、体はその分だけ遅れて追う。脚の届かない分は reachFail が足で片づける）
      if (rootFixed) { this.T.copy(this.TD); if (this.state === 'stand') { const d = this.T.distanceTo(this.Tprev); if (d > STAND_MAX) this.T.lerpVectors(this.Tprev, this.TD, STAND_MAX / d) } } else {
      _v2.subVectors(this.TD, this.T).multiplyScalar(w0 * w0).addScaledVector(this.vT, -2 * P.z * w0)
      const a = _v2.length(); if (a > P.acc) _v2.multiplyScalar(P.acc / a)
      this.vT.addScaledVector(_v2, dt); const sp = this.vT.length(); if (sp > maxV) this.vT.multiplyScalar(maxV / sp)
      this.T.addScaledVector(this.vT, dt) }
      this.fk(); this.clampFreeFeet(); this.floorLift()
      if (this.state === 'stand') this.legBudget = Math.max(0, Math.min(this.legBudget, STAND_MAX - this.T.distanceTo(this.Tprev))) // この先で骨盤を寄せる分も合わせて1コマ STAND_MAX まで
      // 3) 接地した脚は解析解で厳密に合わせる（足が滑らない）。この後の姿勢が最終
      this.projectLegs(); this.fallTouchdown(); this.clampFreeFeet(); this.updateSupport(); if (this.landTouchingFeet()) this.syncDesired()
      // 足が床に届かない姿勢は保てない: その足を踏み直すか、転ぶ（骨盤の移動は1コマ LEG.shift まで）
      if (this.reachFail()) {
        if (this.state === 'fall') this.legBudget = LEG.shift // 着け直した足に脚を合わせる分
        this.projectLegs()
        if (this.state === 'fall') { let un = false; for (const f of this.feet) if (f.planted && f.legErr > REACH_TOL) { f.planted = false; f.step = null; un = true } if (un) this.projectLegs() } // それでも届かない足は床から外す
        this.clampFreeFeet(); this.floorLift(); this.updateSupport(); this.syncDesired()
        if (this.state === 'fall') { this.fallTouchdown(); if (this.state === 'down') this.syncDesired() } // 足を着け直した結果つま先が床に入ったら、倒れたことにして床の上へ
      }
      if (this.state === 'fall' && this.plantedCount() > 0) this.clampArms() // 片足が床に残ったまま倒れる途中も、床へ伸ばした手は床の上で止める（floorLift は足が全部離れてから）
      // 4) 速度は「実際に動いた量 / dt」に置き直す（可動域や接地で止まった分は速度も消える = 跳ね返らない）
      for (let i = 0; i < this.n; i++) {
        if (NODES[i].type === 'fixed') continue
        _q1.copy(q[i]).multiply(_q2.copy(qPrev[i]).invert()); rotvec(_q1, this.w[i]).multiplyScalar(1 / dt)
        const s = this.w[i].length(), mx = this.pd[i].maxW * 2; if (s > mx) this.w[i].multiplyScalar(mx / s)
      }
      this.vT.subVectors(this.T, this.Tprev).multiplyScalar(1 / dt); const sv = this.vT.length(); if (sv > PD.trans.maxV) this.vT.multiplyScalar(PD.trans.maxV / sv)
    }
    _v1.subVectors(this.com, this.comPrev).multiplyScalar(1 / dt); this.comVel.lerp(_v1, 0.2); this.comPrev.copy(this.com)
    this.tBudget = this.legBudget = null; this.liftPrev = this.liftNow || 0; this.liftNow = 0
    this.guard()
  }
  // 足が着いていない時（倒れた・起き上がり中）は、体のどこも床にめり込まないよう体ごと持ち上げる（跳ねないよう持ち上げた分だけ）
  floorLift() {
    if (this.plantedCount() > 0) return
    this.T.x = clamp(this.T.x, -LIE_BOUNDS.x, LIE_BOUNDS.x); this.T.z = clamp(this.T.z, -LIE_BOUNDS.z, LIE_BOUNDS.z) // 通路の外へ出ない
    this.clampArms(); this.clampFreeFeet() // 手足が床に入った分は、まず手足だけを持ち上げる（体ごと持ち上げると倒れたまま 10cm 跳ねる）
    // 体（頭・胸・腰・肩・膝・足）が床に入った分は体ごと持ち上げる。手・肘だけが入っている分は1コマ 1cm まで（腕で体を押し上げる。一気に跳ね上げない）
    let mn = 0, mnArm = 0; for (const nm of FLOOR_PTS) { const d = this.wp[N[nm[0]]].y - nm[1]; if (TORSO_FLOOR[nm[0]]) { if (d < mn) mn = d } else if (d < mnArm) mnArm = d }
    mn = Math.min(mn, Math.max(mnArm, -ARM_LIFT))
    if (mn < 0) { this.T.y -= mn; this.liftNow = (this.liftNow || 0) - mn; this.fk() }
  }
  // 倒れている・転んでいる・起き上がり中に手や肘が床より下なら、肩（肘）から腕を回して床の上へ（曲げ具合は変えない）
  clampArms() {
    if (this.state === 'stand') return
    // 浮いた脚の膝も同じ（太ももを股関節から回す）: 膝が床に入ったまま体ごと持ち上げると、横たわったまま胸が 1〜2cm ぴくっと跳ねた
    const chains = []
    for (const k of ['R', 'L']) {
      chains.push([['sh' + k, 'elbow' + k, 0.04], ['sh' + k, 'hand' + k, 0.04], ['elbow' + k, 'hand' + k, 0.04]])
      if (!this.feet[k === 'R' ? 0 : 1].planted && !(this.state === 'rise' && this.riseT > RISE_SEG[0])) chains.push([['hip' + k, 'knee' + k, 0.05]])
    }
    for (const ch of chains) for (let it = 0; it < 4; it++) for (const [root, tip, rad] of ch) {
      if (it > 0 && ch.every(([, t, r]) => this.wp[N[t]].y >= r)) break
      const r = N[root], t = N[tip], pen = rad + 0.001 - this.wp[t].y; if (pen <= 0) continue
      const a = _v1.subVectors(this.wp[t], this.wp[r]), L = a.length(); if (L < 1e-6) continue
      const b = _v2.copy(a); b.y = Math.min(b.y + pen, L * 0.999); const hz = Math.sqrt(Math.max(0, L * L - b.y * b.y)), h0 = Math.hypot(a.x, a.z)
      if (h0 > 1e-6) { b.x = a.x / h0 * hz; b.z = a.z / h0 * hz } else b.x = hz
      _q1.setFromUnitVectors(a.normalize(), b.normalize()) // 世界での回転
      const p = NODES[r].parent; _q2.copy(this.wq[p]).invert(); this.q[r].premultiply(_q3.copy(_q2).multiply(_q1).multiply(this.wq[p])).normalize(); project(NODES[r], this.q[r]); this.fk()
    }
  }
  // 浮いている足（接地していない・指で持っていない）のつま先・かかとが床より下なら、その足を床の上へ持ち上げる（脚だけを解析解で）。
  // 体ごと持ち上げると、倒れている間に脚の形しだいで体が 10cm 跳ねるので、まず脚で受ける
  clampFreeFeet(force = false) {
    // 立っている間は landTouchingFeet がその場に着地させる。起き上がり中は足を床に着けて体を持ち上げる（脚を曲げて逃がさない）
    if (!force && (this.state === 'stand' || (this.state === 'rise' && this.riseT > RISE_SEG[0]))) return false // 座るまでは脚で床をよける（体ごと持ち上げると座る途中で腰が浮く）
    let any = false
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]; if (f.planted) continue
      const pen0 = SOLE - Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y); if (pen0 <= 0.0005) continue
      const keep = [f.hip, f.knee, f.ankle].map(j => this.q[j].clone())
      for (let it = 0; it < 4; it++) {
        let pen = SOLE - Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y); if (pen <= 0.0005) break
        // まず足の裏を床に沿わせる（向きはそのまま・足首の可動域の中で）
        const t = this.wp[f.toeN], a = this.wp[f.ankle], yaw = Math.atan2(-(t.x - a.x), -(t.z - a.z))
        _q1.setFromAxisAngle(AX.y, yaw); this.q[f.ankle].copy(this.wq[f.knee]).invert().multiply(_q1); project(NODES[f.ankle], this.q[f.ankle]); this.fk(); any = true
        pen = SOLE - Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y); if (pen <= 0.0005) break
        // まだ入っていれば足首ごと持ち上げる
        const qa = _q5.copy(this.wq[f.ankle]); this.leg2(f, _v5.copy(this.wp[f.ankle]).setY(this.wp[f.ankle].y + pen))
        this.q[f.ankle].copy(this.wq[f.knee]).invert().multiply(qa); project(NODES[f.ankle], this.q[f.ankle]); this.fk()
      }
      // 良くならなかった（脚が伸びきって持ち上がらない等）時は元へ戻す（体ごと持ち上げる側に任せる）
      if (SOLE - Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y) > pen0 - 1e-5) { [f.hip, f.knee, f.ankle].forEach((j, k) => this.q[j].copy(keep[k])); this.fk() }
    }
    return any
  }
  syncDesired() { for (let i = 0; i < this.n; i++) this.qD[i].copy(this.q[i]); this.TD.copy(this.T) }
  // 浮いている足（指で持っていない）のつま先・かかとが床に触れたら、その場で着地させる（床の下へ入れない）
  landTouchingFeet() {
    if (this.state !== 'stand') return false
    let landed = false
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]; if (f.planted || this.footDragged(i)) continue
      if (Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y) < SOLE - 0.0005 && this.plantedCount() > 0) {
        const a = this.wp[f.ankle]
        if (!this.canPlant(f, a.x, a.z)) { this.startFall(a.x - this.supportC[0], a.z - this.supportC[1], 'land'); return false } // 通路の外・開きすぎ = 足で受け止められない
        this.plantAt(f, a.x, a.z); landed = true
      }
    }
    if (landed) { this.projectLegs(); this.updateSupport() }
    return landed
  }
  // 立っている間の骨盤（目標姿勢）は、着いている足から脚が届く範囲に置く: 深くしゃがみすぎ・足の外へ出しすぎた所で脚が届かず転ぶのを防ぐ。
  // 指はそれより先へ行ってよい（届かない分は橙の線で見える）。転ぶのは重心が足の外へ大きく出た時（balance）だけ（2026-12-20 本人「すぐこける」）
  keepPelvisReach() {
    if (this.state !== 'stand' || globalThis.__noKPR) return
    const pl = this.feet.filter(f => f.planted); if (!pl.length) return
    let cx = 0, cz = 0; for (const f of pl) { cx += f.A.x; cz += f.A.z } cx /= pl.length; cz /= pl.length
    const R = pl.length === 2 ? PELVIS_REACH.r2 : PELVIS_REACH.r1, T = this.T, mv = PELVIS_REACH.maxMove
    let ch = false
    if (T.y < PELVIS_REACH.minY) { T.y = PELVIS_REACH.minY; ch = true }
    if (pl.some(f => f.heel > PELVIS_REACH.heel * R)) { T.y += 0.004; ch = true } // かかとが上がりきるほど低くは下げない（かかと 50度を超えると脚の解が毎コマ変わって震えた） // しゃがみの一番深い所で止める（それより下へは脚が折りたためない）
    if (T.y > PELVIS_Y + 0.004) { T.y = Math.max(PELVIS_Y + 0.004, T.y - mv); ch = true } // 脚は伸びきり以上に伸びない（膝を引き上げて骨盤ごと浮かない）
    const dx = T.x - cx, dz = T.z - cz, d = Math.hypot(dx, dz)
    if (d > R) { const k = Math.min(d - R, mv) / d; T.x -= dx * k; T.z -= dz * k; ch = true } // 1コマに動かすのは maxMove まで（片足が上がって範囲が変わった時に骨盤が跳ばない）
    if (ch) this.fk()
  }
  syncDesired() { for (let i = 0; i < this.n; i++) this.qD[i].copy(this.q[i]); this.TD.copy(this.T) }
  // 浮いている足（指で持っていない）のつま先・かかとが床に触れたら、その場で着地させる（床の下へ入れない）
  landTouchingFeet() {
    if (this.state !== 'stand') return false
    let landed = false
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]; if (f.planted || this.footDragged(i)) continue
      if (Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y) < SOLE - 0.0005 && this.plantedCount() > 0) {
        const a = this.wp[f.ankle]
        if (!this.canPlant(f, a.x, a.z)) { this.startFall(a.x - this.supportC[0], a.z - this.supportC[1], 'land'); return false } // 通路の外・開きすぎ = 足で受け止められない
        this.plantAt(f, a.x, a.z); landed = true
      }
    }
    if (landed) { this.projectLegs(); this.updateSupport() }
    return landed
  }
  canPlant(f, x, z) { // その位置に足を着けて立てるか（通路の中・もう片足から 0.75m 以内）
    const o = this.feet[f === this.feet[0] ? 1 : 0]
    return Math.abs(x) <= BOUNDS.x + 0.02 && z >= BOUNDS.zMin - 0.02 && z <= BOUNDS.zMax + 0.02 && (!o.planted || Math.hypot(x - o.A.x, z - o.A.z) < 0.75)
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
      // 前のコマで床に入った分だけ体を持ち上げた量が多い時は、起き上がりの進みを遅くする（体が床から押し上げられて1コマ 3cm 以上跳ばない。2026-12-20）
      const lift = this.liftPrev || 0
      this.riseT += dt * (this.riseT < RISE_SEG[0] + RISE_SEG[1] ? clamp(1 - (lift - 0.008) / 0.02, 0.4, 1) : 1) // 立つ段（足が床に着いた後）は遅くしない
      let grabbed = false; for (const [id, t] of this.tasks) if (t.kind === 'drag' && !this.riseKeep.has(id)) grabbed = true // 起き上がりの後で新しくつかんだ時だけ
      if (grabbed && this.riseT > 0.05) { // つかんだら補助をやめる（腰が高ければ立った扱い、低ければ倒れた扱い）
        if (this.T.y > 0.75) this.endRise(); else { this.state = 'down'; this.syncDesired(); this.fallTasks = DOWN_PULL.map(([nm, w]) => ({ node: N[nm], pull: new V(0, -0.2, 0), w })) }
      } else if (this.riseT > RISE_TIME + 0.3) this.endRise()
      return
    }
    // 速さの分は上限つき（姿勢を速く変えただけでは踏み出さない。押し出す力が無ければ筋力で止められる）
    let vx = this.comVel.x * BAL.capT, vz = this.comVel.z * BAL.capT; const vl = Math.hypot(vx, vz); if (vl > BAL.capMax) { vx *= BAL.capMax / vl; vz *= BAL.capMax / vl }
    let px = this.com.x + vx, pz = this.com.z + vz
    // 片足で立ち、上げた足を指で持っている（踏み出せない）時は押しの上限を広げる: 片足立ちを大きく押せば転ぶ
    const pinned = this.plantedCount() === 1 && (this.footDragged(0) || this.footDragged(1)) ? 4 : 1
    for (const [id, t] of this.tasks) {
      if (t.kind !== 'drag') continue
      const k = BAL_K[id] || 0, d = this.wpD[t.node]
      // 届かない分（指が体より先へ行った分）の押しは上限つき: 指を大きく動かしただけでは転ばない。転ぶのは重心そのものが大きく外れた時（2026-12-20）
      let ex = k * (t.target.x - d.x), ez = k * (t.target.z - d.z) * (id === 'hips' ? HIPS_WZ : 1); const el = Math.hypot(ex, ez), cap = BAL.pushCap * k * (FOOT_OF[id] == null ? pinned : 1)
      if (el > cap) { ex *= cap / el; ez *= cap / el }
      px += ex; pz += ez
    }
    this.balP = [px, pz]
    if (this.brace()) return
    // 骨盤が支えの外へ大きく出た（板のように傾いた）姿勢は保てない: 転ぶ
    if (this.support.length >= 3) { const rp = closestIn(this.support, this.T.x, this.T.z); if (!rp.inside && rp.dist > BAL.pelvisOut) { this.startFall(this.T.x - this.supportC[0], this.T.z - this.supportC[1], 'pelvis'); return } }
    const nPl = this.plantedCount(), r = this.support.length >= 3 ? closestIn(this.support, px, pz) : { inside: true, dist: 0 }
    const out = this.balOut = r.inside ? 0 : r.dist
    if (this.balCool > 0 || this.resetT > 0) { this.outT = this.fallT = 0; return }
    this.outT = out > BAL.step ? this.outT + dt : Math.max(0, this.outT - 2 * dt)
    this.fallT = out > BAL.fall ? this.fallT + dt : Math.max(0, this.fallT - dt)
    this.hardT = out > BAL.fallHard ? (this.hardT || 0) + dt : 0
    const stepping = this.feet.some(f => !f.planted && f.step)
    let stuck = false
    if (this.outT > 0.06 && this.stepCool <= 0 && !stepping) stuck = !this.tryStep(px, pz, out)
    // 踏み出せない（片足立ちで、上げた足を指で持っている等）まま押され続けるか、何歩出しても押し戻せない時も転ぶ
    // 押し出されている時間（踏み出しても戻せない・踏み出せない）。戻せれば減る
    this.stuckT = out > BAL.step ? this.stuckT + dt * (stuck ? 2 : 1) : Math.max(0, this.stuckT - 2 * dt)
    const recent = this.stepTimes.filter(t => this.time - t < 2.5).length
    if (this.fallT > BAL.fallTime || this.hardT > 0.1 || this.stuckT > BAL.stuckTime || (recent >= 3 && this.outT > 0.06 && !stepping)) this.startFall(px - this.supportC[0], pz - this.supportC[1], this.fallT > BAL.fallTime ? 'out' : this.hardT > 0.1 ? 'hard' : this.stuckT > BAL.stuckTime ? 'stuck' : 'steps')
  }
  brace() {
    const c = this.wp[N.chest], p = this.wp[N.pelvis], hx = c.x - p.x, hz = c.z - p.z, hl = Math.hypot(hx, hz), vy = Math.max(1e-4, c.y - p.y)
    // 体の向き（足の向きの平均）で前後・左右に分ける
    const yaw = (this.feet[0].yaw + this.feet[1].yaw) / 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw)
    const tFB = Math.atan2(Math.abs(hx * fx + hz * fz), vy) / R, tLR = Math.atan2(Math.abs(hx * fz - hz * fx), vy) / R
    const e = this.braceE = Math.hypot(tFB / BRACE.fb, tLR / BRACE.lr)
    if (e < BRACE.again) this.braceArmed = true
    if (e < 1 || this.braceArmed === false || this.balCool > 0 || this.resetT > 0 || this.stepCool > 0 || this.plantedCount() < 2 || this.feet.some(f => f.step) || hl < 1e-4) return false
    if (this.footDragged(0) || this.footDragged(1)) return false
    const ux = hx / hl, uz = hz / hl, lat = tLR / BRACE.lr > tFB / BRACE.fb, [f0, f1] = this.feet
    const spread = lat ? BRACE.spreadLR : BRACE.spreadFB, len = lat ? BRACE.lenLR : BRACE.lenFB
    const s0 = f0.A.x * ux + f0.A.z * uz, s1 = f1.A.x * ux + f1.A.z * uz
    if (Math.abs(s0 - s1) >= spread) { this.braceArmed = false; return false } // もう足が開いている
    const f = Math.abs(s0 - s1) < 0.03 ? (ux * f0.side >= 0 ? f0 : f1) : s0 > s1 ? f0 : f1, o = f === f0 ? f1 : f0, i = this.feet.indexOf(f)
    const so = f === f0 ? s1 : s0, sf = f === f0 ? s0 : s1, need = Math.max(0.06, Math.min(len, so + spread - sf))
    let x = clamp(f.A.x + ux * need, -BOUNDS.x, BOUNDS.x), z = clamp(f.A.z + uz * need, BOUNDS.zMin, BOUNDS.zMax)
    const dx = x - o.A.x, dz = z - o.A.z, dd = Math.hypot(dx, dz)
    if (dd < 0.16) { x = o.A.x + dx / (dd || 1) * 0.16; z = o.A.z + dz / (dd || 1) * 0.16 }
    if (!this.canPlant(f, x, z) || Math.hypot(x - o.A.x, z - o.A.z) > 0.62 || Math.hypot(x - f.A.x, z - f.A.z) < 0.04) { this.braceArmed = false; return false }
    f.planted = false; f.step = { goal: new V(x, ANKLE_Y, z), t: 0, auto: true, bal: true }
    this.stepCool = BRACE.cool; this.braceArmed = false; this.braces = (this.braces || 0) + 1; this.events.push('brace')
    return true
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
    if (best < 0 || bs < -1e8) return false
    const f = this.feet[best], other = this.feet[1 - best]
    const from = f.planted ? f.A : this.wp[f.ankle], len = clamp((out + 0.1) * 1.8, 0.15, 0.4)
    let x = clamp(from.x + ux * len, -BOUNDS.x, BOUNDS.x), z = clamp(from.z + uz * len, BOUNDS.zMin, BOUNDS.zMax)
    const dx = x - other.A.x, dz = z - other.A.z, dd = Math.hypot(dx, dz)
    if (other.planted && dd < 0.16) { x = other.A.x + dx / (dd || 1) * 0.16 + (dd < 1e-3 ? f.side * 0.16 : 0); z = other.A.z + dz / (dd || 1) * 0.16 }
    this.tasks.delete(best === 0 ? 'footR' : 'footL'); this.tasks.delete(best === 0 ? 'kneeR' : 'kneeL')
    f.planted = false; f.step = { goal: new V(x, ANKLE_Y, z), t: 0, auto: true, bal: true }
    this.stepCool = 0.45; this.outT = 0; this.staggers++; this.events.push('stagger'); this.stepTimes.push(this.time); if (this.stepTimes.length > 8) this.stepTimes.shift()
    return true
  }
  startFall(dx, dz, why = '') {
    this.fallWhy = why
    const L = Math.hypot(dx, dz); if (L < 1e-6) { dx = 0; dz = 1 } else { dx /= L; dz /= L }
    for (const [id, t] of [...this.tasks]) if (t.kind === 'hold') this.tasks.delete(id) // 保持は外す（崩れる）
    this.resetSteps = null; this.resetT = 0; this.hardT = 0
    for (const f of this.feet) if (!f.planted && f.step) { const a = this.wp[f.ankle]; f.step.goal.set(a.x, ANKLE_Y, a.z); f.step.bal = false } // 踏み出し途中なら、その場に下ろす
    const piv = new V(this.supportC[0], 0, this.supportC[1]), ch = this.wp[N.chest]
    const Lc = Math.max(0.6, Math.hypot(ch.x - piv.x, ch.y, ch.z - piv.z))
    const lean = Math.atan2((ch.x - piv.x) * dx + (ch.z - piv.z) * dz, ch.y)
    this.fall = { dir: new V(dx, 0, dz), side: new V(-dz, 0, dx), piv, L: Lc, th: Math.max(0.12, lean), om: Math.max(0.6, this.comVel.x * dx + this.comVel.z * dz), t: 0 }
    this.state = 'fall'; this.fallT = this.outT = this.stuckT = 0; this.stepTimes.length = 0; this.events.push('fall'); this.syncDesired()
  }
  fallStep(dt) {
    const F = this.fall; F.t += dt
    F.om += 9.8 / F.L * Math.sin(F.th) * dt; F.th = Math.min(1.5, F.th + F.om * dt)
    const s = Math.sin(F.th), c = Math.cos(F.th), T = this.fallTasks = []
    // 胸は足元を軸に倒れる弧の上（膝が崩れて腰が落ちる・腕は倒れる先の床へ伸びて支えようとする）
    T.push({ node: N.chest, target: new V(F.piv.x + F.dir.x * s * F.L, Math.max(0.16, c * F.L), F.piv.z + F.dir.z * s * F.L), w: 2.2 })
    T.push({ node: N.pelvis, pull: new V(F.dir.x * 0.05, -0.25, F.dir.z * 0.05), w: 1.0 })
    // 床から外れた足は床の上に残る（重さで床へ。脚ごと宙に浮いて体がゆっくり落ちるのを防ぐ）
    for (const f of this.feet) if (!f.planted) { const a = this.wp[f.ankle]; T.push({ node: f.ankle, target: new V(a.x, ANKLE_Y, a.z), w: 1.5 }) }
    if (F.th > 0.25) for (const [id, sg] of [['handR', 1], ['handL', -1]]) {
      const reach = s * F.L + 0.12, sd = sg * 0.24 * (F.dir.z > 0 ? -1 : 1)
      T.push({ node: N[id], target: new V(F.piv.x + F.dir.x * reach + F.side.x * sd, 0.07, F.piv.z + F.dir.z * reach + F.side.z * sd), w: 0.8 })
    }
    // 胸が低くなったか、膝や体が床に着いたら「倒れた」（膝から崩れて床に着いた時も、脚を床の下へ入れない）
    let touch = false; for (const nm of FLOOR_PTS) if (TORSO_FLOOR[nm[0]] && nm[2] == null && this.wp[N[nm[0]]].y - nm[1] < 0.004) touch = true
    if (this.wp[N.chest].y < FALL_DOWN_Y || (touch && F.t > 0.1) || F.t > 2.5) {
      // 床に着いた: その場の形で止まる（筋力は弱いまま・床に押しつける弱い力だけ）
      this.toDown()
    }
  }
  toDown() {
    // 足も床の拘束から外す（倒れた体を脚で支えない。足は床の上に置かれているだけ）
    this.state = 'down'; this.events.push('down')
    for (const f of this.feet) { f.planted = false; f.step = null }
    this.floorLift(); this.anchor = this.T.clone(); this.syncDesired()
    this.fallTasks = DOWN_PULL.map(([nm, w]) => ({ node: N[nm], pull: new V(0, -0.2, 0), w }))
  }
  // 転んでいる途中で膝や体が床より下に入りそうになったら、その場で「倒れた」にする（脚の拘束を外して床の上に置く）
  fallTouchdown() {
    if (this.state !== 'fall') return
    for (const nm of FLOOR_PTS) if (TORSO_FLOOR[nm[0]] && nm[2] == null && this.wp[N[nm[0]]].y - nm[1] < 0) { this.toDown(); return }
    // 足のつま先・かかとが脚で床の上へ逃がせないまま床に入った（横へ大きく倒れる途中）: 倒れたことにして体ごと床の上へ（2026-12-20）
    for (const f of this.feet) if (Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y) < SOLE - 0.004) { this.toDown(); return }
  }
  // 起き上がり補助: 今の姿勢から「その場で立った姿勢」へ、関節ごとに 1.3 秒かけて目標をなめらかに移す（実際の体はばね・ダンパで追う）。
  // 瞬間移動しない。指で部位をつかんだら補助をやめてその姿勢から操作できる
  startRise() {
    if (this.state !== 'fall' && this.state !== 'down') return
    this.state = 'rise'; this.riseT = 0; this.fall = null; this.fallTasks = []
    for (const [id, t] of [...this.tasks]) if (t.kind === 'hold') this.tasks.delete(id)
    for (const f of this.feet) { f.planted = false; f.step = null }
    this.riseQ0 = this.q.map(q => q.clone()); this.riseT0 = this.T.clone()
    this.riseKeep = new Set([...this.tasks].filter(([, t]) => t.kind === 'drag').map(([id]) => id))
    // 足を置く所: 今の骨盤の位置で座った時の足の位置（通路の中）。ここから先は足を動かさずに しゃがむ→立つ
    this.riseFeet = new V(clamp(this.T.x, -BOUNDS.x + 0.15, BOUNDS.x - 0.15), 0, clamp(this.T.z + this.riseKeys[0].feetZ, BOUNDS.zMin + 0.05, BOUNDS.zMax - 0.05))
    this.events.push('rise')
  }
  riseDesired() { // 補助の目標姿勢を this.q / this.T に書く（solve の代わり）: 横たわる → 座る → しゃがむ → 立つ
    let t = this.riseT, a = null, b = null, k = 0, ta = this.riseQ0, Ta = this.riseT0
    const K = this.riseKeys, place = (key, out) => out.set(key.T.x + this.riseFeet.x, key.T.y, key.T.z - key.feetZ + this.riseFeet.z)
    for (let i = 0; i < RISE_SEG.length; i++) {
      if (t <= RISE_SEG[i] || i === RISE_SEG.length - 1) { k = clamp(t / RISE_SEG[i], 0, 1); b = K[i]; if (i > 0) { ta = K[i - 1].q; Ta = place(K[i - 1], _v6) } break }
      t -= RISE_SEG[i]
    }
    const e = k * k * (3 - 2 * k)
    for (let i = 0; i < this.n; i++) this.q[i].slerpQuaternions(ta[i], b.q[i], e)
    this.T.lerpVectors(Ta, place(b, _v5), e)
    this.fk()
  }
  endRise() { // 立った: 足をその場に接地して通常へ
    this.fk(); for (const f of this.feet) this.plantAt(f, this.wp[f.ankle].x, this.wp[f.ankle].z)
    this.state = 'stand'; this.balCool = 1.0; this.resetT = 0.6; this.events.push('stood'); this.syncDesired()
  }
  getUp() { if (this.state === 'fall' || this.state === 'down') this.startRise(); else this.reset(false) }
  fallen() { return this.state === 'fall' || this.state === 'down' }

  footLogic(dt) {
    if (this.state === 'down' || this.state === 'rise') return // 倒れている間・起き上がり中は足を接地させない（指で動かすのは自由）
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
        // つま先かかとが床に当たったら、そこで着地（床の下へ入らない）
        const touch = f.step.t > 0.1 && Math.min(this.wp[f.toeN].y, this.wp[f.heelN].y) < SOLE - 0.004
        if ((f.step.t > 0.15 && a.y < ANKLE_Y + 0.02 && near) || touch || f.step.t > (f.step.bal ? 0.6 : 1.5)) {
          const far = f.step.bal && Math.hypot(a.x - f.step.goal.x, a.z - f.step.goal.z) > 0.25 // 踏み出した足が行き先から大きく外れたまま（体に振り回された）= 足で受け止められない
          if (this.state === 'stand' && (far || !this.canPlant(f, a.x, a.z))) this.startFall(a.x - this.supportC[0], a.z - this.supportC[1], far ? 'swing' : 'plant')
          else if (this.state !== 'stand' && a.y > ANKLE_Y + 0.03) f.step = null // 転んでいる途中で宙にある足は床に着けない（床の下へ引き込まない）
          else this.plantAt(f, clamp(a.x, -BOUNDS.x, BOUNDS.x), clamp(a.z, BOUNDS.zMin, BOUNDS.zMax))
        }
      }
      if (!f.planted && !other.planted && !f.step && this.state === 'stand') this.plantAt(f) // 両足とも浮かない（指示書20章。今の段階ではジャンプなし）。転んでいる途中で床から外した足は戻さない
    }
    // 姿勢リセット: ずれた足を1本ずつ踏み直す
    if (this.resetSteps && this.resetSteps.length) {
      // 姿勢リセット: 両足を立ち位置へ滑らせて戻す（踏み出し直しだと体が追いつく前に足が届かず、真ん中へ戻りきらなかった。2026-12-21）
      const air = this.feet.find(f => !f.planted), other0 = air && this.feet[air === this.feet[0] ? 1 : 0]
      if (air) { // 上げている足は、まず立ち位置へ踏み直す（もう片方が着いている時だけ）
        if (!air.step && other0.planted) { air.step = { goal: new V(air.side * 0.122, ANKLE_Y, 0), t: 0, auto: true }; this.tasks.delete(air.side > 0 ? 'footR' : 'footL') }
        else if (!air.step && !other0.planted) this.resetSteps = null
      }
      else if (this.feet.every(f => f.planted)) {
        let left = 0
        for (const f of this.feet) {
          const gx = f.side * 0.122, dx = gx - f.A.x, dz = -f.A.z, d = Math.hypot(dx, dz)
          if (d > 0.004) { const m = Math.min(d, RESET_SLIDE * dt); f.A.x += dx / d * m; f.A.z += dz / d * m; f.toe.set(f.A.x - Math.sin(f.yaw) * 0.15, SOLE, f.A.z - Math.cos(f.yaw) * 0.15); left++ }
        }
        if (!left) this.resetSteps = null
      }
    }
  }

  // 支持基底面（接地している足の範囲: 指示書13章）
  updateSupport() {
    this.fk()
    const pts = []
    // よろけて踏み出している足は、下ろす先に着いているものとして数える（踏み出した先で受け止める）
    const sup = f => f.planted || (f.step && f.step.bal), at = f => f.planted ? f.A : f.step.goal
    const nSup = (sup(this.feet[0]) ? 1 : 0) + (sup(this.feet[1]) ? 1 : 0)
    for (const f of this.feet) if (sup(f)) {
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw), A = at(f), hl = f.planted ? f.heel : 0
      const rear = 0.06 - 0.15 * clamp((hl - 3 * R) / (15 * R), 0, 1) // かかとが上がるほど支えはつま先側だけ
      for (const [fx, fz] of [[0.045, -0.17], [-0.045, -0.17], [0.05, rear], [-0.05, rear]]) pts.push([A.x + fx * c + fz * s, A.z - fx * s + fz * c])
    }
    this.support = hull(pts)
    // 重心を置きたい所: 両足なら足首の少し前の中点、片足ならその足の中ほど
    let cx = 0, cz = 0, n = 0; const fw = nSup === 1 ? 0.04 : 0.01
    for (const f of this.feet) if (sup(f)) { const A = at(f), hl = f.planted ? f.heel : 0, w = fw + 0.09 * clamp((hl - 3 * R) / (15 * R), 0, 1); cx += A.x - Math.sin(f.yaw) * w; cz += A.z - Math.cos(f.yaw) * w; n++ }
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
      // つま先・かかとが床より下がっていたら、その分だけ足首を高く運ぶ（足首の可動域でつま先が上がらない時に床をすり抜けない）
      const lift = (f.step.auto && k < 0.7 ? 0.08 : 0) + Math.max(0, SOLE - wp[f.toeN].y) + Math.max(0, SOLE - wp[f.heelN].y)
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
      if (D.kind === 't' && this.state === 'down') {
        // 横たわっている体は床との摩擦でその場に留まる（指で引いても体ごと床を滑っていかない）
        rest = D.c === 1 ? 0 : 0.25; re = D.c === 0 ? this.anchor.x - this.T.x : this.anchor.z - this.T.z
      } else if (D.kind === 't') {
        // 骨盤は両足の上・立った高さへ戻ろうとする
        re = D.c === 0 ? this.footMid(0) - this.T.x : D.c === 2 ? this.footMid(2) + 0.005 - this.T.z : nPl ? PELVIS_Y - this.T.y : 0
        if (D.c !== 1) rest *= 0.5
      } else {
        _q1.copy(this.restFor(D.j)).multiply(_q2.copy(this.q[D.j]).invert()); rotvec(_q1, _v1); re = _v1.dot(D.ax)
        // 立っている間の骨盤の左右の傾き（ロール）は強めに戻す: 上半身を横へ引いた時に骨盤ごと傾くと、上がった側の脚が床に届かず転んでいた（2026-12-20）
        if (D.j === 0 && D.ax === AX.z && this.state === 'stand' && nPl > 0 ) rest *= nPl === 2 ? (this.tasks.has('chest') ? ROOT_ROLL_CHEST : ROOT_ROLL) : ROOT_ROLL1 // 胸を指で動かしている・離して保っている時は今まで通り（指についていく・離した姿勢が残る）
      }
      A[d * nd + d] += rest + 0.02
      b[d] += rest * re
    }
    for (let i = 0; i < nd; i++) for (let k = 0; k < i; k++) A[i * nd + k] = A[k * nd + i]
    if (!cholSolve(A, b, dx, nd)) return
    // 1反復で動ける上限。転んでいる間の骨盤は重力で落ちる速さ程度に（膝が崩れて一気に沈まない）
    // 立っている間の骨盤は、1コマの解き進めで動ける量に上限（1.2m/s。腰を指で動かしている時は指の速さまで）:
    // 重心の行が強く引いた時に、骨盤が1コマで 10cm 以上跳ばないように（Phase 3 の sweep で 17cm/コマ が出ていた）
    if ((this.state === 'stand' || this.state === 'down') && this.tBudget != null) { const L = Math.hypot(dx[0], dx[1], dx[2]); if (L > this.tBudget) for (let d = 0; d < 3; d++) dx[d] *= this.tBudget / L }
    if (this.state === 'fall') { const tMax = 0.0025 + 0.004 * Math.min(1, this.fall.t / 0.5); for (let d = 0; d < 3; d++) dx[d] = clamp(dx[d], -tMax, tMax) }
    const rMax = this.state === 'down' ? DOWN_ROT : 0.12 // 横たわっている間は関節がゆっくり動く（倒れた瞬間に体がはね起きない）
    let m = 0; for (let d = 0; d < nd; d++) m = Math.max(m, Math.abs(dx[d]) / (dofs[d].kind === 't' ? 0.03 : rMax))
    const sc = m > 1 ? 1 / m : 1
    if (this.tBudget != null) this.tBudget = Math.max(0, this.tBudget - Math.hypot(dx[0], dx[1], dx[2]) * sc)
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
    return n ? s / n : (c === 0 ? this.T.x : this.T.z - 0.005) // 足が着いていなければ今の位置（引っぱらない）
  }
  restFor(j) { // 浮いた足は膝を軽く曲げた形が自然
    const f = j === this.feet[0].knee ? this.feet[0] : j === this.feet[1].knee ? this.feet[1] : null
    if (this.state === 'fall' && (j === this.feet[0].knee || j === this.feet[1].knee)) return this.qBuckle // 転ぶ時は膝が崩れる
    return f && !f.planted && !f.step ? this.qLiftKnee : this.qRest[j]
  }

  // 接地した脚を解析解（2本の骨のIK）で厳密に合わせる: 足が滑らない・骨の長さが変わらない
  // 骨盤をずらす量は1回（1コマ）で LEG.shift まで。足りずに届かない足は legErr に残し、呼び側（reachFail）が
  // その足を浮かせて踏み直すか、転倒へ回す（骨盤が1コマで何十cmも跳ぶ・脚が床に入るのを防ぐ）
  projectLegs() {
    this.fk(); let shifted = 0; this.legFail = 0
    const lim = this.legBudget ?? 9, budget = (v, L) => { const room = lim - shifted; if (room <= 1e-9) return false; if (L > room) v.multiplyScalar(room / L); shifted += Math.min(L, room); this.T.add(v); return true }
    for (let pass = 0; pass < 4; pass++) {
      for (let it = 0; it < 3; it++) { // 届かない時は骨盤を足の方へ寄せる（手足を伸ばさない）
        let m = false
        for (const f of this.feet) if (f.planted) {
          const d = _v1.subVectors(f.heel > 0 ? f.Aeff : f.A, this.wp[f.hip]), L = d.length(), mx = 0.85 * 0.9995
          if (L > mx && budget(d.multiplyScalar((L - mx) / L), L - mx)) m = true
        }
        if (!m) break; this.fk()
      }
      for (const f of this.feet) if (f.planted) this.legIK(f)
      // 股関節・膝の可動域で足首が届かなかった分は、体ごと（骨盤を）ずらして足を床に合わせる
      let ex = 0, ey = 0, ez = 0, n = 0, big = 0
      for (const f of this.feet) if (f.planted) { const A = f.heel > 0 ? f.Aeff : f.A, a = this.wp[f.ankle]; ex += A.x - a.x; ey += A.y - a.y; ez += A.z - a.z; n++; big = Math.max(big, a.distanceTo(A)) }
      if (big < 0.001) break
      _v1.set(ex / n, ey / n, ez / n); if (!budget(_v1, _v1.length())) break
      this.fk()
    }
    for (const f of this.feet) if (f.planted) this.legIK(f)
    this.fk()
    for (const f of this.feet) { f.legErr = f.planted ? this.wp[f.ankle].distanceTo(f.heel > 0 ? f.Aeff : f.A) : 0; this.legFail = Math.max(this.legFail, f.legErr) }
    this.legShifted = shifted; if (this.legBudget != null) this.legBudget = Math.max(0, this.legBudget - shifted)
  }
  // 脚が床の足まで届かなかった（projectLegs の上限で足りなかった）時: 立っていればその足を浮かせて骨盤の下へ踏み直す。
  // 支えの足が残らない・踏み直す先に着けない時は転ぶ。転んでいる途中なら、その足を床の拘束から外す（倒れる体を脚で止めない）
  reachFail() {
    let bad = this.feet.filter(f => f.planted && f.legErr > REACH_TOL); if (!bad.length) return false
    if (this.state === 'fall') { // 転んでいる途中: 床の近くの足は脚が届く所（今の足首の真下）へ滑らせて着け直す。床から離れた足は外す
      for (const f of bad) { const a = this.wp[f.ankle]; if (a.y < ANKLE_Y + 0.03 && this.canPlant(f, a.x, a.z)) this.plantAt(f, a.x, a.z); else { f.planted = false; f.step = null } }
      return true
    }
    if (this.state !== 'stand') return false
    // 立っている間に脚が床に届かないのは「姿勢の計算の行き詰まり」で、バランスを失ったのではない: 転ばずに足で片づける（2026-12-20 本人「すぐこける」。
    // 公開版で指で引いた時の転倒 47/200 のうち 39 がここだった）。転ぶのは balance（重心が足の外へ大きく出た時）だけ
    let fixed = false
    for (const f of bad) { // 膝・足を指で引いて届かない足は、床から上げる（片足立ちになる）
      const i = this.feet.indexOf(f), o = this.feet[1 - i]
      if (this.footDragged(i) && o.planted && o.legErr <= REACH_TOL) { f.planted = false; f.step = null; fixed = true }
    }
    const sf = this.feet.find(f => !f.planted && f.step) // 踏み出し中に軸足が届かない: 床の近くなら踏み出し中の足をその場に下ろして両足で受ける
    if (sf && bad.length) { const a = this.wp[sf.ankle]; if (a.y < ANKLE_Y + 0.12 && this.canPlant(sf, a.x, a.z)) { this.plantAt(sf, a.x, a.z); sf.step = null; fixed = true } }
    if (fixed) this.projectLegs()
    // 足首が床の足の近く（数cm）にある足は、その場で着け直す（足を少しにじらせる）。1秒あたり SHUFFLE.perSec まで
    this.shuffleUsed = Math.max(0, (this.shuffleUsed || 0) - SHUFFLE.perSec * (this.time - (this.shuffleAt ?? this.time))); this.shuffleAt = this.time
    for (const f of this.feet) if (f.planted && f.legErr > REACH_TOL) {
      const a = this.wp[f.ankle], A = f.heel > 0 ? f.Aeff : f.A, dh = Math.hypot(a.x - A.x, a.z - A.z), dy = a.y - A.y
      if (f.legErr < SHUFFLE.max && dy > -0.005 && dy < 0.04 && this.shuffleUsed + dh < SHUFFLE.perSec * 0.5 && this.canPlant(f, a.x, a.z)) {
        const ddx = a.x - A.x, ddz = a.z - A.z; f.A.x += ddx; f.A.z += ddz; f.toe.x += ddx; f.toe.z += ddz
        this.shuffleUsed += dh; this.shuffles = (this.shuffles || 0) + 1; fixed = true
      }
    }
    if (fixed) { this.projectLegs(); if (!this.feet.some(f => f.planted && f.legErr > REACH_TOL)) return true }
    // 腰が低すぎて脚が折りたためない（両足とも足首が床より下へ行く）: 骨盤を上げる。転ばずにしゃがみの一番深い所で止まる
    const low = this.feet.filter(f => f.planted && f.legErr > REACH_TOL)
    const kneeFlex = f => -2 * Math.atan2(this.q[f.knee].x, this.q[f.knee].w) / R
    if (low.length && low.every(f => kneeFlex(f) > 125 && f.legErr < 0.06 && this.wp[f.ankle].y < (f.heel > 0 ? f.Aeff : f.A).y - REACH_TOL * 0.5)) {
      const up = Math.min(0.03, Math.max(...low.map(f => (f.heel > 0 ? f.Aeff : f.A).y - this.wp[f.ankle].y)) + 0.002)
      this.T.y += up; this.legBudget = 0.01; this.projectLegs(); if (!this.feet.some(f => f.planted && f.legErr > REACH_TOL)) return true
    }
    bad.length = 0; for (const f of this.feet) if (f.planted && f.legErr > REACH_TOL) bad.push(f)
    if (!bad.length) return true
    const good = this.feet.filter(f => f.planted && f.legErr <= REACH_TOL)
    const f = bad.length === 1 && good.length === 1 ? bad[0] : null, h = f && this.wp[f.hip]
    const gx = f && clamp(h.x + f.side * 0.03, -BOUNDS.x, BOUNDS.x), gz = f && clamp(h.z, BOUNDS.zMin, BOUNDS.zMax)
    if (!f || this.footDragged(this.feet.indexOf(f)) || !this.canPlant(f, gx, gz)) {
      if (globalThis.__RF) __RF.push({ bad: bad.map(f => { const a = this.wp[f.ankle], A = f.heel > 0 ? f.Aeff : f.A; return [(f === this.feet[0] ? 'R' : 'L'), +(f.legErr * 100).toFixed(1), +((a.y - A.y) * 100).toFixed(1)] }), good: good.length, pl: this.plantedCount(), step: this.feet.map(f => !!f.step).join(), drag: f ? this.footDragged(this.feet.indexOf(f)) : null, can: f ? this.canPlant(f, gx, gz) : null, Ty: +this.T.y.toFixed(2), sh: +(this.shuffleUsed||0).toFixed(2) })
      const [px, pz] = this.balP; this.startFall(px - this.supportC[0] || this.T.x - this.supportC[0], pz - this.supportC[1] || this.T.z - this.supportC[1], 'reach')
      return this.reachFail() // 転び始めた: 転倒中の扱い（足を届く所へ滑らせる・離れた足は外す）
    }
    f.planted = false; f.step = { goal: new V(gx, ANKLE_Y, gz), t: 0, auto: true, bal: true }
    this.clampFreeFeet(true) // 届かずに床より下にあった足は、上げた時に床の上へ（1コマだけ床に入って見えないように）
    this.stepCool = 0.45; this.staggers++; this.events.push('stagger'); this.stepTimes.push(this.time); if (this.stepTimes.length > 8) this.stepTimes.shift()
    return true
  }
  legIK(f) {
    // かかと上げ: 足首の背屈が限界を超える時は、つま先を軸に足を回してかかとを上げる（つま先は滑らない）
    let e = f.heel
    for (let it = 0; it < 8; it++) {
      _q1.setFromAxisAngle(AX.y, f.yaw); _q2.setFromAxisAngle(AX.x, -e); const Qf = _q3.multiplyQuaternions(_q1, _q2)
      f.Aeff.copy(TOE_OFF).applyQuaternion(Qf).negate().add(f.toe)
      this.leg2(f, f.Aeff)
      _q1.copy(this.wq[f.knee]).invert().multiply(Qf); _e.setFromQuaternion(_q1, 'ZXY')
      // 足首にはねじれ（y）が無いので、すねの向きを足の向きに合わせる（脚を股関節-足首の線のまわりに回す。膝はつま先の方へ）。
      // 合わないままだと足首の y が捨てられ、足が回ってつま先が 1mm 以上ずれた（深くしゃがむ・Phase 3 で特定）
      if (Math.abs(_e.y) > 0.002) { this.twistLeg(f, f.Aeff, _e.y, Qf); _q1.copy(this.wq[f.knee]).invert().multiply(Qf); _e.setFromQuaternion(_q1, 'ZXY') }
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
  twistLeg(f, A, ang, Qf) { // 脚を股関節-足首の線のまわりに回して、足首に要るねじれ ang を 0 へ（向きは試して小さくなる方）
    const H = this.wp[f.hip], u = _v4.subVectors(A, H).normalize(), p = NODES[f.hip].parent, q0 = _q4.copy(this.q[f.hip])
    const yOf = () => { _q1.copy(this.wq[f.knee]).invert().multiply(Qf); return _e.setFromQuaternion(_q1, 'ZXY').y }
    let best = Math.abs(ang), bq = q0.clone(), bs = 0
    // 前のコマと同じ向きを先に試し、もう一方は はっきり良い時だけ選ぶ（深くしゃがんでかかとが上がった時、向きがコマごとに入れ替わって脚が震えた。2026-12-20）
    const first = f.twSign || 1
    for (const sg of [first, -first]) {
      this.q[f.hip].copy(q0); _q2.setFromAxisAngle(u, sg * ang)
      _q1.copy(this.wq[p]).invert().multiply(_q2).multiply(this.wq[p]); this.q[f.hip].premultiply(_q1).normalize(); project(NODES[f.hip], this.q[f.hip]); this.fk()
      const y = Math.abs(yOf()); if (y < (bs ? best * 0.8 : best) - 1e-6) { best = y; bq.copy(this.q[f.hip]); bs = sg }
    }
    if (bs) f.twSign = bs
    this.q[f.hip].copy(bq); this.fk()
  }
  leg2(f, A) { // 2本の骨のIK（太ももの基底を直接決める）
    const { wp, wq, q } = this
    const H = _v4.copy(wp[f.hip]), a = 0.43, b = 0.42
    const u = _v1.subVectors(A, H); let d = u.length(); u.multiplyScalar(1 / d)
    d = clamp(d, Math.abs(a - b) + 1e-4, a + b - 1e-5)
    // 膝の向き: 今の太ももの「前」（膝が曲がる向き）。前は「ソルバーが出した膝の位置」を使っていたが、膝が伸びきると
    // 向きが定まらず（足首がずれていると後ろ向きにもなる）、太ももがねじれの限界（35度）まで回って足首が届かない →
    // 骨盤が体ごとずらされ、コマごとに 5〜13cm 揺れていた（Phase 3 で特定）。太ももの向きならねじれが前のコマから続く
    const hint = _v2.set(0, 0, -1).applyQuaternion(wq[f.hip]); hint.addScaledVector(u, -hint.dot(u))
    if (hint.lengthSq() < 1e-6) { hint.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)); hint.addScaledVector(u, -hint.dot(u)) }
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
  guard() {
    let bad = !isFinite(this.T.x + this.T.y + this.T.z) || Math.abs(this.T.x) > 5 || this.T.y > 3 || this.T.y < -1
    for (const q of this.q) if (!isFinite(q.x + q.y + q.z + q.w)) bad = true
    for (const w of this.w) if (!isFinite(w.x + w.y + w.z)) bad = true
    if (!isFinite(this.vT.x + this.vT.y + this.vT.z)) bad = true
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
const FLOOR_PTS = [['head', 0.11], ['chest', 0.1], ['spineM', 0.1], ['pelvis', 0.1], ['shR', 0.06], ['shL', 0.06], ['handR', 0.04], ['handL', 0.04], ['elbowR', 0.04], ['elbowL', 0.04], ['kneeR', 0.05], ['kneeL', 0.05], ['toeR', SOLE - 0.002, 0], ['toeL', SOLE - 0.002, 1], ['heelR', SOLE - 0.002, 0], ['heelL', SOLE - 0.002, 1]]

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
