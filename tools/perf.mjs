import '../mute-auto.mjs'
// node tools/perf.mjs : 390x844 で遊んでいる最中（レーザー3本）の 1コマの時間（計算・描画）を測る。swiftshader なので実機より遅い目安
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8882
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await chromium.launch({ ...MUTE_LAUNCH, args: [...(MUTE_LAUNCH.args || []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }); await muteContext(ctx)
const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady)
const r = await p.evaluate(async () => {
  const g = LL.game; LL.pause(true); g.startRun(false); LL.sim(60 * 2)
  g.spawnPattern({ id: 'p', lv: 4, warn: 0.3, app: 3, gap: 0, lasers: [{ k: 'h', y: 1.9 }, { k: 'v', x: 0.9 }, { k: 'd', x: 0, y: 1.95, deg: 10 }] }, false, true)
  LL.sim(60)
  const sim = [], drw = [], gl = LL.renderer.getContext()
  for (let i = 0; i < 40; i++) { let t = performance.now(); LL.sim(1); sim.push(performance.now() - t); t = performance.now(); LL.step(0); gl.finish(); drw.push(performance.now() - t) }
  LL.pause(false); const fr = await new Promise(res => { const ts = []; const f = t => { ts.push(t); if (ts.length < 90) requestAnimationFrame(f); else res(ts) }; requestAnimationFrame(f) }); const iv = fr.slice(1).map((t, i) => t - fr[i])
  const med = a => a.sort((x, y) => x - y)[a.length >> 1]
  return { simMs: +med(sim).toFixed(2), drawMs: +med(drw).toFixed(1), rafMs: +med(iv).toFixed(1), rafWorst: +Math.max(...iv).toFixed(1), mode: g.mode, px: [LL.renderer.domElement.width, LL.renderer.domElement.height], calls: LL.renderer.info.render.calls, tris: LL.renderer.info.render.triangles }
})
console.log(JSON.stringify(r)); await b.close(); srv.kill()
