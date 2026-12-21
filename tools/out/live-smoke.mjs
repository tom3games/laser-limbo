import { MUTE_LAUNCH, muteContext } from '../../mute.mjs'
import { chromium } from 'playwright'
const br = await chromium.launch({ ...MUTE_LAUNCH, args: [...MUTE_LAUNCH.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); await muteContext(ctx)
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message))
await p.goto('https://tom3games.com/play/laser-limbo/?lang=ja'); await p.waitForFunction(() => window.__llReady, null, { timeout: 60000 })
const r = await p.evaluate(() => { LL.pause(true); const g = LL.game, G = g.G; g.startRun(false); for (let i = 0; i < 60 * 12 && G.mode !== 'result'; i++) LL.sim(1); return { mode: G.mode, plans: G.stats.plans.length, first: G.stats.plans[0], hit: G.hit && G.hit.part, t: +G.t.toFixed(1) } })
console.log(JSON.stringify(r), 'errors', errs.length, errs[0] || ''); await br.close()
