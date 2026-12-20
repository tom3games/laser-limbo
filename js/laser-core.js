// レーザーの定義・パターン・人体との当たり判定（描画なし。node でもブラウザでも同じ物を使う）
// 座標は body.js と同じ: X=左右（キャラの右が +X）, Y=上, Z=通路の奥行き（+Z が奥。レーザーは奥から -Z へ進む）
import { N } from './body.js?v=4'

export const CW = 1.05, CH = 2.5 // 通路の半幅・高さ（main.js の通路と同じ値）
export const ZS = 10             // レーザーが生まれる門の位置（体から 10m 奥）
export const Z_END = -4          // ここまで来たら消す（カメラの手前）
export const LASER_R = 0.004     // 当たり判定の半径（見た目の芯は 0.008。発光は判定にしない: 指示書22・27章）
export const NEAR = 0.04         // これより近くを通ったら「ギリギリ回避」（4cm）

// ---------------------------------------------------------------- 人体の当たり判定（見た目のカプセルと同じ太さ: 指示書27章）
// 端点 = 節の位置 + 節の向き×ずらし。胴は見た目が楕円（横 0.165・前後 0.10）なので、左右に並べた2本のカプセルで包む
const TL = 0.065 // 胴のカプセルの左右のずらし
const torso = (a, b, oa, ob, side, part) => ({ part, a, b, oa: [side * TL, oa, 0], ob: [side * TL, ob, 0], r: 0.10 })
export const COLLIDERS = [
  { part: 'head', a: N.head, b: N.head, oa: [0, -0.01, 0], ob: [0, 0.015, 0], r: 0.098 },
  { part: 'head', a: N.chest, b: N.neck, oa: [0, 0.02, 0], ob: [0, 0, 0], r: 0.05 }, // 首（頭と同じ扱い）
  ...[1, -1].flatMap(s => [
    torso(N.pelvis, N.spineL, -0.06, 0, s, 'hips'), torso(N.spineL, N.spineM, 0, 0, s, 'hips'),
    torso(N.spineM, N.spineU, 0, 0, s, 'chest'), torso(N.spineU, N.chest, 0, 0.06, s, 'chest'),
  ]),
  ...['R', 'L'].flatMap(k => [
    { part: 'shoulder' + k, a: N['clav' + k], b: N['sh' + k], r: 0.064 },
    { part: 'arm' + k, a: N['sh' + k], b: N['elbow' + k], r: 0.05 },
    { part: 'arm' + k, a: N['elbow' + k], b: N['wrist' + k], r: 0.041 },
    { part: 'hand' + k, a: N['wrist' + k], b: N['hand' + k], oa: [0, -0.01, 0], ob: [0, 0, 0], r: 0.04 },
    { part: 'leg' + k, a: N['hip' + k], b: N['knee' + k], r: 0.077 },
    { part: 'leg' + k, a: N['knee' + k], b: N['ankle' + k], r: 0.058 },
    { part: 'foot' + k, a: N['ankle' + k], b: N['ankle' + k], oa: [0, -0.035, -0.145], ob: [0, -0.035, 0.035], r: 0.045 },
  ]),
]
for (const c of COLLIDERS) { c.oa = c.oa || [0, 0, 0]; c.ob = c.ob || [0, 0, 0] }
export const NC = COLLIDERS.length

// 体の今の姿勢から、各カプセルの端点を Float64Array（NC×6: ax ay az bx by bz）に書く
function rot(q, o, out, k) { // 四元数 q でベクトル o を回す
  const x = o[0], y = o[1], z = o[2], qx = q.x, qy = q.y, qz = q.z, qw = q.w
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z
  out[k] = ix * qw + iw * -qx + iy * -qz - iz * -qy; out[k + 1] = iy * qw + iw * -qy + iz * -qx - ix * -qz; out[k + 2] = iz * qw + iw * -qz + ix * -qy - iy * -qx
}
export function capsulesOf(wp, wq, out = new Float64Array(NC * 6)) {
  for (let i = 0; i < NC; i++) {
    const c = COLLIDERS[i], k = i * 6
    rot(wq[c.a], c.oa, out, k); out[k] += wp[c.a].x; out[k + 1] += wp[c.a].y; out[k + 2] += wp[c.a].z
    rot(wq[c.b], c.ob, out, k + 3); out[k + 3] += wp[c.b].x; out[k + 4] += wp[c.b].y; out[k + 5] += wp[c.b].z
  }
  return out
}

