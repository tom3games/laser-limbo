// node tools/lie-probe.mjs : 寝転んだ姿勢（4方向に転んで横たわる）と代表姿勢を、候補のレーザーに当てて隙間を出す
import { Body } from '../js/body.js?v=4'
import { POSES, makePose } from './patterns.mjs'
import { capsulesOf, clearance2D, NC, COLLIDERS } from '../js/laser-core.js'
const dt = 1 / 60
export function makeLying(dx, dz) {
  const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt)
  b.startFall(dx, dz); let n = 0; while (b.state !== 'down' && n++ < 400) b.step(dt)
  for (let i = 0; i < 90; i++) b.step(dt)
  return { b, caps: capsulesOf(b.wp, b.wq), state: b.state }
}
export const LIES = { lieF: [0, -1], lieB: [0, 1], lieR: [1, 0], lieL: [-1, 0], lieFR: [0.7, -0.7], lieBL: [-0.7, 0.7] }
const ext = c => { let top = -1, xmin = 9, xmax = -9; for (let i = 0; i < NC; i++) { const r = COLLIDERS[i].r; top = Math.max(top, c[i * 6 + 1] + r, c[i * 6 + 4] + r); xmin = Math.min(xmin, c[i * 6] - r, c[i * 6 + 3] - r); xmax = Math.max(xmax, c[i * 6] + r, c[i * 6 + 3] + r) } return `上端 ${top.toFixed(2)} 左右 ${xmin.toFixed(2)}〜${xmax.toFixed(2)}` }
if (import.meta.url === `file://${process.argv[1]}`) {
  const poses = {}
  for (const [k, [dx, dz]] of Object.entries(LIES)) { poses[k] = makeLying(dx, dz); console.log(k, poses[k].state, ext(poses[k].caps)) }
  for (const k of ['stand', 'crouch', 'crouchDeep', 'crouchFold', 'limbo', 'leanL', 'armsIn', 'wide', 'liftR']) { poses[k] = makePose(POSES[k]); console.log(k, poses[k].state, ext(poses[k].caps)) }
  const C = JSON.parse(process.argv[2] || '[]')
  for (const [name, lasers] of C) {
    const row = Object.entries(poses).map(([k, p]) => { let g = 9, part; for (const L of lasers) for (const m of [false]) { const r = clearance2D(p.caps, L, m); if (r.gap < g) { g = r.gap; part = r.part } } return `${k}:${(g * 100).toFixed(0)}(${part})` })
    console.log(name.padEnd(12), row.join(' '))
  }
}
