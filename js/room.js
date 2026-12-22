// 観察室（カメラが立っている側）。ガラス越しに被験者を見る管制の部屋。
// 決まり: 人物と通路（レーザーが来る所）をどのカメラからも隠さない（tools/room-probe.mjs で数える）。
// 物は低く（床から 0.6m 以下）か、天井に寄せる。光は通路の人物に掛からない範囲だけ。
import * as THREE from 'three'

const tex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
}
// 決まった並びの乱数（毎回同じ見た目）
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

export function buildRoom(scene, { CW, CH, Z0, Z1, OX }) {
  const blockers = [], lights = [], add = (m, name, block = true) => { m.name = name; scene.add(m); if (block) blockers.push(m); return m }
  const std = (o) => new THREE.MeshStandardMaterial(o)
  const ZL = Z1 - Z0, ZC = (Z0 + Z1) / 2, X0 = CW, XC = CW + OX / 2

  // ---- 床: 帯電防止のゴムタイル（0.6m 角・1枚ずつ少し色が違う）＋擦れ
  {
    const t = tex(512, 512, (x, w, h) => {
      const n = 4, s = w / n
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 40 + Math.floor(rnd() * 7); x.fillStyle = `rgb(${v},${v + 3},${v + 7})`; x.fillRect(i * s, j * s, s, s) }
      x.fillStyle = 'rgba(255,255,255,0.025)'; for (let k = 0; k < 900; k++) x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1)
      x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 2
      for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, h); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(w, i * s); x.stroke() }
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(OX / 2.4, ZL / 2.4)
    const f = add(new THREE.Mesh(new THREE.PlaneGeometry(OX, ZL), std({ map: t, roughness: 0.82, metalness: 0.05 })), 'obsFloor', false)
    f.rotation.x = -Math.PI / 2; f.position.set(XC, 0.0005, ZC); f.receiveShadow = true
    // ガラスの手前の立入線（黄と黒の斜め縞）
    const ht = tex(256, 32, (x, w, h) => { x.fillStyle = '#e8b81f'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1d21'; for (let i = -2; i < 18; i++) { x.beginPath(); x.moveTo(i * 16, h); x.lineTo(i * 16 + 8, h); x.lineTo(i * 16 + 8 + h, 0); x.lineTo(i * 16 + h, 0); x.fill() } })
    ht.wrapS = THREE.RepeatWrapping; ht.repeat.set(ZL / 0.5, 1)
    const hz = add(new THREE.Mesh(new THREE.PlaneGeometry(ZL, 0.07), std({ map: ht, roughness: 0.7 })), 'hazard', false)
    hz.rotation.set(-Math.PI / 2, 0, Math.PI / 2); hz.position.set(X0 + 0.42, 0.0015, ZC)
    // 床の記号（観察室 2）
    const st = tex(256, 128, (x, w, h) => { x.fillStyle = 'rgba(232,184,31,0.8)'; x.font = '900 86px Helvetica, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('OBS-2', w / 2, h / 2 + 4) })
    const sm = add(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), std({ map: st, transparent: true, roughness: 0.8, depthWrite: false })), 'stencil', false)
    sm.rotation.set(-Math.PI / 2, 0, Math.PI / 2); sm.position.set(X0 + 0.85, 0.002, 0.6)
  }

  // ---- ガラス: 足元の枠・上下の光る縁・うっすら指紋と拭き跡（人物の前は薄く）
  {
    const alu = std({ color: 0x8d949c, roughness: 0.35, metalness: 0.8 })
    add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, ZL), alu), 'sill', false).position.set(X0 + 0.04, 0.035, ZC)
    const edge = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35 })
    add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, ZL), edge), 'glassEdgeLo', false).position.set(X0 + 0.004, 0.075, ZC)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, ZL), edge), 'glassEdgeHi', false).position.set(X0 + 0.004, CH - 0.16, ZC)
    const gt = tex(1024, 256, (x, w, h) => {
      x.clearRect(0, 0, w, h)
      // 拭き跡の弧（下の方に多い）
      for (let k = 0; k < 26; k++) { const cx = rnd() * w, cy = h * (0.55 + rnd() * 0.5), r = 30 + rnd() * 70; x.strokeStyle = `rgba(255,255,255,${0.05 + rnd() * 0.08})`; x.lineWidth = 2 + rnd() * 5; x.beginPath(); x.arc(cx, cy, r, Math.PI * (1.1 + rnd() * 0.3), Math.PI * (1.6 + rnd() * 0.3)); x.stroke() }
      // 手の跡（腰の高さ）
      for (let k = 0; k < 9; k++) { const cx = rnd() * w, cy = h * (0.5 + rnd() * 0.15); x.fillStyle = 'rgba(255,255,255,0.07)'; x.beginPath(); x.ellipse(cx, cy, 9, 12, 0, 0, Math.PI * 2); x.fill(); for (let f = 0; f < 4; f++) { x.beginPath(); x.ellipse(cx - 9 + f * 6, cy - 17 - (f === 1 || f === 2 ? 4 : 0), 2.6, 5, 0, 0, Math.PI * 2); x.fill() } }
      // 斜めの映り込みの帯
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0.0, 'rgba(255,255,255,0)'); g.addColorStop(0.47, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(200,230,255,0.06)'); g.addColorStop(0.53, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h)
    })
    gt.wrapS = THREE.RepeatWrapping; gt.repeat.set(ZL / 6, 1)
    const g = add(new THREE.Mesh(new THREE.PlaneGeometry(ZL, CH - 0.2), new THREE.MeshBasicMaterial({ map: gt, transparent: true, opacity: 0.55, depthWrite: false })), 'glassSmudge', false)
    g.rotation.y = -Math.PI / 2; g.position.set(X0 + 0.006, (CH - 0.2) / 2 + 0.08, ZC); g.renderOrder = 3
  }

  // ---- 管制の机（カメラの左手前）。画面は被験者のほうではなくカメラ側を向く＝観察者の画面をのぞく形
  const screens = []
  {
    const body = std({ color: 0x2a2f37, roughness: 0.55, metalness: 0.35 }), topM = std({ color: 0x3c424b, roughness: 0.4, metalness: 0.2 })
    const led = new THREE.MeshBasicMaterial({ color: 0x3fd0ff })
    // 傾いた操作卓（高さ 0.7m まで。ガラス側が高く、面はカメラ側と上を向く）。画面は面に埋め込む
    const TILT = 0.38, DX = 2.55, DZ = -1.5, LEN = 1.7
    add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, LEN), body), 'desk').position.set(DX, 0.24, DZ)
    const top = new THREE.Group(); top.name = 'deskTop'; top.position.set(DX, 0.55, DZ); top.rotation.z = TILT; scene.add(top); blockers.push(top)
    top.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, LEN + 0.04), topM))
    const ledM = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, LEN), led); ledM.position.set(0.342, 0, 0); top.add(ledM)
    const keys = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.44), std({ color: 0x15181c, roughness: 0.6 })); keys.position.set(0.2, 0.036, 0.25); top.add(keys)
    const screen = (z, draw) => {
      const t = tex(256, 160, draw), s = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }))
      s.rotation.set(-Math.PI / 2, 0, Math.PI); s.position.set(-0.09, 0.0315, z); top.add(s); screens.push({ tex: t, ctx: t.image.getContext('2d') })
    }
    // 画面1: 被験者の重心と足の位置（生きたデータ）／画面2: レーザーの装置（待機）
    screen(0.42, (x, w, h) => { x.fillStyle = '#06121a'; x.fillRect(0, 0, w, h) })
    screen(-0.16, (x, w, h) => {
      x.fillStyle = '#140a08'; x.fillRect(0, 0, w, h); x.font = '700 15px Menlo, monospace'; x.fillStyle = '#ff6a4d'; x.fillText('LASER ARRAY', 14, 26)
      x.fillStyle = '#7a3a30'; x.fillText('STANDBY', 14, 46)
      for (let i = 0; i < 8; i++) { x.fillStyle = i < 2 ? '#ff6a4d' : '#3a1d18'; x.fillRect(14 + i * 28, 70, 20, 64) }
      x.fillStyle = '#7a3a30'; x.font = '600 11px Menlo, monospace'; x.fillText('CH 01-08', 14, 152)
    })
    // 椅子（背は低め）
    const chair = std({ color: 0x1d2025, roughness: 0.7 })
    add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.44), chair), 'chairSeat').position.set(3.3, 0.46, -1.65)
    add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.42), chair), 'chairBack').position.set(3.55, 0.68, -1.65)
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), std({ color: 0x7d838b, metalness: 0.8, roughness: 0.3 })), 'chairPole').position.set(3.3, 0.23, -1.65)
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 5), chair), 'chairBase').position.set(3.3, 0.04, -1.65)
    // 画面の光（机のまわりだけ。人物まで届かない距離）
    // 画面の青い照り返し（卓のまわりだけ）
    const pl = new THREE.PointLight(0x5ec8ff, 0.7, 1.4, 2); pl.position.set(2.95, 0.9, -1.3); scene.add(pl); lights.push(pl)
  }

  // ---- 左奥: 機材のケース（低い）
  {
    const caseM = std({ color: 0x3a4048, roughness: 0.55, metalness: 0.25 }), trim = std({ color: 0x9aa0a7, roughness: 0.3, metalness: 0.8 })
    const lab = tex(128, 64, (x, w, h) => { x.fillStyle = '#e8b81f'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1d21'; x.font = '900 24px Helvetica, Arial, sans-serif'; x.fillText('CAL-KIT', 9, 40) })
    // 機材ケース: 角に金具・縁の帯・カメラ側（-Z）にラベル
    const box = (x, y, z, sx, sy, sz, r, label) => {
      const g = new THREE.Group(); g.name = 'case'; g.position.set(x, y, z); g.rotation.y = r; scene.add(g); blockers.push(g)
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), caseM); m.position.y = sy / 2; g.add(m)
      for (const yy of [0.012, sy - 0.012]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.012, 0.022, sz + 0.012), trim); b.position.y = yy; g.add(b) }
      if (label) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), std({ map: lab, roughness: 0.6 })); l.position.set(0, sy * 0.55, -sz / 2 - 0.007); l.rotation.y = Math.PI; g.add(l) }
    }
    box(1.95, 0, 2.6, 0.55, 0.38, 0.8, 0.12, true); box(1.98, 0.38, 2.55, 0.45, 0.2, 0.6, 0.05, false)
    box(1.9, 0, 3.6, 0.45, 0.3, 0.5, -0.2, true)
  }

  // ---- 天井: 埋め込みの暖色の小さな照明・配線の棚・回転灯（Phase 4 で点滅に使う）
  const beacons = []
  const redWash = new THREE.HemisphereLight(0xff3020, 0x400806, 0); scene.add(redWash); lights.push(redWash)
  {
    const CY = CH + 0.3
    // 吸音の天井板（0.6m 角・小さな穴）。光の当たらない面なので少し自分で明るく
    const ct = tex(256, 256, (x, w, h) => {
      x.fillStyle = '#4a5058'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,0.28)'
      for (let i = 0; i < 700; i++) x.fillRect(rnd() * w, rnd() * h, 2, 2)
      x.strokeStyle = '#23272d'; x.lineWidth = 6; x.strokeRect(0, 0, w, h)
    })
    ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.repeat.set(OX / 0.6, ZL / 0.6)
    const cm = add(new THREE.Mesh(new THREE.PlaneGeometry(OX, ZL), std({ map: ct, roughness: 0.95, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.32 })), 'obsCeil', false)
    cm.rotation.x = Math.PI / 2; cm.position.set(XC, CY - 0.002, ZC)
    // 暖色の弱い明かり（観察室だけ。人物には届かない距離）
    for (const [x, z, d] of [[X0 + 1.6, 2.8, 2.6], [X0 + 1.9, -1.2, 2.0]]) { const l = new THREE.PointLight(0xffc98a, 3.2, d, 2); l.position.set(x, CY - 0.25, z); scene.add(l); lights.push(l) }
    const dl = new THREE.MeshBasicMaterial({ color: 0xffd9a8 })
    for (let z = Z0 + 1.2; z < Z1; z += 2.6) for (const x of [X0 + 0.75, X0 + 1.7, X0 + 4.2]) {
      const d = add(new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), dl), 'downlight', false); d.rotation.x = Math.PI / 2; d.position.set(x, CY - 0.003, z)
    }
    const trayM = std({ color: 0x555c65, roughness: 0.5, metalness: 0.6 })
    add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, ZL), trayM), 'tray').position.set(X0 + 0.9, CY - 0.2, ZC)
    const cab = std({ color: 0x1e2226, roughness: 0.8 })
    for (const [dx, c] of [[-0.08, null], [0, 0x8a2a22], [0.08, 0x23405e]]) {
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, ZL, 6), c ? std({ color: c, roughness: 0.7 }) : cab), 'cable')
      m.rotation.x = Math.PI / 2; m.position.set(X0 + 0.9 + dx, CY - 0.15, ZC)
    }
    // 回転灯: 赤い半球の中で反射板の光の筋が回る。手前の1つは赤いスポットライトで通路の壁をなめる
      const beamTex = tex(64, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,60,40,0.9)'); g.addColorStop(1, 'rgba(255,60,40,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h) })
    for (const [z, spot] of [[-1.2, true], [6.5, false]]) {
      const bx = X0 + 0.5, by = CY - 0.06
      const base = add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.05, 16), std({ color: 0x2b2f36, roughness: 0.5 })), 'beaconBase'); base.position.set(bx, CY - 0.025, z)
      const mat = std({ color: 0x5a1410, emissive: 0xff2a1a, emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.9 })
      const dome = add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat), 'beacon'); dome.rotation.x = Math.PI; dome.position.set(bx, by, z)
      // 回る光の筋（加算の板を十字に。見た目だけで何も隠さない）
      const rot = new THREE.Group(); rot.position.set(bx, by - 0.03, z); scene.add(rot)
      const bm = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
      for (const ry of [0, Math.PI / 2]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.7), bm); q.rotation.set(0, ry, -Math.PI / 2); q.position.x = 0.35; q.name = 'beam'; const h = new THREE.Group(); h.add(q); h.rotation.x = ry; rot.add(h) }
      let sl = null
      if (spot) {
        sl = new THREE.SpotLight(0xff2a1a, 0, 12, 0.5, 0.6, 1); sl.position.set(bx, by - 0.04, z); scene.add(sl, sl.target); lights.push(sl)
      }
      beacons.push({ mat, rot, bm, sl, z })
    }
  }

  // ---- 毎フレーム: 生きた画面（8回/秒）
  let acc = 0, age = 0, lostT = 0, alarm = 0, hold = 0, ang = 0, forced = null
  const live = screens[0]
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  // 警報: 倒れている間（転ぶ・横たわる・起き上がる途中）と、重心が足元から外れて 0.3 秒たった時。収まってから 1.2 秒は回し続ける
  function beaconStep(dt, body) {
    const st = body && body.state, lost = body && (body.comMargin ?? 0) < 0
    age += dt; lostT = lost && age > 1 ? lostT + dt : 0 // 読み込み直後の姿勢の落ち着きでは鳴らさない
    if (st === 'fall' || st === 'down' || st === 'rise' || lostT > 0.3) hold = 1.2; else hold = Math.max(0, hold - dt)
    const on = forced ?? hold > 0
    alarm += ((on ? 1 : 0) - alarm) * Math.min(1, dt * 6) // 点く・消えるはなめらかに
    ang += dt * Math.PI * 2 * 1.1 // 1.1 回転/秒（点滅は3回/秒未満）
    redWash.intensity = alarm * (still ? 0.35 : 0.15 + 0.45 * Math.max(0, Math.cos(ang)) ** 2) // 回るたびに部屋が赤く脈打つ
    for (const b of beacons) {
      const sweep = still ? 0.6 : Math.max(0, Math.cos(ang + b.z)) ** 3 // 筋がこちらを向いた時だけ強く
      b.mat.emissiveIntensity = 0.25 + alarm * (still ? 1.6 : 0.9 + 1.6 * sweep)
      b.rot.rotation.y = still ? 0 : ang + b.z; b.bm.opacity = alarm * 0.55
      if (b.sl) {
        b.sl.intensity = alarm * (still ? 25 : 70)
        const a = still ? Math.PI : ang + b.z
        b.sl.target.position.set(b.sl.position.x + Math.cos(a) * 3, 0.6, b.sl.position.z - Math.sin(a) * 3)
      }
    }
  }
  function update(dt, body) {
    dt = Math.max(0, dt) // 最初のコマは rAF の時刻が読み込み時の時刻より前でマイナスになる
    beaconStep(dt, body)
    acc += dt; if (acc < 0.125 || !body) return; acc = 0
    const x = live.ctx, w = 256, h = 160
    x.fillStyle = '#06121a'; x.fillRect(0, 0, w, h)
    x.font = '700 13px Menlo, monospace'; x.fillStyle = '#5ec8ff'; x.fillText('SUBJECT 07', 12, 20)
    const m = body.comMargin ?? 0, bad = m < 0
    x.fillStyle = bad ? '#ff6a4d' : '#7fe3a0'; x.fillText(`BAL ${bad ? 'LOST' : 'OK'}`, 170, 20)
    // 上から見た支持面と重心（体の真上から。1m=110px）
    const S = 110, cx = w / 2, cy = 92
    x.strokeStyle = 'rgba(94,200,255,0.18)'; x.lineWidth = 1
    for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(cx + i * S * 0.25, 30); x.lineTo(cx + i * S * 0.25, 150); x.stroke() }
    const sp = body.support || []
    if (sp.length) { x.beginPath(); sp.forEach((p, i) => { const px = cx - p[0] * S, py = cy - p[1] * S; i ? x.lineTo(px, py) : x.moveTo(px, py) }); x.closePath(); x.fillStyle = 'rgba(127,227,160,0.16)'; x.fill(); x.strokeStyle = '#7fe3a0'; x.stroke() }
    if (body.com) { x.fillStyle = bad ? '#ff6a4d' : '#ffffff'; x.beginPath(); x.arc(cx - body.com.x * S, cy - body.com.z * S, 4, 0, Math.PI * 2); x.fill() }
    x.font = '600 11px Menlo, monospace'; x.fillStyle = '#3d7d99'; x.fillText(`COM ${(m * 100).toFixed(1)}cm`, 12, 152)
    live.tex.needsUpdate = true
  }
  return { blockers, beacons, lights, update, setAlarm(v) { forced = v }, get alarm() { return alarm }, get dbg() { return { hold, lostT, forced, age } } }
}

