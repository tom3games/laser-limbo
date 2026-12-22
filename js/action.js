// 通常モード。画面・音・実時間に依存しない。予告、入力、接触も同じ60 Hzの時計。
import { MOVES, movingPose, poseBuffer, STRIDE, RECOVER } from './moves.js?v=2'
import { ZS, lineAt, COLLIDERS, LASER_R, NEAR, segSeg, lastST, hitInfo } from './laser-core.js?v=5'

const H = (y) => ({ k: 'h', y }),
  V = (x) => ({ k: 'v', x }),
  D = (y, deg, x = 0) => ({ k: 'd', x, y, deg })
const FORM = 11
const reach = 1.6
const between = new Float64Array(COLLIDERS.length * 6)

// 1コマ内でも体と線を同時に進める。両端の奥行きで候補を絞ってから1cm刻みで掃引。
// 同時に当たる線が複数なら最初の接触を返す。
function sweep(prev, next, beams, z0, z1, margin = 0) {
  if (z1 > reach || z0 < -reach) return null
  const n = Math.ceil((z0 - z1) / 0.01)
  for (let i = 0; i < COLLIDERS.length; i++) {
    const k = i * 6,
      r = COLLIDERS[i].r + LASER_R,
      pad = r + Math.max(margin, NEAR)
    if (
      Math.min(prev[k + 2], prev[k + 5], next[k + 2], next[k + 5]) - pad > z0 ||
      Math.max(prev[k + 2], prev[k + 5], next[k + 2], next[k + 5]) + pad < z1
    )
      continue
    for (let a = 1; a <= n; a++) {
      const f = a / n,
        z = z0 + (z1 - z0) * f
      for (let j = k; j < k + 6; j++) between[j] = prev[j] + (next[j] - prev[j]) * f
      const c = between
      if (z < Math.min(c[k + 2], c[k + 5]) - pad || z > Math.max(c[k + 2], c[k + 5]) + pad) continue
      for (const beam of beams) {
        const l = beam.line
        const d = segSeg(c[k], c[k + 1], c[k + 2], c[k + 3], c[k + 4], c[k + 5], l[0], l[1], z, l[2], l[3], z) - r
        if (d < margin) {
          if (margin) return true
          const t = lastST()[1]
          if (!beam.contact || beam.contact.f > f) beam.contact = { f, i, pt: [l[0] + (l[2] - l[0]) * t, l[1] + (l[3] - l[1]) * t, z] }
          break
        }
        if (d < beam.minGap) beam.minGap = d
      }
    }
  }
  let hit = null
  for (const b of beams) if (b.contact && (!hit || b.contact.f < hit.f)) hit = b.contact
  return hit
}
function beamsFor(specs) {
  return specs.map((spec) => ({
    spec,
    line: lineAt(spec, 0, false, new Float64Array(4)),
    z: ZS,
    u: 0,
    phase: 'warn',
    minGap: Infinity,
  }))
}
function at(track, t) {
  return track[Math.max(0, Math.min(track.length - 1, t))]
}
export function clears(track, specs, flight, lead, margin = 0.001) {
  const speed = ZS / flight,
    span = Math.ceil(reach / speed),
    beams = beamsFor(specs)
  for (let t = -span; t < span; t++) {
    if (sweep(at(track, lead + t).caps, at(track, lead + t + 1).caps, beams, -t * speed, -(t + 1) * speed, margin)) return false
  }
  return true
}