// ---------------------------------------------------------------- 線分どうしの最短距離（3D）
let _s = 0, _t = 0
export function segSeg(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz
  let s, t
  if (a <= 1e-12 && e <= 1e-12) { s = t = 0 }
  else if (a <= 1e-12) { s = 0; t = Math.min(1, Math.max(0, f / e)) }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz
    if (e <= 1e-12) { t = 0; s = Math.min(1, Math.max(0, -c / a)) }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0
      t = (b * s + f) / e
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)) }
    }
  }
  _s = s; _t = t
  const dx = p1x + d1x * s - (p2x + d2x * t), dy = p1y + d1y * s - (p2y + d2y * t), dz = p1z + d1z * s - (p2z + d2z * t)
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}
export const lastST = () => [_s, _t]

// ---------------------------------------------------------------- レーザーの線（通路の断面の上の線分）
// spec: { k:'h', y } 水平 / { k:'v', x } 垂直 / { k:'d', x, y, deg } 点(x,y)を通る角度 deg の斜め
//       y0 / x0 を付けると、門(ZS)から z=MOVE_END までの間に y0→y（x0→x）へ動く（高さが変わるレーザー: 指示書23-7）
export const MOVE_END = 2.2
export function lineAt(spec, z, mirror, out) {
  let x = spec.x ?? 0, y = spec.y ?? 0
  if (spec.y0 != null || spec.x0 != null) {
    const u = Math.min(1, Math.max(0, (ZS - z) / (ZS - MOVE_END))), e = u * u * (3 - 2 * u)
    if (spec.y0 != null) y = spec.y0 + (y - spec.y0) * e
    if (spec.x0 != null) x = spec.x0 + (x - spec.x0) * e
  }
  const m = mirror ? -1 : 1
  if (spec.k === 'h') { out[0] = -CW; out[1] = y; out[2] = CW; out[3] = y; return out }
  if (spec.k === 'v') { out[0] = m * x; out[1] = 0; out[2] = m * x; out[3] = CH; return out }
  // 斜め: 通路の断面の長方形で切る
  const a = (spec.deg * Math.PI) / 180, dx = Math.cos(a) * m, dy = Math.sin(a), px = m * x, py = y
  let t0 = -1e9, t1 = 1e9
  const clip = (p, d, lo, hi) => { if (Math.abs(d) < 1e-9) return; let ta = (lo - p) / d, tb = (hi - p) / d; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb) }
  clip(px, dx, -CW, CW); clip(py, dy, 0, CH)
  out[0] = px + dx * t0; out[1] = py + dy * t0; out[2] = px + dx * t1; out[3] = py + dy * t1; return out
}

