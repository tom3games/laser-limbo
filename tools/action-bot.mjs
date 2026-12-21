// node tools/action-bot.mjs [試行数]。乱数は配置とタップで別系列。
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { frameAction } from '../js/framing.js?v=1'
import { Body } from '../js/body.js?v=6'
import { bakeMoves, applyPose, MOVES, knockback } from '../js/moves.js?v=1'
import { ActionRun, clears, planMove, STAGES } from '../js/action.js?v=1'
import { capsulesOf, COLLIDERS, CW, CH } from '../js/laser-core.js?v=4'
import { icons } from '../js/pad.js?v=1'
import ja from '../js/lang-ja.js?v=5'
import en from '../js/lang-en.js?v=5'
import ko from '../js/lang-ko.js?v=3'

const body = new Body(),
  tracks = bakeMoves(body)
const rng = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const trials = Number(process.argv[2] || 200)
assert(Number.isInteger(trials) && trials > 0)
for (const lang of [ja, en, ko]) {
  assert.equal(lang.how.length, 3)
  for (const id of MOVES) assert(lang.moves[id] && icons[id])
}
for (const id of MOVES) {
  for (const pose of tracks[id]) {
    applyPose(body, pose)
    assert(body.measure().lenErr < 1e-7)
    assert.deepEqual(capsulesOf(body.wp, body.wq), pose.caps)
    const c = pose.caps
    COLLIDERS.forEach(({ r }, i) => {
      for (const k of [i * 6, i * 6 + 3]) {
        assert(
          Math.abs(c[k]) + r < CW + 0.001 && c[k + 1] + r < CH + 0.001 && c[k + 1] - r > -0.006 && Math.abs(c[k + 2]) + r < 1.55,
          id
        )
      }
    })
  }
  applyPose(body, tracks[id][34])
  const fly = knockback(body)
  for (let i = 1; i <= 41; i++) fly(i / 60)
  for (let i = 0; i < 60; i++) body.step(1 / 60)
  assert(body.state === 'down' && body.T.z < -0.5 && !body.nanCount)
  body.reset(true)
}
// 狭い画面でも最大ズームで全身が入る。DOMの実寸での検査は verify.mjs。
for (const [width, height] of [
  [360, 640],
  [390, 844],
  [430, 932],
]) {
  const camera = new PerspectiveCamera(42, width / height, 0.1, 60)
  const top = 50,
    bottom = height - 220
  frameAction(camera, tracks, width, height, top, bottom, false)
  camera.zoom = 1.048
  camera.updateProjectionMatrix()
  const p = new Vector3()
  for (const track of Object.values(tracks))
    for (const { caps } of track) {
      for (let i = 0; i < caps.length; i += 3) {
        p.fromArray(caps, i).project(camera)
        const y = ((1 - p.y) * height) / 2
        assert(Math.abs(p.x) < 1 && y > top && y < bottom && Math.abs(p.z) < 1)
      }
    }
}
for (const [i, ids] of STAGES.entries())
  for (const id of new Set(ids)) {
    for (const r of [0, 0.43, 0.99]) {
      const w = planMove(tracks, { id, level: i + 1, n: i === 0 ? 1 : i === 3 ? 3 : 2 }, () => r)
      const test = (move, t) => clears(tracks[move], w.specs, w.flight, w.arrival - t)
      for (let t = w.open; t <= w.close; t++) assert(test(id, t), id)
      assert(!test(id, 0) && !test(id, w.arrival - 1), id)
      assert(MOVES.some((m) => !test(m, w.aim)))
      if (i === 3)
        assert.deepEqual(
          MOVES.filter((m) => test(m, w.aim)),
          [id]
        )
      assert(w.open >= 35)
    }
  }
function simulate(seed, policy) {
  const run = new ActionRun(tracks, rng(seed * 9876543)),
    random = rng(seed * 521 + 799)
  let time, move
  assert.equal(run.total, 48)
  assert(run.order.every(({ id }, i) => !i || run.order[i - 1].id !== id))
  while (!run.hit && !run.clear) {
    if (run.step() === 'warn') {
      const w = run.wave
      time = w.aim
      move = w.id
      if (policy === 'idle') move = null
      if (policy === 'random') {
        time = w.open + Math.floor(random() * (w.close - w.open + 1))
        move = MOVES[Math.floor(random() * MOVES.length)]
      }
      if (policy === 'late') time = w.open + 30
      if (policy === 'skilled') time += Math.floor(random() * 11) - 5
      if (MOVES.includes(policy)) move = policy
    }
    if (run.wave && move && run.age === time) {
      assert(run.tap(move))
      assert(!run.tap(move))
    }
    assert(run.clock < 7200)
  }
  assert.equal(run.clear, run.dodged === run.total)
  return run.dodged
}
for (const policy of ['idle', 'random', 'late', 'skilled', ...MOVES]) {
  const scores = Array.from({ length: trials }, (_, i) => simulate(i + 1, policy)).sort((a, b) => a - b)
  const hist = {}
  for (const n of scores) hist[n] = (hist[n] || 0) + 1
  const avg = scores.reduce((s, n) => s + n, 0) / trials
  console.log(policy, avg.toFixed(2), hist)
  if (policy === 'idle') assert.equal(avg, 0)
  else if (policy === 'skilled') assert.equal(avg, 48)
  else if (policy === 'late') assert(avg >= 20 && avg <= 28)
  else if (policy === 'random' && trials >= 100) assert(avg > 0.15 && avg < 4 && !hist[48])
  else assert(!hist[48])
}
console.log('action checks passed')
