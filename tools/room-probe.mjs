// node tools/room-probe.mjs : 各カメラ・各画面幅のカメラ位置と、観察室の物が人物・通路の奥を隠していないかを数える
import '../mute-auto.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
const ROOT = new URL('..', import.meta.url).pathname, PORT = +(process.env.PORT || 8878)
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) } })
await new Promise(r => setTimeout(r, 400))
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let bad = 0
for (const [w, h] of [[390, 844], [375, 553], [1280, 800], [1920, 1080]]) {
  const p = await (await br.newContext({ viewport: { width: w, height: h } })).newPage(); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:${PORT}/?lang=ja`); await p.waitForFunction(() => window.__llReady, null, { timeout: 30000 })
  const r = await p.evaluate(() => {
    const out = []
    for (const k of Object.keys(LL.CAMS)) {
      LL.setCam(k); const c = LL.camera.position, V = LL.THREE.Vector3, ray = new LL.THREE.Raycaster()
      const room = LL.room ? LL.room.blockers : []
      // 人物が動ける箱の点・通路の中央の奥（レーザーが来る方 +Z と後ろ -Z）
      const pts = []; for (const x of [-0.9, 0, 0.9]) for (const y of [0.05, 0.6, 1.2, 1.8, 2.2]) for (const z of [-0.6, 0, 0.6]) pts.push(new V(x, y, z))
      for (let z = -8; z <= 17; z += 1) for (const x of [-0.9, 0, 0.9]) for (const y of [0.1, 0.3, 1.2, 2.1]) pts.push(new V(x, y, z))
      let hid = 0, vis = 0, names = new Set()
      for (const q of pts) {
        const v = q.clone().project(LL.camera); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) continue
        vis++; const d = q.clone().sub(c), L = d.length(); ray.set(c, d.normalize()); ray.far = L - 0.02
        const hit = ray.intersectObjects(room, true)[0]; if (hit) { hid++; { let o = hit.object; while (o && !o.name) o = o.parent; names.add((o && o.name || '?') + '@' + q.toArray().map(v => v.toFixed(1)).join('/')) } }
      }
      out.push(`${k} cam(${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}) 見える点${vis} 隠れ${hid} ${[...names].join(',')}`)
    }
    return out
  })
  for (const s of r) { console.log(w + 'x' + h, s); if (!/隠れ0/.test(s)) bad++ }
  if (errs.length) { console.log('errors', errs.slice(0, 3)); bad++ }
}
await br.close(); srv.kill(); console.log(bad ? `NG ${bad}` : 'OK'); process.exit(bad ? 1 : 0)