// 縦線は画面上の空きの側を残す。高い線には下を、低い線には上を、
// 狭い縦枠の中は手足を抱え込んで抜ける。初級は別解も多い。
function candidates(id, level, n) {
  const easy = level < 3
  const sets = []
  for (const k of [-1, 0, 1]) {
    const h = k * 0.035
    const tight = level === 6
    if (id === 'left' || id === 'right') {
      const s = id === 'left' ? 1 : -1
      sets.push([easy ? V(-s * (0.12 + h)) : D(1, s * (78 + 3 * k), -0.04 * s), V(-s * (0.49 + h)), H(0.11), H((tight ? .386 : .31) + h * .28)])
    } else if (id === 'limbo') {
      sets.push([H((easy ? 1.54 : level === 3 ? 1.46 : 1.36) + h), D(0.1, 49 + 2 * k, 0.53), D(1.57 + h, -23 + 2 * k), H((tight ? 1.045 : 1.16) + h * .3)])
    } else if (id === 'slide') {
      sets.push([H((easy ? 1.45 : 0.74) + h), easy ? D(1.55, -18 + 2 * k) : H(1.28 + h), D(1.62, 29 + 3 * k), H((tight ? .408 : .5) + h * .18)])
    } else if (id === 'split') {
      sets.push([H((easy ? 0.39 : 0.36) + h), easy ? D(0.18 + k * 0.009, 4) : H((level >= 4 ? 1.1 : 0.91) + h), D(0.63 + h, -12), H((tight ? 1.265 : 1.2) + h * .45)])
    } else if (id === 'flip') {
      sets.push([H(0.46 + h), V(0.73 + h), V(-0.78 + h), H((tight ? 1.25 : 1.1) + h)])
    }
  }
  return sets.map((set) => set.slice(0, n))
}
// 予告、発射から到達、緑の片幅、通過後の最短間隔はすべて60Hzのコマ数。
const opening = ['limbo', 'split', 'slide', 'left', 'right', 'limbo']
const pairs = ['slide', 'right', 'limbo', 'split', 'left', 'slide', 'left', 'right']
export const STAGES = [
  { ids: opening, n: 1, warning: 48, flight: 100, half: 19, gap: 49 },
  { ids: pairs, n: 2, warning: 37, flight: 85, half: 19, gap: 44 },
  { ids: ['limbo', 'slide', 'flip', 'split'], n: 2, warning: 32, flight: 68, half: 16, gap: 39 },
  { ids: MOVES, n: 3, warning: 24, flight: 57, half: 10, gap: 34 },
  { ids: MOVES, n: 4, warning: 21, flight: 49, half: 8, gap: 29 },
  { ids: MOVES, n: 4, warning: 18, flight: 44, half: 6, gap: 24 },
]
const tightCenter = { left: 30, right: 30, flip: 43, limbo: 35, split: 35, slide: 40 }
function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
// 導入後は6技ずつ補充。袋の境目でも同じ技を連続させない。
function refill(level, previous, rand) {
  const remaining = STAGES[level - 1].ids.slice(), bag = []
  while (remaining.length) {
    const must = remaining.find(id => remaining.filter(m => m === id).length > remaining.length / 2)
    const choices = remaining.filter(id => id !== previous)
    const id = !previous ? 'limbo' : must || choices[Math.floor(rand() * choices.length)]
    remaining.splice(remaining.indexOf(id), 1)
    bag.push({ id, level })
    previous = id
  }
  return bag
}

// 一つの技で通る「連続した押しどき」を実際に動かして調べる。lead は到達の何コマ前に押すか。
// 時間切れや無敵フラグは無い。範囲外も当たり方は体だけで決まる。
const windows = new WeakMap()
export function planMove(tracks, { id, level }, rand = Math.random) {
  const { n, flight, warning, half, gap } = STAGES[level - 1]
  const arrival = flight + FORM + warning
  if (!windows.has(tracks)) windows.set(tracks, new Map())
  const cache = windows.get(tracks)
  for (const specs of shuffle(candidates(id, level, n), rand)) {
    const key = JSON.stringify([id, level, specs])
    if (cache.has(key)) return cache.get(key)
    if (!hitInfo(tracks[id][0].caps, specs).core) continue
    const safe = (t) => clears(tracks[id], specs, flight, t, 0.016)
    const center = level >= 5
      ? tightCenter[id]
      : id === 'slide' ? 37 : id === 'flip' ? 33 : 35
    if (!safe(center)) continue
    let early = center,
      late = center
    while (early < center + half && safe(early + 1)) early++
    while (late > center - half && safe(late - 1)) late--
    if (early - late < (level >= 5 ? 5 : 9)) continue
    const wave = {
      id,
      level,
      specs,
      arrival,
      gap,
      flight,
      open: arrival - early,
      close: arrival - late,
      aim: arrival - Math.round((early + late) / 2),
    }
    cache.set(key, wave)
    return wave
  }
  throw Error('No safe passage for ' + id + ' / ' + level)
}

