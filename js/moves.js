// 60 Hz. 各キーは骨盤の位置と回転、背骨、両脚、両腕の目標（m・度）。
// X はカメラから見て左。長い回転は角度を連続に保って補間する。
import { Euler, Quaternion, Vector3 } from 'three'
import { N, NODES, project, forwardKinematics } from './body.js?v=7'
import { capsulesOf, COLLIDERS, CW, CH } from './laser-core.js?v=5'

const rad = Math.PI / 180
const rest = [0, 0, 0, 0, 0, 0, 0, 0, 4, 8, 2, 3, 7, 14]
const load = [10, 0, 0.78, 0.08, -15, 0, 0, -14, 57, 80, 6, -34, 22, 22]
const land = [58, 0, 0.73, 0.1, -19, 0, 0, -20, 68, 93, 7, 65, 31, 24]
const end = [78, ...rest.slice(1)]
// t, x, 空中での腰の高さ（0 は接地）, z, 前後, 方位, 横, 背骨の反り,
// 股屈曲, 膝, 脚を開く角, 肩屈曲, 腕を開く角, 肘。左右別の値は [右, 左]。
const wall = [
  rest,
  [9, -0.09, 0.81, 0.06, -14, 0, -9, -12, 51, 74, 6, [70, -30], 17, 48],
  [19, 0.52, 1.11, 0.03, -6, -22, 15, -4, [56, 30], [95, 52], [26, 8], [55, 116], [10, 24], 32],
  [29, 0.66, 1.25, 0, 3, -53, 15, 6, [48, 35], [63, 114], [12, 8], [-28, 48], [11, 24], [32, 96]],
  [42, 0.63, 1.04, -0.06, 8, -59, 12, 8, [46, 40], [68, 100], [14, 12], [-24, 65], [12, 20], [36, 72]],
  [55, 0.52, 0.94, -0.09, -8, -35, 18, -10, [57, 48], [78, 90], [27, 5], 38, [12, 50], 43],
  [65, 0.12, 0.73, 0.08, -18, 8, 10, -17, 62, 84, 6, [5, 70], 30, 20],
  [83, ...rest.slice(1)],
]
const keys = {
  left: wall,
  limbo: [
    rest,
    [8, 0, 0, 0.05, -8, 10, 0, -9, 40, 62, 4, 16, 33, 42],
    [22, 0, 0, -0.13, 38, 33, 0, 44, 13, 89, 8, 5, 65, 18],
    [32, 0, 0, -0.2, 51, 45, 0, 49, 8, 104, 10, [18, -4], [78, 54], 15],
    [48, 0, 0, -0.17, 46, 39, 0, 48, 11, 100, 9, [23, 5], [65, 81], 20],
    [64, 0, 0, 0.06, 0, 12, 0, 3, 33, 63, 5, 48, 35, 35],
    [88, ...rest.slice(1)],
  ],
  right: wall,
  flip: [
    rest,
    [8, ...load.slice(1, 11), -20, 22, 22],
    [17, 0, 1.08, 0.04, -23, -21, 0, -12, 25, 17, 4, 145, 16, 17],
    [24, 0, 1.51, 0, -78, -39, 0, -38, 87, 100, 12, 78, 17, 60],
    [34, 0, 1.72, -0.06, -161, -48, 0, -48, 113, 132, 10, 47, 15, 68],
    [43, 0, 1.52, -0.15, -252, -40, 0, -40, 98, 112, 12, 62, 19, 50],
    [52, 0, 1.01, -0.19, -349, -15, 0, -9, 22, 36, 7, 35, 60, 12],
    [59, ...land.slice(1, 4), -379, ...land.slice(5)],
    [78, 0, 0, 0, -360, ...rest.slice(5)],
  ],
  slide: [
    rest,
    [9, 0, 0, 0.17, -14, -18, 0, -12, 68, 103, 8, -28, 24, 20],
    [21, 0, 0, 0.25, 54, -42, 0, 15, [30, 34], [27, 43], 7, [-24, 13], [23, 27], 10],
    [29, 0, 0, 0.06, 77, -46, 0, -3, 14, [5, 12], 4, [-10, 3], 24, 8],
    [44, 0, 0, -0.25, 81, -38, 0, 1, 10, [4, 10], 4, [-8, 8], 22, 9],
    [55, 0, 0, -0.29, 33, -24, 0, -25, 59, 59, 5, [-18, 59], 26, 32],
    [66, 0, 0, ...land.slice(3)],
    [85, ...rest.slice(1)],
  ],
  split: [
    rest,
    load,
    [15, 0, 1.1, 0, 6, 0, 0, 3, 9, 15, 21, 35, 126, 10],
    [26, 0, 1.46, 0, 1, 0, 0, -8, 27, 9, 69, 11, 103, 8],
    [35, 0, 1.56, 0, 0, 0, 0, -17, 36, 4, 87, 18, 75, 7],
    [43, 0, 1.45, 0, -3, 0, 0, -11, 34, 6, 74, 5, 98, 9],
    [59, 0, 1.01, 0, -8, 0, 0, 0, 16, 16, 19, -10, 62, 12],
    [65, ...land.slice(1)],
    end,
  ],
}
export const MOVES = Object.keys(keys)
const euler = new Euler()
function rotate(q, x, y = 0, z = 0) {
  q.setFromEuler(euler.set(x * rad, y * rad, z * rad, 'YXZ'))
}
function sample(track, frame, j, side = 0) {
  const i = track.findIndex((k) => k[0] >= frame)
  const at = (k) => {
    const v = track[Math.max(0, Math.min(k, track.length - 1))][j]
    return Array.isArray(v) ? v[side] : v
  }
  if (i <= 0) return at(i)
  const t = (frame - track[i - 1][0]) / (track[i][0] - track[i - 1][0])
  const a = at(i - 1),
    b = at(i)
  // 単調区間だけ速度をつなぐ。膝の折り返しと着地で行き過ぎない。
  const slope = (x, y) => (x * y > 0 ? (2 * x * y) / (x + y) : 0)
  return a + (b - a) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * slope(a - at(i - 2), b - a) - t * slope(b - a, at(i + 1) - b))
}

