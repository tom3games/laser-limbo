// node tools/patterns.mjs : 回避可能性の検証（指示書26章）
// 代表姿勢を本物の Body（指で引く操作と同じ grab/drag/release）で作り、各パターンを1つ以上の姿勢で抜けられるかを数える。
// 姿勢は左右反転も数える（体は左右対称）。作るのにかかった秒（指を動かし始めてから落ち着くまで）も出す
import { Body } from '../js/body.js?v=4'
import { PATTERNS, capsulesOf, clearance2D, NC, COLLIDERS } from '../js/laser-core.js'
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
// stages: [[id, dx, dy, dz], ...] を同時に持って frames 進め、離す。最後に 40 コマ待つ（離した後に崩れないか）
export const POSES = {
  stand: [],
  headDown: [[['head', 0, -0.16, -0.06]]],
  headSide: [[['head', -0.22, -0.06, 0]]],
  crouch: [[['hips', 0, -0.25, 0]]],
  crouchDeep: [[['hips', 0, -0.42, 0.05]]],
  crouchFold: [[['hips', 0, -0.42, 0.05], ['head', 0, -0.7, -0.2]]],
  leanBack: [[['head', 0, -0.12, 0.32]]],
  limbo: [[['hips', 0, -0.25, -0.12], ['head', 0, -0.45, 0.4]]],
  leanL: [[['head', -0.32, -0.08, 0]]],
  leanLhips: [[['head', -0.4, -0.12, 0], ['hips', 0.08, -0.05, 0]]],
  leanLcrouch: [[['hips', 0, -0.3, 0], ['head', -0.35, -0.45, 0]]],
  armsIn: [[['handR', -0.16, 0.42, -0.22], ['handL', 0.16, 0.42, -0.22]]],
  armsUp: [[['handR', 0, 1.0, 0.05], ['handL', 0, 1.0, 0.05]]],
  leanLarms: [[['head', -0.32, -0.08, 0], ['handR', -0.3, 0.45, -0.2]]],
  liftR: [[['footR', 0, 0.3, -0.15]]],
  stepL: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.3, 0, 0]]],
  stepLlean: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.3, 0, 0], ['head', -0.45, -0.1, 0]]],
  stepLcrouch: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.3, 0, 0]], [['hips', 0, -0.3, 0.03], ['head', 0, -0.45, -0.1]]],
  wide: [[['footR', 0.16, 0, 0]], [['footL', -0.16, 0, 0]], [['hips', 0, -0.3, 0]]],
  wideFold: [[['footR', 0.16, 0, 0]], [['footL', -0.16, 0, 0]], [['hips', 0, -0.4, 0.05], ['head', 0, -0.7, -0.22]]],
  crouchLeanArms: [[['hips', 0, -0.3, 0], ['head', -0.3, -0.45, 0], ['handR', -0.25, 0.3, -0.25]]],
  crouchArmsSide: [[['hips', 0, -0.3, 0], ['head', 0, -0.4, -0.05], ['handR', -0.12, 0.3, -0.25], ['handL', 0.12, 0.3, -0.25]]],
  liftLean: [[['footR', 0, 0.25, -0.1], ['head', -0.25, -0.05, 0]]],
  leanLarms2: [[['head', -0.3, -0.1, 0], ['handR', -0.3, 0.45, -0.2], ['handL', 0.05, 0.2, -0.15]]],
  crouchArmsIn: [[['hips', 0, -0.42, 0.05], ['head', 0, -0.6, -0.2], ['handR', -0.1, 0.1, -0.3], ['handL', 0.1, 0.1, -0.3]]],
  stepLcrouchArms: [[['footL', -0.3, 0, 0]], [['footR', -0.3, 0, 0]], [['hips', -0.3, 0, 0]], [['hips', 0, -0.35, 0.05], ['head', 0, -0.6, -0.2], ['handR', -0.1, 0.1, -0.3], ['handL', 0.1, 0.1, -0.3]]],
}
const pos = (b, id) => b.wp[{ head: b.wp.length && 0 }[id] ?? 0]
export function makePose(stages) {
  const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt)
  let frames = 0
  for (const st of stages) {
    const gs = st.map(([id, dx, dy, dz]) => { const h = b.tasks; b.grab(id); const t = b.tasks.get(id); return [id, t.target.clone().add(new V(dx, dy, dz))] })
    // 指は 1.2m/s で動かす（人の速さ）
    const far = Math.max(...gs.map(([id, g]) => g.distanceTo(b.tasks.get(id).target)))
    const n = Math.ceil(far / 1.2 / dt) + 45
    const st0 = gs.map(([id]) => b.tasks.get(id).target.clone())
    for (let i = 0; i < n; i++) { const u = Math.min(1, i * dt * 1.2 / Math.max(far, 1e-3)); gs.forEach(([id, g], j) => b.drag(id, st0[j].clone().lerp(g, u))); b.step(dt) }
    for (const [id] of gs) b.release(id)
    for (let i = 0; i < 20; i++) b.step(dt)
    frames += n + 20
  }
  for (let i = 0; i < 40; i++) b.step(dt)
  return { b, caps: capsulesOf(b.wp, b.wq), sec: frames / 60, state: b.state }
}
const mirrorCaps = c => { const m = Float64Array.from(c); for (let i = 0; i < NC; i++) { m[i * 6] *= -1; m[i * 6 + 3] *= -1 } return m }

