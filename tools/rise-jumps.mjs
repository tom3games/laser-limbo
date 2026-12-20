// node tools/rise-jumps.mjs [body.js のパス] : いろいろな転び方から起き上がる時の、1コマの骨盤の移動の最大（cm）。目安 3cm 未満
const { Body, N } = await import(process.argv[2] || '../js/body.js')
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60, rows = []
function riseMax(b) { for (let i = 0; i < 60; i++) b.step(dt); b.getUp(); let p = b.T.clone(), mx = 0; for (let i = 0; i < 150; i++) { b.step(dt); mx = Math.max(mx, b.T.distanceTo(p)); p.copy(b.T) } return mx * 100 }
for (const part of ['head', 'chest']) for (let a = 0; a < 8; a++) for (const L of [0.8, 1.2, 1.7]) {
  const b = new Body(), ang = a * Math.PI / 4; b.grab(part); b.drag(part, b.wp[N[part]].clone().add(new V(Math.sin(ang) * L, -0.6, Math.cos(ang) * L)))
  for (let i = 0; i < 300 && b.state !== 'down'; i++) { b.step(dt); if (b.state !== 'stand' && b.tasks.get(part)) b.release(part) }
  if (b.state === 'down') rows.push([part + ' ' + a * 45 + ' ' + L, riseMax(b)])
}
for (let a = 0; a < 8; a++) { const b = new Body(); b.step(dt); b.startFall(Math.sin(a * Math.PI / 4), Math.cos(a * Math.PI / 4)); for (let i = 0; i < 300 && b.state !== 'down'; i++) b.step(dt); rows.push(['startFall ' + a * 45, riseMax(b)]) }
rows.sort((x, y) => y[1] - x[1]); if (process.env.ALL) console.log(rows.map(r => r[0] + ': ' + r[1].toFixed(2)).join(' | ')); console.log(rows.slice(0, 6).map(r => r[0] + ': ' + r[1].toFixed(2)).join('\n'), '\n本数', rows.length, ' 3cm以上', rows.filter(r => r[1] >= 3).length)
