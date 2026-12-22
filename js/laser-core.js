// レーザーの定義・パターン・人体との当たり判定（描画なし。node でもブラウザでも同じ物を使う）
// 座標は body.js と同じ: X=左右（キャラの右が +X）, Y=上, Z=通路の奥行き（+Z が奥。レーザーは奥から -Z へ進む）
import { N } from './body.js?v=7'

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

// ================================================================ 姿勢で決めるレーザー（2026-12-21 本人「あらかじめ決まったレーザーが流れるというより、ユーザーの姿勢とかで決めて欲しい。動かないと避けれないってのを連続させたい」）
// 予告を出す瞬間の体（カプセル）を読み、①今の姿勢のままだと必ず当たる（胴・頭・腰・肩・脚のどれかを線が通る）
// ②代表姿勢（js/ref-poses.js・本物の Body で作った物を今の足の位置へ平行移動）のうち、間に合う物が minEsc 個以上抜けられる、の2つを満たす線を選ぶ。
// ②を満たす線が無ければ出さない（条件をゆるめて選び直す）。逃げ道の無い配置は作らない（指示書23-5・25・26章）
import { REF_POSES } from './ref-poses.js?v=2'
const unpack = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return Float64Array.from(new Int16Array(u.buffer), v => v / 1000) }
// caps: 同じ姿勢の道すじ違いの形（1つ目が立った姿勢から作った物）。逃げ道に数えるのは全部の形が抜けられる時だけ
export const REF = REF_POSES.map(p => ({ ...p, caps: p.caps.map(unpack) }))
for (const p of REF) { let lo = 9, hi = -9; for (const c of p.caps) for (let i = 0; i < 21 * 6; i += 3) { const r = 0.1; lo = Math.min(lo, c[i] - r); hi = Math.max(hi, c[i] + r) } p.lo = lo; p.hi = hi } // 左右の幅（通路に収まるかの判定用。半径は大きめの 0.1）
const CORE = { head: 1, chest: 1, hips: 1, shoulderR: 1, shoulderL: 1, legR: 1, legL: 1 }
export const ESC_X = CW - 0.04 // 平行移動した逃げ道の体が通路の壁を越えたら使わない

// 姿勢 caps が線の組 specs を抜けられる隙間（m・負なら当たる）
export function groupGap(caps, specs, dx = 0) {
  let best = 1e9
  for (const s of specs) {
    lineAt(s, 0, false, L4)
    for (let i = 0; i < NC; i++) {
      const k = i * 6
      const d = segSeg(caps[k] + dx, caps[k + 1], 0, caps[k + 3] + dx, caps[k + 4], 0, L4[0], L4[1], 0, L4[2], L4[3], 0) - COLLIDERS[i].r - LASER_R
      if (d < best) best = d
    }
  }
  return best
}
// 今の姿勢に線がどう当たるか: 当たる部位・胴などに当たるか・よけるのに要る最小の動き（当たったカプセルが線の外へ抜ける量の最大）
export function hitInfo(caps, specs) {
  let core = false, need = 0, parts = new Set()
  for (const s of specs) {
    lineAt(s, 0, false, L4)
    for (let i = 0; i < NC; i++) {
      const k = i * 6
      const d = segSeg(caps[k], caps[k + 1], 0, caps[k + 3], caps[k + 4], 0, L4[0], L4[1], 0, L4[2], L4[3], 0) - COLLIDERS[i].r - LASER_R
      if (d >= 0) continue
      parts.add(COLLIDERS[i].part); if (CORE[COLLIDERS[i].part]) core = true
      need = Math.max(need, needToClear(caps, i, L4))
    }
  }
  return { hit: parts.size > 0, core, need, parts: [...parts] }
}
// 逃げ道: 今の足の位置（anchorX）へ平行移動した代表姿勢のうち、budget 秒で作れて margin 以上あけて抜けられる物
// anchorX は数でも配列でもよい（姿勢リセットを挟む時は、足が今の位置から真ん中の間のどこに戻るか決まらないので、その全部で抜けられる物だけ）
export function escapesOf(specs, anchorX, budget, margin, feet = false) {
  const out = [], axs = Array.isArray(anchorX) ? anchorX : [anchorX]
  for (const p of REF) {
    if (p.move > budget || (p.feet && !feet)) continue
    let g = 1e9
    if (axs.some(ax => p.lo + ax < -ESC_X || p.hi + ax > ESC_X)) continue
    for (const ax of axs) { for (const c of p.caps) { g = Math.min(g, groupGap(c, specs, ax)); if (g < margin) break } if (g < margin) break }
    if (g >= margin) out.push({ id: p.id, gap: g, move: p.move, simple: p.simple })
  }
  return out
}