function pose(body, id, frame) {
  const mirror = id === 'left' ? -1 : 1,
    track = keys[id]
  const v = (j) => sample(track, frame, j)
  const q = body.q,
    height = v(2),
    pitch = v(4),
    arch = v(7)
  body.T.set(mirror * v(1), height, v(3))
  rotate(q[0], pitch, mirror * v(5), mirror * v(6))
  for (const j of [N.spineL, N.spineM, N.spineU, N.chest]) rotate(q[j], arch * (j === N.chest ? 0.16 : 0.28))
  rotate(q[N.neck], -arch * 0.45)
  for (const f of body.feet) {
    const s = f.side,
      k = s > 0 ? 'R' : 'L',
      a = (j) => sample(track, frame, j, s === mirror ? 0 : 1)
    // 開脚ジャンプだけ外転を体操の開脚域まで使う。膝と肘は同じ一軸。
    rotate(q[f.hip], a(8), 0, s * a(10))
    if (id !== 'split') project(NODES[f.hip], q[f.hip])
    rotate(q[f.knee], -a(9))
    const flat = Math.min(30, Math.max(-40, a(9) - a(8) - ((pitch + 540) % 360) + 180))
    const air = Math.max(0, Math.min(1, (height - 0.86) / 0.32))
    rotate(q[f.ankle], flat * (1 - air) + (id === 'split' ? 9 : -17) * air, 0, -s * Math.min(15, a(10)))
    rotate(q[N['sh' + k]], a(11), 0, s * a(12))
    rotate(q[N['elbow' + k]], a(13))
  }
  body.fk()
  if (id === 'limbo') {
    // 反りの軸は両足。腰の軌道を足の中点に合わせ、踏ん張る幅を脚のIKで保つ。
    const [r, l] = body.feet.map((f) => body.wp[f.ankle])
    const z = -(r.z + l.z) * 0.5
    body.T.z += z
    body.T.x -= (r.x + l.x) * 0.5
    body.fk()
    for (const f of body.feet) {
      const ankle = body.wp[f.ankle].clone()
      const wide = 0.122 + (0.052 * arch) / 49
      ankle.x = wide * f.side
      ankle.z = ((-0.085 * arch) / 49) * f.side
      body.leg2(f, ankle)
    }
  }
  // 振り切った手足も含め、接地する高さと壁の位置を骨格から逆算。
  const caps = capsulesOf(body.wp, body.wq)
  let bottom = 9,
    top = -9,
    left = -9,
    right = 9
  COLLIDERS.forEach(({ r }, i) => {
    for (const k of [6 * i, 6 * i + 3]) {
      bottom = Math.min(bottom, caps[k + 1] - r)
      top = Math.max(top, caps[k + 1] + r)
      left = Math.max(left, caps[k] + r)
      right = Math.min(right, caps[k] - r)
    }
  })
  const wallKick = track === wall ? Math.max(0, Math.min(1, (frame - 21) / 8, (50 - frame) / 8)) : 0
  body.T.x += Math.max(-CW - right, Math.min(wallKick * (mirror > 0 ? CW - left : -CW - right), CW - left))
  body.T.y += Math.max(-bottom, Math.min(0, CH - top))
  body.fk()
}

