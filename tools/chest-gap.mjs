// node tools/chest-gap.mjs : verify の「止めずに実時間で動かしても胸が指について動く」だけを chromium で（gap < 25px・kept > 0.6）
import './../mute-auto.mjs'
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8876
const server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } }); await new Promise(r => setTimeout(r, 500))
const b = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await b.newContext({ locale: 'ja-JP', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); await muteContext(ctx)
const p = await ctx.newPage(); await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
await p.evaluate(() => { LL.pause(true); LL.game.startPractice(); LL.setCam('frontOblique'); LL.body.reset(true); LL.step(1); LL.pause(false) })
const s0 = await p.evaluate(() => LL.handleXY('chest'))
await p.mouse.move(s0.x, s0.y); await p.mouse.down()
for (let k = 1; k <= 10; k++) { await p.mouse.move(s0.x - 5 * k, s0.y + 6 * k); await p.waitForTimeout(40) }
await p.waitForTimeout(500); const s1 = await p.evaluate(() => LL.handleXY('chest')); const info = await p.evaluate(() => ({ braces: LL.body.braces || 0, staggers: LL.body.staggers, T: LL.body.T.toArray().map(v => +v.toFixed(3)), e: +(LL.body.braceE || 0).toFixed(2), tgt: LL.body.tasks.get('chest')?.target.toArray().map(v => +v.toFixed(3)), chest: LL.body.wp[LL.N.chest].toArray().map(v => +v.toFixed(3)) }))
await p.mouse.up(); await p.waitForTimeout(700); const s2 = await p.evaluate(() => LL.handleXY('chest'))
const gap = Math.hypot(s1.x - (s0.x - 50), s1.y - (s0.y + 60)), kept = Math.hypot(s2.x - s0.x, s2.y - s0.y) / Math.hypot(s1.x - s0.x, s1.y - s0.y)
console.log('gap', gap.toFixed(1), 'kept', kept.toFixed(2), JSON.stringify(info))
await b.close(); server.kill()
