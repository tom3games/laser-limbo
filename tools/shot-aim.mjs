// node tools/shot-aim.mjs : 姿勢で決めるレーザーの予告（体の面を横切る線）を撮る（2026-12-21）。shots/aim-*.png
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8879
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 600))
const br = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' }); await muteContext(ctx)
await ctx.addInitScript(() => { try { localStorage.setItem('ll_how', '1') } catch (e) {} })
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
const info = []
for (const [name, pull] of [['stand', null], ['crouch', ['hips', [0, -0.4, 0.05]]], ['lean', ['chest', [-0.3, -0.1, 0]]]]) {
  const r = await p.evaluate(([pull]) => {
    LL.pause(true); const g = LL.game, G = g.G, b = LL.body, V = LL.THREE.Vector3
    g.startRun(false); LL.step(60 * 1.95)
    if (pull) { const [id, d] = pull; b.grab(id); const t0 = b.tasks.get(id).target.clone(); for (let i = 0; i < 50; i++) { b.drag(id, t0.clone().add(new V(...d).multiplyScalar(Math.min(1, i / 35)))); LL.step(1) } b.release(id) }
    for (let i = 0; i < 300 && !G.groups.length; i++) LL.step(1)
    LL.step(30)
    return { lasers: G.groups[0] && G.groups[0].p.lasers, esc: G.groups[0] && G.groups[0].p.escapes.slice(0, 4) }
  }, [pull])
  await p.screenshot({ path: `${ROOT}/shots/aim-${name}.png` }); info.push(name + ' ' + JSON.stringify(r))
}
console.log(info.join('\n')); console.log('エラー', errs.length, errs[0] || '')
await br.close(); server.kill()
