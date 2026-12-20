// node tools/shot.mjs [cam] [scenario] : 画面を撮る（無音）
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname
const PORT = 8873
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const cam = process.argv[2] || 'frontOblique', scen = process.argv[3] || 'rest'
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const br = await chromium.launch({ args: GL })
for (const [w, h, tag] of [[390, 844, 'sp'], [1280, 800, 'pc']]) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'ja-JP' })
  const p = await ctx.newPage(); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${PORT}/?cam=${cam}${process.env.Q || ''}`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
  await p.evaluate(s => {
    LL.pause(); const b = LL.body, V = LL.THREE.Vector3
    const go = (id, d) => { const h = LL.HANDLES.find(h => h.id === id); const g = b.wp[h.node].clone().add(new V(...d)); b.grab(id); b.drag(id, g); LL.step(90); b.release(id); LL.step(10) }
    if (s === 'headback') go('head', [0, -0.12, 0.3])
    if (s === 'combo') { go('head', [0, -0.12, 0.3]); go('footR', [0.1, 0.3, -0.2]); go('handL', [-0.4, 0.7, 0]) }
    if (s === 'squat') go('hips', [0, -0.3, 0])
    // Phase 3: よろけの途中・転ぶ途中・倒れた後・起き上がりの途中
    const pullTill = (id, d, cond, max = 300) => { const h = LL.HANDLES.find(h => h.id === id); b.grab(id); b.drag(id, b.wp[h.node].clone().add(new V(...d))); for (let i = 0; i < max && !cond(); i++) LL.step(1) }
    if (s === 'stagger') pullTill('chest', [0, -0.05, -0.42], () => b.feet.some(f => f.step && f.step.t > 0.15))
    if (s === 'falling' || s === 'down' || s === 'rising') { pullTill('head', [0, -1.0, 1.4], () => b.state === 'fall'); b.release('head'); for (let i = 0; i < 200 && b.state === 'fall' && b.fall.th < 0.9; i++) LL.step(1) }
    if (s === 'down' || s === 'rising') LL.step(90)
    if (s === 'rising') { b.getUp(); LL.step(45) }
    LL.step(1)
  }, scen)
  await p.screenshot({ path: `${ROOT}shots/${cam}-${scen}-${tag}.png` }); console.log(scen, await p.evaluate(() => LL.body.state + ' ' + document.querySelector('#bReset').textContent.trim() + ' toast:' + document.querySelector('#toast').textContent))
  console.log(tag, 'errors', errs.length, errs.slice(0, 3).join(' | '))
  await ctx.close()
}
await br.close(); srv.kill()
