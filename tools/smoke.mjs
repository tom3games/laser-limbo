import '../mute-auto.mjs'
// node tools/smoke.mjs [w h] : タイトル→遊び方→開始→最初のレーザーまでを撮る（目で見る用）
import { MUTE_LAUNCH, muteContext } from '../mute.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8877
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const W = +(process.argv[2] || 390), H = +(process.argv[3] || 844)
const b = await chromium.launch({ ...MUTE_LAUNCH, args: [...(MUTE_LAUNCH.args || []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true, locale: 'ja-JP' }); await muteContext(ctx)
const p = await ctx.newPage(); const errs = []
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
await p.goto(`http://localhost:${PORT}/?lang=${process.env.LANG2 || 'ja'}&shot=1`); await p.waitForFunction(() => window.__llReady)
await p.waitForTimeout(600); await p.screenshot({ path: ROOT + 'shots/g-title.png' })
await p.click('#bStart'); await p.waitForTimeout(200); await p.screenshot({ path: ROOT + 'shots/g-how1.png' })
await p.click('#bHowNext'); await p.click('#bHowNext'); await p.screenshot({ path: ROOT + 'shots/g-how3.png' })
await p.click('#bHowNext')
await p.evaluate(() => { LL.pause(true); LL.step(60 * 4.2) }); await p.screenshot({ path: ROOT + 'shots/g-warn.png' })
await p.evaluate(() => { LL.step(60 * 2.6) }); await p.screenshot({ path: ROOT + 'shots/g-move.png' })
const st = await p.evaluate(() => ({ mode: LL.game.mode, lasers: LL.game.G.lasers.map(L => [L.phase, +L.z.toFixed(2)]), dodged: LL.game.G.dodged, hit: LL.game.G.hit }))
await p.evaluate(() => { LL.step(60 * 3) }); await p.screenshot({ path: ROOT + 'shots/g-after.png' })
const st2 = await p.evaluate(() => ({ mode: LL.game.mode, dodged: LL.game.G.dodged, hit: LL.game.G.hit && LL.game.G.hit.part }))
await p.evaluate(() => { LL.step(60 * 2.5) }); await p.screenshot({ path: ROOT + 'shots/g-result.png' })
console.log(JSON.stringify({ st, st2, mode: await p.evaluate(() => LL.game.mode), img: await p.evaluate(() => { const i = document.querySelector('#rShot'), r = i.getBoundingClientRect(); return [i.hidden, (i.src || '').length, i.naturalWidth, i.naturalHeight, Math.round(r.width), Math.round(r.height), LL.game.G.shot.length] }), errs }))
await b.close(); srv.kill()