// ラボの体は -Z 向き。技を作ってから世界の +Z に向け、左右と奥行きも一緒に回す。
const forward = new Quaternion().setFromEuler(new Euler(0, Math.PI, 0))
function capture(body) {
  body.T.applyQuaternion(forward)
  body.q[0].premultiply(forward)
  body.fk()
  return { T: body.T.clone(), q: body.q.map(q => q.clone()), caps: capsulesOf(body.wp, body.wq) }
}

// 1周期は左右2歩。接地中の足は床と同速で後ろへ送り、蹴り上げて膝を前に運ぶ。
// 位相、足首の前後と高さ、足の傾き。逆脚は半周期ずらす。
export const STRIDE = 3.6
const strideKeys = [
  [0, -.22, .081, 0], [2, -.02, .081, 0], [4, .18, .081, 0],
  [6, .38, .146, -30], [9, .57, .38, -63], [13, .48, .66, -86],
  [18, .18, .56, -69], [23, -.24, .42, -36], [27, -.49, .32, -8],
  [31, -.54, .19, 6], [34, -.41, .12, 3], [36, -.22, .081, 0],
]
function stride(body, t) {
  const a = t * Math.PI / 18, twist = Math.cos(a + .65)
  const q = body.q
  body.T.set(.026 * Math.cos(a - .3), .951 - .041 * Math.cos(2 * a - .7), 0)
  rotate(q[0], -6, 7 * twist, -3 * Math.cos(a))
  for (const j of [N.spineL, N.spineM, N.spineU, N.chest]) rotate(q[j], -2, -4 * twist, .8 * Math.cos(a))
  rotate(q[N.neck], 11, 8 * twist)
  for (const f of body.feet) {
    const s = f.side, k = s > 0 ? 'R' : 'L'
    rotate(q[f.hip], 0)
    rotate(q[N['sh' + k]], -5 - 40 * twist * s, -9 * s, 11 * s)
    rotate(q[N['elbow' + k]], 84 - 12 * twist * s)
  }
  body.fk()
  for (const f of body.feet) {
    const v = j => sample(strideKeys, (t + (f.side < 0 ? 18 : 0)) % 36, j)
    body.leg2(f, new Vector3(.093 * f.side, v(2), v(1)))
    rotate(q[f.ankle], v(3))
    q[f.ankle].premultiply(body.wq[f.knee].clone().invert())
    project(NODES[f.ankle], q[f.ankle])
  }
  body.fk()
}

