// node tools/brace-table.mjs [body.js] : 胸を 前・後ろ・左右へ少しずつ大きく倒した時の、上半身の傾き（度）と 踏ん張り・よろけ・転倒 の有無（2026-12-20）
const { Body, N } = await import(process.argv[2] || '../js/body.js')
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
const TILT = b => { const c = b.wp[N.chest], p = b.wp[N.pelvis]; return Math.atan2(Math.hypot(c.x - p.x, c.z - p.z), c.y - p.y) * 180 / Math.PI }
const DIRS = { 前: [0, -1], 後ろ: [0, 1], 横: [1, 0] }
for (const [name, [dx, dz]] of Object.entries(DIRS)) {
  const cells = []
  for (const L of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8]) {
    const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt)
    b.grab('chest'); const t0 = b.tasks.get('chest').target.clone(), goal = t0.clone().add(new V(dx * L, -0.1 * L, dz * L)), n = Math.ceil(L / 1.2 / dt)
    let mt = 0, fell = false; for (let i = 0; i < n + 90; i++) { b.drag('chest', t0.clone().lerp(goal, Math.min(1, i / n))); b.step(dt); if (b.state !== 'stand') { fell = true; break } mt = Math.max(mt, TILT(b)) }
    cells.push(`${L}m ${mt.toFixed(0)}°${fell ? ' 転' : (b.braces ? ' 踏' + b.braces : '') + (b.staggers ? ' よ' + b.staggers : '')}`)
  }
  console.log(name.padEnd(3), cells.join(' | '))
}
console.log('踏 = 踏ん張り（足を開いた回数）・よ = よろけの踏み出し・転 = 転んだ')
