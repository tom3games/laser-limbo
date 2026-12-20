// node tools/room-perf.mjs : 実 GPU で 1 フレームの描画時間（観察室の明かり あり／なし）
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8876
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const br = await chromium.launch({ headless: false, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--window-position=3000,3000'] })
for (const [w, h, dpr] of [[390, 844, 3], [1280, 800, 2]]) {
  const p = await (await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })).newPage()
  await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
  const r = await p.evaluate(async () => {
    const gl = document.querySelector('#c').getContext('webgl2')
    const m = async () => { LL.pause(); const ts = []; for (let i = 0; i < 90; i++) { const t = performance.now(); LL.step(1); gl.finish(); ts.push(performance.now() - t); await new Promise(r => requestAnimationFrame(r)) } ts.sort((a, b) => a - b); return ts[45].toFixed(2) }
    LL.room.setAlarm(true); await new Promise(r => setTimeout(r, 600)); const on = await m(); LL.room.setAlarm(null); LL.room.lights.forEach(l => l.visible = false); const off = await m(); LL.room.lights.forEach(l => l.visible = true)
    return { on, off }
  })
  console.log(`${w}x${h}@${dpr}`, '明かりあり', r.on, 'ms / なし', r.off, 'ms')
}
await br.close(); srv.kill()
