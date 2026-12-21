// 姿勢リセット（reset(false)）が終わるまでの秒と、終わった時の足の位置・立った姿勢とのずれ（姿勢で決めるレーザーの RESET_COST の裏取り・2026-12-21）
import { POSES, makePose } from './patterns.mjs'
import { capsulesOf, NC } from '../js/laser-core.js'
const st = makePose([]).caps
const extra = { chestDown: [[['chest', 0, -0.35, -0.12]]], stepL2: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.6, 0, 0]]] }
for (const s0 of ['crouchDeep', 'leanL', 'leanBack', 'armsUp', 'stepL', 'stepLlean', 'wide', 'chestDown', 'stepL2']) {
  const b = makePose(POSES[s0] || extra[s0]).b, fx0 = b.footMid(0); b.reset(false)
  let done = null
  for (let f = 1; f <= 240; f++) { b.step(1 / 60); if (done == null && b.resetT <= 0 && !(b.resetSteps && b.resetSteps.length) && !b.feet.some(q => q.step)) done = f / 60 }
  const c = capsulesOf(b.wp, b.wq), ax = b.footMid(0); let m = 0; for (let i = 0; i < NC * 6; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(c[i] - st[i] - (j === 0 || j === 3 ? ax : 0))) }
  console.log(s0.padEnd(11), `足 ${fx0.toFixed(2)}→${ax.toFixed(2)}`, `終わる ${done?.toFixed(2)}秒`, `立った姿勢とのずれ ${(m * 100).toFixed(1)}cm`, b.state)
}
