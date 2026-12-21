// 検査の bot の作り方（姿勢リセット→代表姿勢と同じ指の動き）で、ゲームの中でも代表姿勢と同じ形になるか（2026-12-21）
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8877
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const br = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); await muteContext(ctx)
const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
const r = await p.evaluate(async ([ids, how]) => {
  LL.pause(true)
  const C = await import('./js/laser-core.js?v=4'); const g = LL.game; g.startPractice()
  const b = LL.body, V = LL.THREE.Vector3, out = [], dt = 1 / 60
  const apply = (stages, hold) => { for (const st of stages) { const gs = st.map(([id, dx, dy, dz]) => { b.grab(id); return [id, b.tasks.get(id).target.clone(), b.tasks.get(id).target.clone().add(new V(dx, dy, dz))] }); const far = Math.max(...gs.map(([, a, c]) => a.distanceTo(c))); const n = Math.ceil(far / 1.2 / dt) + hold; for (let i = 0; i < n; i++) { const u = Math.min(1, i * dt * 1.2 / Math.max(far, 1e-3)); gs.forEach(([id, a, c]) => b.drag(id, a.clone().lerp(c, u))); LL.sim(1) } for (const [id] of gs) b.release(id); LL.sim(20) } LL.sim(40) }
  const err = (P) => { const c = g.caps(), ax = b.footMid(0); let best = 9; for (const v of P.caps) { let m = 0; for (let i = 0; i < c.length; i++) { const j = i % 6; if (j === 2 || j === 5) continue; m = Math.max(m, Math.abs(c[i] - v[i] - (j === 0 || j === 3 ? ax : 0))) } best = Math.min(best, m) } return +(best * 100).toFixed(1) }
  for (const id of ids) {
    const P = C.REF.find(q => q.id === id)
    b.reset(true); LL.sim(30); apply(P.stages, 45); const e1 = err(P)
    b.reset(true); LL.sim(30); apply(C.REF.find(q => q.id === 'crouchDeep').stages, 45); b.getUp(); LL.sim(66); apply(P.stages, 45); const e2 = err(P)
    b.reset(true); LL.sim(30); apply(P.stages, 36); const e3 = err(P)
    out.push(`${id} 立った所から ${e1}cm / しゃがみ→リセット→ ${e2}cm / 保持36 ${e3}cm`)
  }
  return out
}, [['leanLarms', 'chestDown', 'crouchFold', 'leanL', 'armsUp', 'stepLarms']])
console.log(r.join('\n')); await br.close(); server.kill()
