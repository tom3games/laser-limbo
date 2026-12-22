// node tools/action-bot.mjs [試行数]。乱数は配置とタップで別系列。
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { frameAction } from '../js/framing.js?v=2'
import { Body, N } from '../js/body.js?v=7'
import { bakeMoves, applyPose, MOVES, STRIDE, RECOVER, knockback, movingPose, poseBuffer } from '../js/moves.js?v=2'
import { ActionRun, clears, planMove, STAGES } from '../js/action.js?v=2'
import { ZS, capsulesOf, COLLIDERS, CW, CH } from '../js/laser-core.js?v=5'
import { icons } from '../js/pad.js?v=2'
import ja from '../js/lang-ja.js?v=6'
import en from '../js/lang-en.js?v=6'
import ko from '../js/lang-ko.js?v=4'

const body = new Body(),
  tracks = bakeMoves(body)
const rng = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const trials = Number(process.argv[2] || 200)
assert(Number.isInteger(trials) && trials > 0)
for (const lang of [ja, en, ko]) {
  assert.equal(lang.how.length, 3)
  assert(lang.share(537, '').includes('537m') && lang.bestLine(537).includes('537m'))
  for (const id of MOVES) assert(lang.moves[id] && icons[id])
}
for (const id of [...MOVES, "run"]) {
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
assert(tracks.left[34].T.x > .45 && tracks.right[34].T.x < -.45)
const temp = poseBuffer()
for (const id of MOVES) for (const gait of tracks.run) {
  for (let f=1; f<RECOVER; f++) {
    const pose = movingPose(temp,gait,tracks[id],f)
    if (pose !== temp) continue
    applyPose(body,pose)
    const caps = capsulesOf(body.wp,body.wq)
    for (let j=0; j<caps.length; j++) assert(Math.abs(caps[j]-pose.caps[j])<1e-8)
    for (const foot of body.feet) assert(Math.min(body.wp[foot.toeN].y, body.wp[foot.heelN].y) >= 0)
  }
}
const motion = tracks.run.map(p => {
  applyPose(body,p)
  return [body.wp[N.ankleR].z,body.wp[N.handR].z,body.T.y]
})
for(const [i,min] of [.9,.45,.06].entries()){
  const values = motion.map(m=>m[i])
  assert(Math.max(...values)-Math.min(...values)>min)
}
assert(motion[0][0] > motion[4][0] && Math.abs(motion[0][0]-motion[4][0]-.2)<.001)
// 狭い画面でも奥の門と全身が入る。DOMの実寸での検査は verify.mjs。
for (const [width, height] of [
  [360, 640],
  [390, 844],
  [430, 932],
]) {
  const camera = new PerspectiveCamera(42, width / height, 0.1, 60)
  const top = 50,
    bottom = height - 220
  frameAction(camera, tracks, width, height, top, bottom, false)
  assert(camera.position.z < 0 && camera.position.y > CH)
  assert(new Vector3(CW,CH,16).project(camera).y < 1 - 2*top/height)
  assert(new Vector3(CW,1,0).project(camera).x < 0)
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
for (const [i, {ids}] of STAGES.entries())
  for (const id of new Set(ids)) {
    for (const r of [0, 0.43, 0.99]) {
      const w = planMove(tracks, { id, level: i + 1 }, () => r)
      const test = (move, t) => clears(tracks[move], w.specs, w.flight, w.arrival - t)
      for (let t = w.open; t <= w.close; t++) assert(test(id, t), id)
      assert(!test(id, 0) && !test(id, w.arrival - 1), id)
      assert(MOVES.some((m) => !test(m, w.aim)))
      assert(w.open >= 20)
      // 実際の走りの位相を変えて、無操作と緑の両端を本番の時計で検査。
      for (let j=0; j<72; j++) for (const tap of [null,w.open,w.close]) {
        const a = new ActionRun(tracks, () => r)
        a.level = i+1
        a.bag = [{id,level:i+1}]
        a.distance = i*95 + STRIDE*j/72
        assert.equal(a.step(),'warn')
        assert(a.gateZ > ZS)
        assert.equal(a.beams.length,STAGES[i].n)
        while (!a.hit && !a.passed && a.age < w.arrival+22) {
          if (a.age === tap) assert(a.tap(id))
          if (a.step() === 'move') assert(Math.abs(a.gateZ-ZS)<1e-8)
        }
        assert(tap == null ? a.hit : a.passed, [id,i,j,tap].join('/'))
      }
    }
  }

function simulate(seed, policy) {
  const run = new ActionRun(tracks, rng(seed * 9876543)),
    random = rng(seed * 521 + 799)
  let time, move, previous
  while (!run.hit) {
    const d = run.distance
    if (run.step() === 'warn') {
      const w = run.wave
      assert.notEqual(previous, w.id)
      previous = w.id
      time = w.aim
      move = w.id
      if (policy === 'idle' || policy === 'mash' || policy === 'mashRight') move = null
      if (policy === 'random') {
        time = w.open + Math.floor(random() * (w.close - w.open + 1))
        move = MOVES[Math.floor(random() * MOVES.length)]
      }
      if (policy === 'late') time = w.open + 30
      if (policy === 'skilled' || policy === 'redo') time += Math.floor(random() * 11) - 5
      if (policy === 'perfect' && run.index === 1001) return run.meters
      if (MOVES.includes(policy)) move = policy
    }
    assert(run.distance > d)
    if (run.wave && move && run.age === time && !run.hit) {
      assert(run.tap(move))
    }
    // 2026-12-22 何回でも押せる: 連打の型（でたらめな技を6コマごと／正しい技を6コマごと）
    // 間違えた技を緑の最初に押し、正しい技を緑の真ん中で押し直す
    if (policy === 'redo' && run.wave && !run.hit && run.age === run.wave.open) run.tap(MOVES.find(m => m !== run.wave.id))
    if (policy === 'mash' && run.wave && !run.hit && run.clock % 6 === 0) run.tap(MOVES[Math.floor(random() * MOVES.length)])
    if (policy === 'mashRight' && run.wave && !run.hit && run.clock % 6 === 0) run.tap(run.wave.id)
    assert(run.index <= 1000)
  }
  assert.notEqual(policy, 'perfect', 'hit at ' + run.index)
  if (policy === 'idle') assert.equal(run.index, 1)
  const score = run.meters
  run.step()
  assert.equal(run.meters, score)
  return score
}
console.log('1000 waves', simulate(1, 'perfect'))
const means = {}
for (const policy of ['idle', 'random', 'late', 'skilled', 'mash', 'mashRight', 'redo', ...MOVES]) {
  const scores = Array.from({ length: trials }, (_, i) => simulate(i + 1, policy)).sort((a, b) => a - b)
  const avg = means[policy] = scores.reduce((s, n) => s + n, 0) / trials
  console.log(policy, avg.toFixed(2), [0, .1, .5, .9, 1].map(p => scores[Math.floor((trials-1)*p)]))
}
if (trials >= 100) {
  assert(means.idle < means.random && means.random < 60)
  assert(means.late > 100 && means.skilled > 1.6 * means.late)
  for (const id of MOVES) assert(means[id] < 65)
}
console.log('action checks passed')
