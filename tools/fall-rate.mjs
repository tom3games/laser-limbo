// node tools/fall-rate.mjs : 指で引いた時にどれだけ転ぶか（2026-12-20 本人「すぐこける」）
// 画面の面（カメラはほぼ正面）で 8 方向 × 距離 0.15〜0.8m、指は 1.2m/s で動かし 1.5 秒持って離し 1.5 秒待つ。転んだら「転」
const M = await import(process.env.BODY || '../js/body.js?v=4'); const { Body, BAL } = M
import * as THREE from 'three'
const V = THREE.Vector3, dt = 1 / 60
export const WHY = {}
const { N } = M
// 上半身の傾き（骨盤→胸 が真上から何度）
export const TILT = b => { const c = b.wp[N.chest], p = b.wp[N.pelvis]; return Math.atan2(Math.hypot(c.x - p.x, c.z - p.z), c.y - p.y) * 180 / Math.PI }
export const DIST = [0.15, 0.3, 0.45, 0.6, 0.8]
export function trial(id, ang, dist, opt = {}) {
  const b = new Body(); b.reset(true); for (let i = 0; i < 30; i++) b.step(dt)
  b.grab(id); const t0 = b.tasks.get(id).target.clone()
  const d = new V(Math.cos(ang) * dist, Math.sin(ang) * dist, opt.dz || 0), goal = t0.clone().add(d)
  const n = Math.ceil(dist / 1.2 / dt); let fell = false, steps = 0, tilt = 0
  for (let i = 0; i < n + 90; i++) { b.drag(id, t0.clone().lerp(goal, Math.min(1, i / n))); b.step(dt); if (b.state !== 'stand') { fell = true; break } tilt = Math.max(tilt, TILT(b)) }
  if (fell) WHY[b.fallWhy] = (WHY[b.fallWhy] || 0) + 1
  b.release(id)
  for (let i = 0; i < 90 && !fell; i++) { b.step(dt); if (b.state !== 'stand') { fell = true; WHY[b.fallWhy + '(離した後)'] = (WHY[b.fallWhy + '(離した後)'] || 0) + 1 } }
  return { fell, steps: b.staggers, tilt, braces: b.braces || 0 }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const ids = (process.argv[2] || 'head,chest,hips,handR,kneeR,footR').split(',')
  let tot = 0, falls = 0, maxTilt = 0, braces = 0; const fellTilt = []; const byD = DIST.map(() => 0)
  for (const id of ids) {
    const row = []
    for (let a = 0; a < 8; a++) { const cells = DIST.map((dd, k) => { const r = trial(id, a * Math.PI / 4, dd); tot++; if (!r.fell) maxTilt = Math.max(maxTilt, r.tilt); else fellTilt.push(r.tilt); braces += r.braces; if (r.fell) { falls++; byD[k]++ } return r.fell ? '転' : r.steps ? String(Math.min(9, r.steps)) : '.' }); row.push(cells.join('')) }
    console.log(id.padEnd(6), row.join(' '))
  }
  console.log('方向: 右 右上 上 左上 左 左下 下 右下 / 1方向の5文字 = 0.15 0.3 0.45 0.6 0.8m（. 立ったまま・数字 よろけた歩数・転 転んだ）')
  console.log('転ばずに傾けた最大', maxTilt.toFixed(0) + '°', ' 転んだ時の傾き', fellTilt.length ? Math.min(...fellTilt).toFixed(0) + '〜' + Math.max(...fellTilt).toFixed(0) + '°' : '-', ' 踏ん張り', braces)
  console.log('理由', JSON.stringify(WHY))
  console.log('転んだ', falls, '/', tot, ' 距離ごと', DIST.map((d, k) => `${d}m:${byD[k]}/${ids.length * 8}`).join(' '))
}
