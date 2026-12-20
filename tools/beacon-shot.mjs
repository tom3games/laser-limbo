// node tools/beacon-shot.mjs : 回転灯が回っている所を 3 コマ撮る（PC とスマホ幅）。転ばせて自然に点くかも確かめる
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8877
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const [w, h, tag] of [[1280, 800, 'pc'], [390, 844, 'sp']]) {
  const p = await (await br.newContext({ viewport: { width: w, height: h } })).newPage(); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${PORT}/?lang=ja&shot=1`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
  // 立っているだけなら点かない
  const idle = await p.evaluate(async () => { LL.pause(); await new Promise(r => setTimeout(r, 1500)); return LL.room.alarm })
  // 胸を強く押して転ばせる → 点くか
  // 検査と同じ転ばせ方: 頭を後ろ下へ引き続け、転び始めたら離す → 横たわる。その後は実時間で回して回転灯を見る
  const fell = await p.evaluate(async () => {
    const b = LL.body, V = LL.THREE.Vector3; LL.pause()
    b.grab('head'); b.drag('head', b.wp[LL.N.head].clone().add(new V(0, -1.0, 1.4)))
    for (let i = 0; i < 240 && b.state !== 'down'; i++) { LL.step(1); if (b.state === 'fall' && b.tasks.get('head')) b.release('head') }
    LL.pause(false); const t0 = performance.now(); let maxA = 0
    while (performance.now() - t0 < 1500) { await new Promise(r => requestAnimationFrame(r)); maxA = Math.max(maxA, LL.room.alarm) }
    return { state: b.state, maxA: +maxA.toFixed(2) }
  })
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(150); await p.screenshot({ path: `${ROOT}shots/beacon-${tag}-${i}.png` }) }
  // 起き上がって 1.2 秒すぎたら消える
  const after = await p.evaluate(async () => { LL.body.getUp(); await new Promise(r => setTimeout(r, 8000)); return { state: LL.body.state, alarm: +LL.room.alarm.toFixed(2), marginCm: +(LL.body.comMargin * 100).toFixed(1), dbg: LL.room.dbg } })
  console.log(tag, '起き上がり後', JSON.stringify(after), '立っているだけ', idle.toFixed(2), '転ばせた後', JSON.stringify(fell), 'errors', errs.length, errs.slice(0, 2).join(' | '))
}
await br.close(); srv.kill()