export function bakeMoves(body) {
  const tracks = {}
  for (const id of MOVES) {
    const track = (tracks[id] = []), duration = keys[id][keys[id].length - 1][0]
    for (let frame = 0; frame <= duration; frame++) {
      pose(body, id, frame)
      const low = Math.min(...body.feet.flatMap(f => [body.wp[f.toeN].y, body.wp[f.heelN].y]))
      if (low < .01) body.T.y += .01 - low
      track.push(capture(body))
    }
  }
  tracks.run = Array.from({length: 72}, (_, i) => {
    stride(body, i / 2)
    const low = Math.min(...body.feet.map(f => Math.min(body.wp[f.toeN].y, body.wp[f.heelN].y)))
    body.T.y += Math.max(0, .013 - low)
    return capture(body)
  })
  body.reset(true)
  return tracks
}

// 前後2コマを交互に書く。踏切と着地の間も判定に使う骨は表示と同じ。
export function poseBuffer() {
  return { T: new Vector3(), q: NODES.map(() => new Quaternion()), wp: NODES.map(() => new Vector3()),
    wq: NODES.map(() => new Quaternion()), caps: new Float64Array(COLLIDERS.length * 6) }
}
export const RECOVER = 74
export function movingPose(out, gait, track, frame) {
  if (!track || frame >= RECOVER) return gait
  const u = Math.min(1, frame / 8, (RECOVER - frame) / 16)
  const move = track[frame]
  if (u === 1) return move
  const f = u * u * (3 - 2 * u)
  out.T.lerpVectors(gait.T, move.T, f)
  out.q.forEach((q, i) => q.slerpQuaternions(gait.q[i], move.q[i], f))
  forwardKinematics(out)
  capsulesOf(out.wp, out.wq, out.caps)
  let lift = 0
  for (let i = 0; i < COLLIDERS.length; i++)
    lift = Math.max(lift, COLLIDERS[i].r - Math.min(out.caps[i*6+1],out.caps[i*6+4]))
  if (lift > 0) {
    out.T.y += lift
    for (let i = 1; i < out.caps.length; i += 3) out.caps[i] += lift
  }
  return out
}

export function applyPose(body, pose) {
  body.T.copy(pose.T)
  pose.q.forEach((q, i) => body.q[i].copy(q))
  body.fk()
}

// 接触した姿勢から手前へ吹き飛ぶ。着地したら既存の床拘束と転倒後のIKへ。
export function knockback(body) {
  const start = body.T.clone(),
    from = body.q.map((q) => q.clone())
  const target = body.qRest.map((q) => q.clone())
  rotate(target[0], 88, 203, 0)
  const spin = new Quaternion()
  rotate(target[N.shR], 42, 0, 81)
  rotate(target[N.shL], 30, 0, -58)
  rotate(target[N.hipR], 22, 0, 22)
  rotate(target[N.kneeR], -34)
  rotate(target[N.hipL], 10, 0, -17)
  for (const f of body.feet) f.planted = false
  body.state = 'air'
  return (t) => {
    const u = Math.min(1, t / 0.68),
      e = 1 - (1 - u) ** 2
    body.q.forEach((q, i) => q.slerpQuaternions(from[i], target[i], e))
    rotate(spin, 360 * e)
    body.q[0].premultiply(spin)
    body.T.set(start.x * (1 - e), start.y * (1 - u) + 0.12 * u + 3.3 * u * (1 - u), start.z + (-1.08 - start.z) * e)
    body.fk()
    const caps = capsulesOf(body.wp, body.wq)
    let lift = 0,
      shift = 0,
      ceiling = 0
    COLLIDERS.forEach(({ r }, i) => {
      for (const k of [6 * i, 6 * i + 3]) {
        lift = Math.max(lift, r - caps[k + 1])
        ceiling = Math.min(ceiling, CH - r - caps[k + 1])
        if (Math.abs(caps[k]) + r > CW) {
          const dx = Math.sign(caps[k]) * (CW - r) - caps[k]
          if (Math.abs(dx) > Math.abs(shift)) shift = dx
        }
      }
    })
    body.T.x += shift
    body.T.y += lift + ceiling
    body.fk()
    if (u < 1) return false
    body.toDown()
    return true
  }
}
