import '../mute-auto.mjs'
// webkit で頭の丸を本物のマウスで掴めるかだけ見る（読み込み画面が指を受け止めていた件の確認）。node tools/_wk.mjs
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { webkit } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8885
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const b = await webkit.launch(MUTE_LAUNCH)
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' }); await muteContext(ctx)
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => errs.push(m.type() + ' ' + m.text()))
await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady)
await p.evaluate(() => { LL.pause(true); LL.game.startPractice(); LL.setCam('frontOblique') })
const s0 = await p.evaluate(() => LL.handleXY('head'))
const top = await p.evaluate(s => { const e = document.elementFromPoint(s.x, s.y); return e && (e.id || e.tagName + '.' + e.className) }, s0)
await p.mouse.move(s0.x, s0.y); await p.mouse.down(); await p.mouse.move(s0.x + 20, s0.y + 10)
console.log(JSON.stringify({ s0, top, input: await p.evaluate(() => LL.inputOn), ptrs: await p.evaluate(() => [...LL.ptrs.values()].map(q => q.id)), errs: errs.slice(0, 5) }))
await b.close(); srv.kill()