// ---------------------------------------------------------------- パターン（回避できる配置を手で設計し、tools/patterns.mjs で代表姿勢に当てて確かめる: 指示書25・26章）
// warn: 予告の秒, app: 門から体まで来る秒（速さは 10m/app）, gap: 通り過ぎてから次の予告までの秒
// lv: 難しさ（1 初級〜4 最上級: 指示書30章）。mirror: 左右反転してよい
// 床から開く V 字（2026-12-20 本人「ずっと寝転がってるだけでいい」）: 足を閉じて立っていれば脚の外を抜け、寝転んだ体（床から 25cm・左右 ±25cm）には当たる
const FV_Y = -0.62, FV_DEG = 72
const FV = [{ k: 'd', x: 0, y: FV_Y, deg: FV_DEG }, { k: 'd', x: 0, y: FV_Y, deg: 180 - FV_DEG }]
const FH = { k: 'd', x: 0, y: FV_Y, deg: FV_DEG } // V の片側だけ
export const PATTERNS = [
  // 初級: 1本・遅い・頭か腰を動かすだけ
  { id: 'head-high', lv: 1, warn: 1.5, app: 4.6, gap: 1.0, mirror: false, lasers: [{ k: 'h', y: 1.6 }] },
  { id: 'brow', lv: 1, warn: 1.5, app: 4.6, gap: 1.0, mirror: true, lasers: [{ k: 'd', x: 0, y: 1.57, deg: -6 }] },
  { id: 'shoulder', lv: 1, warn: 1.4, app: 4.4, gap: 1.0, mirror: false, lasers: [{ k: 'h', y: 1.5 }] },
  { id: 'tilt-low', lv: 1, warn: 1.4, app: 4.4, gap: 1.0, mirror: true, lasers: [{ k: 'd', x: 0, y: 1.62, deg: 14 }] },
  { id: 'hand-gap', lv: 1, warn: 1.4, app: 4.2, gap: 1.0, mirror: true, lasers: [{ k: 'v', x: 0.265 }] },
  { id: 'neck', lv: 1, warn: 1.4, app: 4.2, gap: 1.1, mirror: false, lasers: [{ k: 'h', y: 1.54 }] },
  { id: 'floor-v', lv: 1, warn: 1.5, app: 4.6, gap: 1.1, mirror: false, lasers: FV },
  { id: 'floor-half', lv: 1, warn: 1.4, app: 4.4, gap: 1.1, mirror: true, lasers: [FH] },
  // 中級: 水平と垂直・複数・足や腕も使う
  { id: 'gate-narrow', lv: 2, warn: 1.3, app: 3.8, gap: 1.0, mirror: false, lasers: [{ k: 'v', x: 0.27 }, { k: 'v', x: -0.27 }] },
  { id: 'corner', lv: 2, warn: 1.3, app: 3.8, gap: 1.0, mirror: true, lasers: [{ k: 'h', y: 1.56 }, { k: 'v', x: 0.27 }] },
  { id: 'diag-mid', lv: 2, warn: 1.3, app: 3.6, gap: 1.0, mirror: true, lasers: [{ k: 'd', x: 0, y: 1.3, deg: 32 }] },
  { id: 'chest-high', lv: 2, warn: 1.3, app: 3.6, gap: 1.1, mirror: false, lasers: [{ k: 'h', y: 1.38 }] },
  { id: 'side-arm', lv: 2, warn: 1.3, app: 4.0, gap: 1.0, mirror: true, lasers: [{ k: 'v', x: 0.22 }] },
  { id: 'duck-v', lv: 2, warn: 1.3, app: 4.0, gap: 1.1, mirror: false, lasers: [{ k: 'h', y: 1.56 }, ...FV] },
  { id: 'rising', lv: 2, warn: 1.2, app: 3.6, gap: 1.0, mirror: false, lasers: [{ k: 'h', y0: 2.2, y: 1.42 }] },
  // 上級: 斜め・狭い開口・前の姿勢から素早く
  { id: 'diag-steep', lv: 3, warn: 1.1, app: 3.0, gap: 0.9, mirror: true, lasers: [{ k: 'd', x: -0.3, y: 1.2, deg: 55 }] },
  { id: 'gate-low', lv: 3, warn: 1.1, app: 3.0, gap: 0.9, mirror: false, lasers: [{ k: 'h', y: 1.45 }, { k: 'v', x: 0.3 }, { k: 'v', x: -0.3 }] },
  { id: 'x-cross', lv: 3, warn: 1.1, app: 3.0, gap: 1.0, mirror: false, lasers: [{ k: 'd', x: 0, y: 1.55, deg: 22 }, { k: 'd', x: 0, y: 1.55, deg: -22 }] },
  { id: 'low-corner', lv: 3, warn: 1.1, app: 2.8, gap: 0.9, mirror: true, lasers: [{ k: 'h', y: 1.5 }, { k: 'v', x: -0.275 }] },
  { id: 'sweep-side', lv: 3, warn: 1.1, app: 2.8, gap: 0.9, mirror: true, lasers: [{ k: 'v', x0: 0.8, x: 0.25 }] },
  { id: 'limbo-v', lv: 3, warn: 1.2, app: 3.2, gap: 1.0, mirror: false, lasers: [{ k: 'h', y: 1.45 }, ...FV] },
  { id: 'half-high', lv: 3, warn: 1.1, app: 3.0, gap: 1.0, mirror: true, lasers: [FH, { k: 'h', y: 1.5 }] },
  { id: 'chest-fast', lv: 3, warn: 1.0, app: 2.8, gap: 1.0, mirror: false, lasers: [{ k: 'h', y: 1.28 }] },
  // 最上級: 高さが変わる・複合・姿勢の切り替え
  { id: 'drop', lv: 4, warn: 1.0, app: 2.6, gap: 0.9, mirror: false, lasers: [{ k: 'h', y0: 1.75, y: 1.3 }] },
  { id: 'diag-gate', lv: 4, warn: 1.0, app: 2.6, gap: 0.9, mirror: true, lasers: [{ k: 'd', x: -0.1, y: 1.4, deg: 30 }, { k: 'v', x: 0.32 }] },
  { id: 'box', lv: 4, warn: 1.0, app: 2.4, gap: 0.9, mirror: true, lasers: [{ k: 'h', y: 1.4 }, { k: 'v', x: 0.29 }] },
  { id: 'x-low', lv: 4, warn: 0.9, app: 2.4, gap: 0.9, mirror: false, lasers: [{ k: 'd', x: 0, y: 1.42, deg: 18 }, { k: 'd', x: 0, y: 1.42, deg: -18 }] },
  { id: 'sweep-drop', lv: 4, warn: 0.9, app: 2.2, gap: 0.9, mirror: true, lasers: [{ k: 'v', x0: 0.8, x: 0.28 }, { k: 'h', y0: 1.9, y: 1.5 }] },
  { id: 'drop-v', lv: 4, warn: 1.0, app: 2.8, gap: 1.0, mirror: false, lasers: [{ k: 'h', y0: 1.75, y: 1.42 }, ...FV] },
  { id: 'final', lv: 4, warn: 1.0, app: 2.2, gap: 1.2, mirror: false, lasers: [{ k: 'h', y: 1.37 }, { k: 'v', x: 0.29 }, { k: 'v', x: -0.29 }] },
]