// 今の体が立った姿勢からどれだけ外れているか（m）。外れていれば、逃げ道を作る前に姿勢リセット（約1秒）が要るとみなす
const STAND = REF.find(p => p.id === 'stand').caps[0]
export function standDev(caps, anchorX = 0) {
  let m = 0
  for (let i = 0; i < NC * 6; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(caps[i] - STAND[i] - (j === 0 || j === 3 ? anchorX : 0))) }
  return m
}
export const RESET_COST = 1.6, STAND_TOL = 0.08 // 姿勢リセットは足がずれていても 1.22 秒で戻る（tools/dbg-reset3.mjs）。1.35 に縮めると指1本の bot が 132→112 秒・転倒 3 で悪化したので、反応の余裕を残して 1.6 のまま（2026-12-21）

// 難しさ k（0〜1）からの数字。予告・接近の秒は指示書24章（予告 0.8〜1.5・到達 初期3〜5 / 上級1.5〜3）の中
export function diffAt(k) {
  return {
    warn: 1.35 - 0.5 * k,          // 予告 1.35 → 0.85 秒
    app: 3.8 - 2.0 * k,            // 門から体まで 3.8 → 1.8 秒
    lead: -0.7 + 1.3 * k,          // 前の組が体に届く何秒前に次の組を決めるか（負 = 通り過ぎてから）。-0.7 → +0.6
    minEsc: k < 0.34 ? 4 : k < 0.67 ? 3 : 2, // 抜けられる代表姿勢の数（左右は別に数える）
    margin: 0.07 - 0.02 * k,       // 逃げ道の姿勢とレーザーの隙間 7 → 5cm（同じ指の動きでも体が前の動きを引きずって 6cm ほど変わる分: tools/dbg-repro.mjs）
    needMin: 0.07,                 // 今の姿勢から最低これだけ動かないと抜けられない（7cm）
  }
}
// 通常モードの1回の枠: 本数と難しさだけ先に決める（位置は予告の瞬間の姿勢で決める）。本数は 1 → 2 → 3 と増える
export const RUN_N = 30
export function makeAutoRun(rand = Math.random) {
  const out = []
  for (let i = 0; i < RUN_N; i++) {
    const k = i / (RUN_N - 1)
    const n = k < 0.24 ? 1 : k < 0.55 ? (rand() < 0.45 ? 2 : 1) : k < 0.8 ? (rand() < 0.75 ? 2 : 1) : (rand() < 0.4 ? 3 : 2)
    out.push({ auto: true, k, n, lv: 1 + Math.min(3, Math.floor(k * 4)) })
  }
  return out
}

// 体の上の点を1つ選ぶ（胴・頭・腰・脚を重く）
const PICK_W = { head: 3, chest: 4, hips: 3, shoulderR: 1, shoulderL: 1, legR: 1.5, legL: 1.5 }
function pointOn(caps, rand, onlyPart) {
  let tot = 0; const w = []
  for (let i = 0; i < NC; i++) { const p = COLLIDERS[i].part; const v = onlyPart === '*' ? 1 : onlyPart ? (p === onlyPart ? 1 : 0) : (PICK_W[p] || 0); w.push(v); tot += v } // '*' = 腕・手も同じ重さで
  let r = rand() * tot, i = 0; for (; i < NC - 1; i++) { r -= w[i]; if (r <= 0) break }
  const k = i * 6, u = 0.15 + 0.7 * rand()
  return [caps[k] + (caps[k + 3] - caps[k]) * u, caps[k + 1] + (caps[k + 4] - caps[k + 1]) * u]
}
const clampY = y => Math.min(CH - 0.15, Math.max(0.08, y)), clampX = x => Math.min(CW - 0.08, Math.max(-CW + 0.08, x))
// 線を1本: 今の体の点を通る（種類と角度は難しさで広がる）
function aimLine(caps, k, rand, kind, onlyPart) {
  const [px, py] = pointOn(caps, rand, onlyPart)
  const kd = kind || (() => { const r = rand(); return r < 0.4 ? 'h' : r < 0.7 ? 'v' : 'd' })()
  if (kd === 'h') return { k: 'h', y: +clampY(py).toFixed(3) }
  if (kd === 'v') return { k: 'v', x: +clampX(px).toFixed(3) }
  const maxDeg = 18 + 50 * k, deg = (8 + rand() * (maxDeg - 8)) * (rand() < 0.5 ? -1 : 1)
  return { k: 'd', x: +px.toFixed(3), y: +py.toFixed(3), deg: +deg.toFixed(1) }
}
// 足元を通る線は出さない（跳べないので、片足を上げて踏ん張るしか無くなる: 2026-12-20「低い水平レーザーは無し」と同じ考え）。
// 足の立っている幅（足の真ん中 ±0.45m）の中で、床から 0.2m より下を寝た角度（45度未満）で通る線。縦・急な斜めは脚ごと横へよければよいので出してよい
const FOOT_Y = 0.2, FOOT_HALF = 0.45
function lowInStance(spec, ax) {
  lineAt(spec, 0, false, L4)
  const [x1, y1, x2, y2] = L4
  if (Math.abs(y2 - y1) > Math.abs(x2 - x1)) return false
  for (let u = 0; u <= 1.0001; u += 0.05) { const x = x1 + (x2 - x1) * u, y = y1 + (y2 - y1) * u; if (y < FOOT_Y && Math.abs(x - ax) < FOOT_HALF) return true }
  return false
}
const sameLine = (a, b) => a.k === b.k && (a.k === 'h' ? Math.abs(a.y - b.y) < 0.2 : a.k === 'v' ? Math.abs(a.x - b.x) < 0.2 : Math.abs(a.deg - b.deg) < 12 && Math.hypot(a.x - b.x, a.y - b.y) < 0.2)

