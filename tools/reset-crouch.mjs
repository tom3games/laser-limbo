// 横へ踏み出す→姿勢リセット→しゃがむ（転ばない・足が真ん中へ戻る。2026-12-21）
import { POSES, makePose } from './patterns.mjs'
import { capsulesOf, NC } from '../js/laser-core.js'
const st = makePose([]).caps
let bad = 0
for (const s0 of ['stepL', 'stepLlean', 'wide', 'leanL', 'crouchDeep']) {
  const b = makePose(POSES[s0]).b; b.reset(false)
  for (let f = 0; f < 240; f++) b.step(1 / 60)
  const c = capsulesOf(b.wp, b.wq), ax = b.footMid(0); let m = 0; for (let i = 0; i < NC * 6; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(c[i] - st[i] - (j === 0 || j === 3 ? ax : 0))) }
  // しゃがむ: 骨盤を 0.3m 下げて 1.2m/s で持つ
  b.grab('hips'); const t0 = b.tasks.get('hips').target.clone(); let fell = false, minY = 9
  for (let i = 0; i < 90; i++) { b.drag('hips', t0.clone().add({ x: 0, y: -0.45 * Math.min(1, i / 15), z: 0 })); b.step(1 / 60); minY = Math.min(minY, b.T.y); if (b.state !== 'stand') fell = true }
  b.release('hips'); for (let i = 0; i < 60; i++) { b.step(1 / 60); if (b.state !== 'stand') fell = true }
  const ok = m < 0.015 && !fell && minY < 0.7
  if (!ok) bad++
  console.log(ok ? 'ok ' : 'NG ', s0.padEnd(10), `崩れ ${(m * 100).toFixed(1)}cm`, `しゃがんだ後 ${fell ? '転んだ' : b.state} 最低骨盤y ${minY.toFixed(2)}`)
}
process.exit(bad ? 1 : 0)