// 1回の通常モードの並び: 段ごとに順番を混ぜ、左右反転を足す（指示書25章「ランダム生成」は固定パターンの変化だけ）
export function makeRun(rand = Math.random) {
  const out = []
  for (let lv = 1; lv <= 4; lv++) {
    const tier = PATTERNS.filter(p => p.lv === lv)
    // 初級の最初の1本は必ず「頭の高さ」（初見で何が起きるか分かる）
    const first = lv === 1 ? tier.shift() : null
    for (let i = tier.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [tier[i], tier[j]] = [tier[j], tier[i]] }
    if (first) tier.unshift(first)
    for (const p of tier) out.push({ p, mirror: p.mirror && rand() < 0.5 })
  }
  return out
}

// ---------------------------------------------------------------- 静止した姿勢がパターンを抜けられるか（2D: レーザーの面は体の奥行き全部を通るので、断面への投影で決まる）
// 戻り値: 最も近い隙間（m、負なら当たる）とその部位
const L4 = new Float64Array(4)
export function clearance2D(caps, spec, mirror, zAt = 0) {
  lineAt(spec, zAt, mirror, L4)
  let best = 1e9, part = null
  for (let i = 0; i < NC; i++) {
    const k = i * 6
    const d = segSeg(caps[k], caps[k + 1], 0, caps[k + 3], caps[k + 4], 0, L4[0], L4[1], 0, L4[2], L4[3], 0) - COLLIDERS[i].r - LASER_R
    if (d < best) { best = d; part = COLLIDERS[i].part }
  }
  return { gap: best, part }
}
// あと何 cm 動けば避けられたか: 当たったカプセルが線の片側へ抜けるまでの量（線の法線方向の重なり）
export function needToClear(caps, i, L) {
  const k = i * 6, r = COLLIDERS[i].r + LASER_R
  const dx = L[2] - L[0], dy = L[3] - L[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len
  const sa = (caps[k] - L[0]) * nx + (caps[k + 1] - L[1]) * ny, sb = (caps[k + 3] - L[0]) * nx + (caps[k + 4] - L[1]) * ny
  const lo = Math.min(sa, sb) - r, hi = Math.max(sa, sb) + r
  if (lo > 0 || hi < 0) return 0
  return Math.min(hi, -lo)
}