// 走者を原点にした座標系。発射前の門は床と同速、発射後の光は相対速度で迫る。
const speedAt = distance => 5.2 + 3.4 * (1 - Math.exp(-distance / 380))
export class ActionRun {
  constructor(tracks, rand = Math.random) {
    this.tracks = tracks
    this.rand = rand
    this.bag = []
    this.level = 0
    this.distance = 0
    this.speed = speedAt(0)
    this.buffers = [poseBuffer(), poseBuffer()]
    this.dodged = this.near = this.index = this.clock = 0
    this.pose = tracks.run[0]
    this.age = this.pressed = this.pressedC = 0
    this.from = poseBuffer()
    this.blendFrom = this.late = false
    this.move = this.wave = null
    this.beams = []
    this.hit = null
  }
  get meters() {
    return Math.floor(this.distance)
  }
  tap(id) {
    // 2026-12-22 本人「何回でも回避のボタン押せるように」: 技の途中でも、レーザーが通った後でも押せる。途中で押したら今の姿勢から次の技へつなぐ
    if (!MOVES.includes(id) || !this.wave || this.hit) return false
    this.blendFrom = !!this.move && this.clock - this.pressedC < RECOVER
    if (this.blendFrom) { this.from.T.copy(this.pose.T); this.from.q.forEach((q, i) => q.copy(this.pose.q[i])) }
    this.move = id
    this.pressed = this.age
    this.pressedC = this.clock
    this.late = this.age >= this.wave.arrival
    return true
  }
  step() {
    if (this.hit) return
    this.clock++
    const prev = this.pose
    this.speed = speedAt(this.distance)
    this.distance += this.speed / 60
    const gait = this.tracks.run[Math.floor((this.distance % STRIDE) / STRIDE * this.tracks.run.length)]
    const frame = this.clock - this.pressedC
    if (this.move && frame >= RECOVER) this.move = null
    this.pose = movingPose(this.buffers[this.clock % 2], this.blendFrom && frame < 8 ? this.from : gait, this.tracks[this.move], frame)
    if (!this.wave) {
      if (!this.bag.length) {
        this.level = Math.min(STAGES.length, this.level + 1)
        this.bag = refill(this.level, this.previous, this.rand)
      }
      this.wave = planMove(this.tracks, this.bag.shift(), this.rand)
      this.previous = this.wave.id
      this.late = false
      this.index++
      this.beams = beamsFor(this.wave.specs)
      this.age = 0
      this.launchDistance = this.distance
      for (let i = 0; i < this.wave.arrival - this.wave.flight; i++)
        this.launchDistance += speedAt(this.launchDistance) / 60
      this.gateZ = ZS + this.launchDistance - this.distance
      for (const b of this.beams) b.z = this.gateZ
      return 'warn'
    }
    const w = this.wave
    this.age++
    const relative = this.age - w.arrival,
      speed = ZS / w.flight
    this.gateZ = ZS + this.launchDistance - this.distance
    const z = -relative * speed
    if (relative <= -w.flight - FORM) {
      for (const b of this.beams) b.z = this.gateZ
      return
    }
    for (const b of this.beams) {
      b.phase = relative < -w.flight ? 'form' : 'move'
      b.u = Math.min(1, (relative + w.flight + FORM) / FORM)
      b.z = relative < -w.flight ? this.gateZ : z
    }
    if (relative === -w.flight - FORM + 1) return 'form'
    if (relative === -w.flight) return 'move'
    const rush = relative === -Math.ceil(1.2 / speed)
    if (!this.passed) {
      const hit = sweep(prev.caps, this.pose.caps, this.beams, z + speed, z)
      if (hit) {
        this.distance -= (1 - hit.f) * this.speed / 60
        this.hit = { ...hit, previous: prev, part: COLLIDERS[hit.i].part }
        for (const b of this.beams) {
          b.z = hit.pt[2]
          b.phase = 'stop'
        }
        return 'hit'
      }
      if (z < -reach) {
        this.passed = true
        this.dodged += this.beams.length
        this.near += this.beams.filter((b) => b.minGap < NEAR).length
        return 'pass'
      }
    }
    if (rush) return 'rush'
    if (z < -4) this.beams.length = 0
    // 技の途中でも、レーザーが通った後に押した技なら次の組を待たせない（押し続けて次の組を止められないように）。技はそのまま続く
    if (relative >= w.gap && (!this.move || this.late)) {
      this.wave = null
      this.passed = false
    }
  }
}
