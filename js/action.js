// 通常モード。画面・音・実時間に依存しない。予告、入力、接触も同じ60 Hzの時計。
import { MOVES } from './moves.js?v=1'
import { ZS, lineAt, COLLIDERS, LASER_R, NEAR, segSeg, lastST, hitInfo } from './laser-core.js?v=4'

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
    if (id === 'left' || id === 'right') {
      const s = id === 'left' ? 1 : -1
      sets.push([easy ? V(-s * (0.12 + h)) : D(1, s * (78 + 3 * k), -0.04 * s), V(-s * (0.49 + h)), H(0.11)])
    } else if (id === 'limbo') {
      sets.push([H((easy ? 1.54 : level === 3 ? 1.46 : 1.36) + h), D(0.1, 49 + 2 * k, 0.53), D(1.57 + h, -23 + 2 * k)])
    } else if (id === 'slide') {
      sets.push([H((easy ? 1.45 : 0.74) + h), easy ? D(1.55, -18 + 2 * k) : H(1.28 + h), D(1.62, 29 + 3 * k)])
    } else if (id === 'split') {
      sets.push([H((easy ? 0.17 : 0.36) + h), easy ? D(0.236 + k * 0.009, 4) : H((level === 4 ? 1.1 : 0.91) + h), D(0.63 + h, -12)])
    } else if (id === 'flip') {
      sets.push([H(0.46 + h), V(0.73 + h), V(-0.78 + h)])
    }
  }
  return sets.map((set) => set.slice(0, n))
}
export const STAGES = [
  ['limbo', 'split', 'slide', 'left', 'right', 'limbo'],
  ['slide', 'right', 'limbo', 'split', 'left', 'slide', 'left', 'right'],
  ['limbo', 'slide', 'flip', 'split'],
  MOVES,
]
const flights = [112, 94, 74, 57]
function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
export function schedule(rand = Math.random) {
  const order = []
  STAGES.forEach((ids, i) => {
    const remaining = ids.slice()
    while (remaining.length) {
      // 同じ技が最後に2枚残る場合は先に1枚使う。
      const must = remaining.find((id) => remaining.filter((m) => m === id).length > remaining.length / 2)
      const choices = remaining.filter((id) => id !== order[order.length - 1]?.id)
      const id = order.length === 0 ? 'limbo' : must || choices[Math.floor(rand() * choices.length)]
      remaining.splice(remaining.indexOf(id), 1)
      order.push({ id, level: i + 1, n: i === 0 ? 1 : i === 3 ? 3 : 2 })
    }
  })
  return order
}

// 一つの技で通る「連続した押しどき」を実際に動かして調べる。lead は到達の何コマ前に押すか。
// 時間切れや無敵フラグは無い。範囲外も当たり方は体だけで決まる。
const windows = new WeakMap()
export function planMove(tracks, { id, level, n }, rand = Math.random) {
  const flight = flights[level - 1],
    arrival = flight + FORM + [56, 42, 32, 23][level - 1]
  if (!windows.has(tracks)) windows.set(tracks, new Map())
  const cache = windows.get(tracks)
  for (const specs of shuffle(candidates(id, level, n), rand)) {
    const key = JSON.stringify([id, level, specs])
    if (cache.has(key)) return cache.get(key)
    if (!hitInfo(tracks[id][0].caps, specs).core) continue
    const safe = (t) => clears(tracks[id], specs, flight, t, 0.016)
    const center = id === 'slide' ? 37 : id === 'flip' ? 33 : 35
    if (!safe(center)) continue
    let early = center,
      late = center
    const half = level <= 2 ? 19 : level === 3 ? 16 : 10
    while (early < center + half && safe(early + 1)) early++
    while (late > center - half && safe(late - 1)) late--
    if (early - late < 9) continue
    const wave = {
      id,
      level,
      specs,
      arrival,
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

export class ActionRun {
  constructor(tracks, rand = Math.random) {
    this.tracks = tracks
    this.rand = rand
    this.order = schedule(rand)
    this.total = this.order.reduce((s, r) => s + r.n, 0)
    this.dodged = this.near = this.index = this.clock = 0
    this.pose = tracks.limbo[0]
    this.wave = null
    this.beams = []
    this.hit = null
    this.clear = false
  }
  tap(id) {
    if (!MOVES.includes(id) || !this.wave || this.move || this.hit || this.clear || this.age >= this.wave.arrival) return false
    this.move = id
    this.pressed = this.age
    return true
  }
  step() {
    if (this.hit || this.clear) return
    this.clock++
    if (!this.wave) {
      this.wave = planMove(this.tracks, this.order[this.index++], this.rand)
      this.beams = beamsFor(this.wave.specs)
      this.age = 0
      return 'warn'
    }
    const w = this.wave,
      prev = this.pose
    this.age++
    const relative = this.age - w.arrival,
      speed = ZS / w.flight
    if (this.move) this.pose = at(this.tracks[this.move], this.age - this.pressed)
    const z = -relative * speed
    if (relative <= -w.flight - FORM) return
    for (const b of this.beams) {
      b.phase = relative < -w.flight ? 'form' : 'move'
      b.u = Math.min(1, (relative + w.flight + FORM) / FORM)
      b.z = Math.min(ZS, z)
    }
    if (relative === -w.flight - FORM + 1) return 'form'
    if (relative === -w.flight) return 'move'
    const rush = relative === -Math.ceil(1.2 / speed)
    if (!this.passed) {
      const hit = sweep(prev.caps, this.pose.caps, this.beams, z + speed, z)
      if (hit) {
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
    if (
      relative >= Math.max(48, Math.ceil(0.42 * w.flight)) &&
      (!this.move || this.age - this.pressed >= this.tracks[this.move].length - 1)
    ) {
      this.wave = this.move = null
      this.passed = false
      this.clear = this.index === this.order.length
      if (this.clear) return 'clear'
    }
  }
}
