import '../mute-auto.mjs'
// node tools/camprobe.mjs : カメラ案ごとに、通路の奥（レーザーが来る方）が画面のどこに見えるか
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8876
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await chromium.launch({ ...MUTE_LAUNCH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [W, H] of [[390, 844], [360, 640]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: H } }); await muteContext(ctx)
  const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady)
  const cands = JSON.parse(process.argv[2] || '{"frontOblique":{"az":38,"el":9},"a":{"az":18,"el":12},"b":{"az":12,"el":18},"c":{"az":22,"el":20}}')
  for (const [k, c] of Object.entries(cands)) {
    const r = await p.evaluate(([k, c]) => { LL.CAMS[k] = c; LL.setCam(k); const o = {}; for (const z of [1, 2, 4, 6, 8, 10]) { const s = LL.screenOf([0, 1.4, z]); const s2 = LL.screenOf([-1.05, 1.4, z]); const s3 = LL.screenOf([1.05, 1.4, z]); o[z] = [Math.round(s.x), Math.round(s.y), Math.round(s2.x), Math.round(s3.x)] } const hd = LL.handleXY('head'), ft = LL.handleXY('footR'); return { o, head: [Math.round(hd.x), Math.round(hd.y)], foot: Math.round(ft.y), fov: LL.camera.fov } }, [k, c])
    console.log(W + 'x' + H, k.padEnd(13), JSON.stringify(r))
  }
  await ctx.close()
}
await b.close(); srv.kill()
