// node tools/room-zoom.mjs : 観察室の隅を 2 倍で切り出して見る（斜め前・PC）
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8875
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const p = await (await br.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage()
await p.goto(`http://localhost:${PORT}/?lang=ja&shot=1`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
await p.evaluate(() => { LL.pause(); LL.step(30) }); await p.waitForTimeout(300)
await p.screenshot({ path: `${ROOT}shots/room-bl.png`, clip: { x: 0, y: 380, width: 520, height: 420 } })
await p.screenshot({ path: `${ROOT}shots/room-tl.png`, clip: { x: 0, y: 0, width: 640, height: 300 } })
await br.close(); srv.kill()
