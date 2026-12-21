// node tools/adaptive-check.mjs : 姿勢で決めるレーザー（2026-12-21）の配置を大量に作って数える（描画なし）
//  ・今の姿勢（代表姿勢の全部の形＋指でばらばらに引いた姿勢）× 難しさ 0〜1 × 本数 1〜3 で planGroup を呼ぶ
//  ・止まったまま（今の姿勢）で必ず当たるか（当たらない配置 = 0 件が合格）
//  ・逃げ道が本当にあるか: planGroup とは別の計算（clearance2D）で、逃げ道の姿勢の全部の形が線を抜けるかを数え直す（避けられない配置 = 0 件が合格）
//  ・決められなかった数（遅くしても無理 = レーザーを出さずに待つ）
import { Body } from '../js/body.js'
import { REF, planGroup, diffAt, clearance2D, hitInfo, capsulesOf, standDev, STAND_TOL, RESET_COST, NC } from '../js/laser-core.js'
import * as THREE from 'three'
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const poses = []
for (const p of REF) for (const c of p.caps) poses.push({ id: p.id, caps: c, ax: 0 })
// 指でばらばらに引いた姿勢（立ったまま）
const V = THREE.Vector3, ids = ['hips', 'chest', 'handR', 'handL', 'kneeR', 'kneeL']
for (let n = 0; n < 120; n++) {
  const b = new Body(); b.reset(true); for (let i = 0; i < 20; i++) b.step(1 / 60)
  for (let g = 0; g < 1 + Math.floor(rand() * 3); g++) {
    const id = ids[Math.floor(rand() * ids.length)]; b.grab(id); const t0 = b.tasks.get(id).target.clone()
    const d = new V((rand() - 0.5) * 0.7, (rand() - 0.6) * 0.7, (rand() - 0.5) * 0.5)
    for (let i = 0; i < 50; i++) { b.drag(id, t0.clone().addScaledVector(d, Math.min(1, i / 35))); b.step(1 / 60) }
    b.release(id); for (let i = 0; i < 15; i++) b.step(1 / 60)
  }
  for (let i = 0; i < 30; i++) b.step(1 / 60)
  poses.push({ id: 'rnd' + n + ':' + b.state, caps: capsulesOf(b.wp, b.wq), ax: b.state === 'stand' ? b.footMid(0) : Math.max(-0.6, Math.min(0.6, b.T.x)), down: b.state !== 'stand' })
}
let feetUsed = 0, plans = 0, missStill = 0, unavoidable = 0, none = 0, slowed = 0, t = 0, relaxed = 0
const byN = { 1: 0, 2: 0, 3: 0 }, worst = [], times = []
for (const ps of poses) for (const k of [0, 0.25, 0.5, 0.75, 1]) for (const n of [1, 2, 3]) {
  const D = diffAt(k), app = D.app + (ps.down ? 1.6 : 0)
  const needReset = ps.down || standDev(ps.caps, ps.ax) > STAND_TOL, ax = needReset ? [ps.ax, ps.ax * 0.5, 0] : ps.ax
  const budget = D.warn + 0.18 + app - 0.6 - (ps.down ? 1.9 : needReset ? RESET_COST : 0)
  const t0 = performance.now()
  const plan = planGroup({ caps: ps.caps, anchorX: ax, footX: ps.ax, n, k, budget, rand, slows: [0, 0.8, 1.6, 2.4, 3.2, 4.0] }), slow = plan ? plan.slow : 0
  if (plan && plan.relaxed === 3) feetUsed++
  const dtm = performance.now() - t0; t += dtm; times.push(dtm)
  if (!plan) { none++; worst.push(ps.id); continue }
  plans++; byN[plan.lasers.length]++; if (slow) slowed++; if (plan.relaxed) relaxed++
  if (!hitInfo(ps.caps, plan.lasers).hit) missStill++
  // 別の計算で数え直す: 逃げ道の姿勢の全部の形を、今の足の位置へずらして clearance2D
  let ok = 0
  for (const e of plan.escapes) {
    const p = REF.find(q => q.id === e.id); let all = true
    for (const a of [].concat(ax)) for (const c of p.caps) { const m = Float64Array.from(c); for (let i = 0; i < NC; i++) { m[i * 6] += a; m[i * 6 + 3] += a } for (const L of plan.lasers) if (clearance2D(m, L, false).gap <= 0) all = false }
    if (all && p.move <= budget + slow) ok++
  }
  if (!ok) unavoidable++
}
console.log(`今の姿勢 ${poses.length}（代表姿勢の形 ${poses.length - 120}・ばらばらに引いた 120）× 難しさ5 × 本数3`)
console.log(`配置 ${plans}（1本 ${byN[1]}・2本 ${byN[2]}・3本 ${byN[3]}）・条件をゆるめた ${relaxed}・遅くして作った ${slowed}・決められず待つ ${none}・足を動かす逃げ道だけ ${feetUsed}`)
console.log(`止まったままで当たらない配置 ${missStill} 件 / 避けられない配置（逃げ道0）${unavoidable} 件`)
times.sort((a, b) => a - b)
console.log(`1回の計算 平均 ${(t / (plans + none)).toFixed(2)}ms・95% ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms・最大 ${times[times.length - 1].toFixed(1)}ms`)
if (none) console.log('決められなかった姿勢', [...new Set(worst)].slice(0, 12).join(' '))
