// node tools/shot-rise.mjs [cam] : 頭を後ろへ引いて転ばせ、倒れた後に起き上がりボタン → 起き上がりの途中3コマ（0.25・0.7・1.2秒）をスマホ幅と PC で撮る（無音）
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8874
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const cam = process.argv[2] || 'frontOblique'
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const [w, h, tag] of [[390, 844, 'sp'], [1280, 800, 'pc']]) {
  const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'ja-JP' }), p = await ctx.newPage(), errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${PORT}/?cam=${cam}`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
  await p.evaluate(() => { LL.pause(); const b = LL.body, V = LL.THREE.Vector3, h = LL.HANDLES.find(h => h.id === 'head'); b.grab('head'); b.drag('head', b.wp[h.node].clone().add(new V(0, -1.0, 1.4)))
    for (let i = 0; i < 300 && b.state !== 'down'; i++) { LL.step(1); if (b.state === 'fall' && b.tasks.get('head')) b.release('head') } LL.step(60); b.getUp() })
  let done = 0
  for (const [k, t] of [['a', 15], ['b', 42], ['c', 72]]) {
    await p.evaluate(n => LL.step(n), t - done); done = t
    const st = await p.evaluate(() => { const b = LL.body; return b.state + ' T=' + b.T.toArray().map(v => v.toFixed(2)).join(',') + ' minY=' + (b.measure().minY * 1000).toFixed(1) + 'mm' })
    await p.screenshot({ path: `${ROOT}shots/rise-${k}-${tag}.png` }); console.log(tag, k, (t / 60).toFixed(2) + 's', st)
  }
  console.log(tag, 'errors', errs.length, errs.slice(0, 3).join(' | ')); await ctx.close()
}
await br.close(); srv.kill()