// 走行用の研究棟。12m ごとに同じ継ぎ目に戻す。距離が伸びてもメッシュは増えない。
export function buildCorridor(scene, CW) {
  const root = new THREE.Group()
  root.name = 'corridor'
  scene.add(root)
  const length = 108, height = 4.6, period = 12
  function surface(map, w, h, x, y, rx, ry, brightness) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    const material = new THREE.MeshStandardMaterial({
      map, roughness: .52, metalness: .26, emissiveMap: map, emissive: 0xffffff,
      emissiveIntensity: brightness,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w,h), material)
    plane.rotation.set(rx, ry, 0)
    plane.position.set(x, y, 12)
    plane.receiveShadow = true
    root.add(plane)
  }
  const floor = tex(512,1024,(c,w,h) => {
    c.fillStyle = '#101e2b'
    c.fillRect(0,0,w,h)
    for (let j=0; j<4; j++) {
      const y=j*256
      const g=c.createLinearGradient(0,0,w,0)
      for (const [t,color] of [[0,'#1c3140'],[.16,'#597284'],[.5,'#3c5064'],[.84,'#597284'],[1,'#1c3140']]) g.addColorStop(t,color)
      c.fillStyle=g
      c.fillRect(3,y+3,506,251)
      c.fillStyle='#91a8b6'
      c.fillRect(3,y+3,506,2)
      for (const s of [0,1]) {
        c.save()
        if (s) { c.translate(w,0); c.scale(-1,1) }
        c.fillStyle='#0f2333'
        c.fillRect(20,y,41,256)
        c.fillRect(95,y,3,256)
        c.fillStyle='#69ecff'
        c.fillRect(35,y,7,222)
        c.fillStyle='#d7ebee'
        for(let k=0;k<4;k++) c.fillRect(70,y+28+k*13,13,5)
        c.restore()
      }
    }
    for(const y of [300,355]) {
      c.beginPath()
      c.moveTo(184,y); c.lineTo(256,y+39); c.lineTo(328,y)
      c.strokeStyle='#95c1cd'; c.lineWidth=13; c.stroke()
    }
  })
  floor.repeat.y=length/4
  surface(floor,CW*2,length,0,0,-Math.PI/2,0,.17)

  const wall = tex(2048,1024,(c,w,h) => {
    c.fillStyle='#0e1b29'
    c.fillRect(0,0,w,h)
    for(let j=0;j<8;j++) {
      const x=256*j
      c.fillStyle='#52697a'; c.fillRect(x+4,5,248,1000)
      c.fillStyle='#8da4b0'; c.fillRect(x+7,8,242,920)
      c.fillStyle='#365266'; c.fillRect(x+7,842,242,86)
      c.fillStyle='#162c40'; c.fillRect(x+25,870,206,30)
      for(let i=0;i<14;i++) {
        c.fillStyle='#566978'; c.fillRect(x+29+14*i,872,6,26)
      }
      c.fillStyle='#86faff'; c.fillRect(x+7,965,240,8)
      c.fillStyle='#132636'; c.fillRect(x,48,256,394)
      c.fillStyle='#203d50'; c.fillRect(x+6,68,244,330)
      for(let i=0;i<3;i++){
        c.fillStyle='#071524'; c.fillRect(x+22+i*80,93,42,263)
        c.fillStyle='#5f7987'; c.fillRect(x+32+i*80,93,10,263)
      }
    }
    // 観察窓、奥に見える冷却タンクと計器
    for (const x of [20,1044]) {
      c.fillStyle='#0a1b28'; c.fillRect(x,474,706,347)
      const g=c.createLinearGradient(0,490,0,804)
      g.addColorStop(0,'#315a6d'); g.addColorStop(.35,'#132637'); g.addColorStop(1,'#0e1828')
      c.fillStyle=g; c.fillRect(x+12,486,682,322)
      for(let j=0;j<5;j++){
        const a=x+40+j*135
        const tube=c.createLinearGradient(a,0,a+93,0)
        tube.addColorStop(0,'#143340'); tube.addColorStop(.28,'#5495a4'); tube.addColorStop(1,'#0c2233')
        c.fillStyle=tube; c.fillRect(a,540,93,248)
        c.fillStyle='#070e1c'; c.fillRect(a,554,93,28); c.fillRect(a,725,93,50)
        c.fillStyle='#74efff'; c.fillRect(a+14,555,65,5)
        c.fillStyle='#ffbe54'; c.fillRect(a+12,737,8,7)
      }
      c.fillStyle='#bffaff19'
      c.beginPath(); c.moveTo(x+224,486); c.lineTo(x+388,486); c.lineTo(x+222,808); c.lineTo(x+58,808); c.fill()
      for (const dx of [213,485]) { c.fillStyle='#0f1e2a'; c.fillRect(x+dx,474,16,347) }
      c.fillStyle='#244155'; c.fillRect(x+770,470,208,343)
      c.fillStyle='#e6a13a'; c.fillRect(x+770,478,208,18)
      c.fillStyle='#172b3a'; c.fillRect(x+801,556,143,108)
      c.fillStyle='#96edf9'; c.fillRect(x+816,572,46,11)
      for(let i=0;i<8;i++) c.fillRect(x+818+i*14,639-i%3*6,8,10+i%3*6)
    }
  })
  wall.repeat.x=length/period
  for(const s of [-1,1]) surface(wall,length,height,s*CW,height/2,0,-s*Math.PI/2,.36)
  const ceiling = tex(256,512,(c,w,h)=>{
    c.fillStyle='#152c3c'; c.fillRect(0,0,w,h)
    c.fillStyle='#435768'; c.fillRect(6,6,w-12,h-12)
    c.fillStyle='#c1f8ff'; c.fillRect(88,64,80,384)
  })
  ceiling.repeat.y=length/3
  surface(ceiling,CW*2,length,0,height,Math.PI/2,0,1)
  // 同じ部材はまとめて描く。壁面の継ぎ目と照明が距離の目印。
  function fittings(color, placements) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({color,toneMapped:false}),placements.length)
    const mat=new THREE.Matrix4()
    placements.forEach(([x,y,z,w,h,d],i)=>m.setMatrixAt(i,mat.makeScale(w,h,d).setPosition(x,y,z)))
    root.add(m)
  }
  const ribs=[], lights=[], trims=[]
  for(let z=-42;z<66;z+=3) for(const s of [-1,1]) {
    ribs.push([s*CW,2.24,z,.105,4.48,.17],[s*CW,2.65,z+1.5,.12,.28,3])
    lights.push([s*(CW-.07),2.64,z+1.5,.022,.07,2.4],[s*(CW-.057),1.48,z,.012,1.72,.065])
    trims.push([s*(CW-.06),.39,z,.013,.22,.09])
  }
  fittings(0x162531,ribs)
  fittings(0x93edff,lights)
  fittings(0xffb54c,trims)
  return {root, scroll(distance) { root.position.z = -(distance % period) }}
}