const isMain = import.meta.url === `file://${process.argv[1]}`
if (isMain) {
  const poses = {}
  for (const [k, st] of Object.entries(POSES)) { const p = makePose(st); poses[k] = p; poses[k + '~'] = { ...p, caps: mirrorCaps(p.caps) } }
  const bad = Object.entries(poses).filter(([, p]) => p.state !== 'stand').map(([k, p]) => k + ':' + p.state)
  console.log('姿勢', Object.keys(POSES).length, '×左右', '倒れた姿勢', bad.join(' ') || 'なし')
  for (const [k, p] of Object.entries(POSES).map(([k]) => [k, poses[k]])) {
    const c = p.caps; let top = -1, xmin = 9, xmax = -9
    for (let i = 0; i < NC; i++) { const r = COLLIDERS[i].r; top = Math.max(top, c[i * 6 + 1] + r, c[i * 6 + 4] + r); xmin = Math.min(xmin, c[i * 6] - r, c[i * 6 + 3] - r); xmax = Math.max(xmax, c[i * 6] + r, c[i * 6 + 3] + r) }
    console.log(' ', k.padEnd(16), `上端 ${top.toFixed(2)}m 左右 ${xmin.toFixed(2)}〜${xmax.toFixed(2)} 作る ${p.sec.toFixed(1)}秒`)
  }
  let ok = 0, trivial = 0; const slow = []
  for (const pat of PATTERNS) {
    for (const mirror of pat.mirror ? [false, true] : [false]) {
      const res = Object.entries(poses).filter(([, p]) => p.state === 'stand').map(([k, p]) => {
        let gap = 1e9, part = null
        for (const L of pat.lasers) { const r = clearance2D(p.caps, L, mirror); if (r.gap < gap) { gap = r.gap; part = r.part } }
        return { k, gap, part }
      })
      const pass = res.filter(r => r.gap > 0.01).sort((a, b) => poses[a.k].sec - poses[b.k].sec)
      const st = res.find(r => r.k === 'stand')
      if (pass.length) ok++
      if (st.gap > 0) trivial++
      const fast = pass.length ? Math.min(...pass.map(r => poses[r.k].sec)) : 99, avail = pat.warn + pat.app
      if (fast > avail) slow.push(pat.id + (mirror ? '~' : ''))
      console.log(`${pass.length ? 'ok ' : 'NG '} ${pat.lv} 最短${fast.toFixed(1)}/${avail.toFixed(1)}秒 ${(pat.id + (mirror ? '~' : '')).padEnd(14)} 立ったまま ${st.gap > 0 ? '抜ける' : st.part + ' ' + (st.gap * 100).toFixed(0) + 'cm'}  抜ける姿勢 ${pass.length}: ${pass.slice(0, 5).map(r => `${r.k}(${(r.gap * 100).toFixed(0)}cm)`).join(' ')}`)
    }
  }
  console.log('予告＋接近の間に作れない（前の姿勢のまま来る時）', slow.join(' ') || 'なし')
  console.log(`抜けられるパターン ${ok}/${PATTERNS.reduce((s, p) => s + (p.mirror ? 2 : 1), 0)}  立ったままで抜ける ${trivial}`)
}