// 次の組を決める。o: { caps 今の体, anchorX 逃げ道を置く足の位置（配列なら全部で）, footX 今の足, n 本数, k 難しさ, budget 逃げ道を作れる秒,
//   slows 遅くしてよい秒の候補（[0, 0.8, …]。足りない時だけ遅く来るレーザーにして時間を足す）, rand, last 前の組の線, first 最初の1本（頭の高さの水平） }
// 選び方: 遅くしないで済む物 → 条件をゆるめない物（本数・逃げ道の数） の順。足を踏み出す逃げ道は、ほかで何も作れない時だけ
// 戻り値: { lasers, escapes, need, parts, relaxed（ゆるめた段）, slow, tries } / 見つからなければ null（呼ぶ側は出さずに少し待つ）
export function planGroup(o) {
  const rand = o.rand || Math.random, D = diffAt(o.k), slows = o.slows || [0], maxSlow = slows[slows.length - 1]
  const lastKinds = new Set((o.last || []).map(s => s.k)), footX = o.footX ?? (Array.isArray(o.anchorX) ? o.anchorX[0] : o.anchorX || 0)
  const tiers = [
    { n: o.n, minEsc: D.minEsc, margin: D.margin, need: D.needMin, core: true },
    { n: Math.max(1, o.n - 1), minEsc: D.minEsc, margin: D.margin, need: D.needMin, core: true },
    { n: 1, minEsc: 1, margin: 0.045, need: 0.04, core: false },
    { n: 1, minEsc: 1, margin: 0.045, need: 0.04, core: false, feet: true }, // 最後の手段: 横へ踏み出してよける（低くかがんだまま止まっている時など）
  ]
  let tries = 0, best = null
  const better = (a, b) => !b || a.slow < b.slow || (a.slow === b.slow && (a.ti < b.ti || (a.ti === b.ti && a.score > b.score)))
  for (let ti = 0; ti < tiers.length; ti++) {
    const T = tiers[ti]
    if (T.feet && best) break
    let zero = 0
    for (let a = 0; a < 160 && zero < 4; a++) {
      tries++
      const specs = []
      if (o.first && a < 80) specs.push(aimLine(o.caps, 0, rand, 'h', 'head'))
      else specs.push(aimLine(o.caps, o.k, rand, null, T.core ? null : '*')) // ゆるめた段は腕・手も狙う（かがんだ体の外側の腕を通り、腕を寄せれば抜けられる線）
      for (let j = 1; j < T.n; j++) {
        // 2本目以降: 半分は体のほかの所を狙い、半分は逃げ道をせばめる柵（体から離れた線）
        let s = rand() < 0.5 ? aimLine(o.caps, o.k, rand) : (() => { const r = rand(); return r < 0.5 ? { k: 'h', y: +(0.9 + rand() * 1.0).toFixed(3) } : { k: 'v', x: +((rand() * 2 - 1) * 0.75).toFixed(3) } })()
        if (specs.some(q => sameLine(q, s))) { s = null }
        if (s) specs.push(s)
      }
      if (specs.length < T.n) continue
      if (specs.some(q => lowInStance(q, footX))) continue
      const h = hitInfo(o.caps, specs)
      if (!h.hit || h.need < T.need || (T.core && !h.core)) continue
      const esc = escapesOf(specs, o.anchorX || 0, o.budget + maxSlow, T.margin, T.feet)
      if (esc.length < T.minEsc) continue
      const moves = esc.map(e => e.move).sort((x, y) => x - y), slow = slows.find(sl => moves[T.minEsc - 1] <= o.budget + sl)
      if (slow == null) continue
      let score = rand()
      for (const s of specs) if (!lastKinds.has(s.k)) score += 0.5 / specs.length
      const c = { lasers: specs, escapes: esc.filter(e => e.move <= o.budget + slow), need: h.need, parts: h.parts, score, slow, ti }
      if (slow === 0) zero++
      if (better(c, best)) best = c
    }
    if (best && best.slow === 0) break // 遅くしないで済む物があれば、ゆるめた段は見ない
  }
  return best ? { ...best, relaxed: best.ti, tries } : null
}
