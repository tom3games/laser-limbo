// 掃引検査の本体（node と ブラウザの両方から使う。依存は引数で受け取る）: 8方向へ頭・胸を 1.2m 引いて転ぶ→横たわる→起き上がるまで、全コマで測る
// 跳ね: 横たわってから 0.3 秒より後に胸が1コマで上がった最大（bounceMm）。倒れた直後 0.3 秒の間は体が床へ収まる動き（settleMm）として分けて出す
// 骨盤の移動は「立っている間（standCm）」と「転ぶ・横たわる・起き上がる間（fallCm）」に分けて出す（転ぶ時は落ちる速さの分だけ速く動いてよい）
// 目安（PLAN.md「Phase 3 の掃引検査」）: minY ≥ -5mm・standCm < 3・fallCm < 12・bounceMm < 5・settleMm < 25・slipMm < 2・NaN 0・全部起き上がる
export function sweep({ Body, N, NODES, V }) {
  const dt = 1 / 60
  const out = []
  for (const part of ['head', 'chest']) for (let a = 0; a < 8; a++) {
    const b = new Body(), ang = a * Math.PI / 4, nd = part === 'head' ? N.head : N.chest
    const d = new V(Math.sin(ang) * 1.2, -0.6, Math.cos(ang) * 1.2); b.grab(part); b.drag(part, b.wp[nd].clone().add(d))
    let worst = 0, wn = '', maxStand = 0, maxOther = 0, prev = b.T.clone(), fell = false, stood = false, bounce = 0, prevY = 9, tDown = -1, slip = 0, settle = 0, bAt = -1
    for (let i = 0; i < 600; i++) {
      if (b.state !== 'stand' && b.tasks.get(part)) b.release(part)
      if (i === 300) b.getUp()
      const s0 = b.state, A0 = b.feet.map(f => f.planted ? f.A.clone() : null)
      b.step(dt)
      if (b.state === 'fall' || b.state === 'down') fell = true
      if (fell && i > 300 && b.state === 'stand') stood = true
      if (tDown < 0 && b.state === 'down') tDown = i
      const m = b.measure(); if (m.minY < worst) { worst = m.minY; let mn = 9, nm = ''; for (let k = 0; k < b.n; k++) if (b.wp[k].y < mn) { mn = b.wp[k].y; nm = NODES[k].name } wn = i + ':' + b.state + ':' + nm }
      const dT = b.T.distanceTo(prev); if (s0 === 'stand' && b.state === 'stand') maxStand = Math.max(maxStand, dT); else maxOther = Math.max(maxOther, dT); prev.copy(b.T)
      // 軸足の滑り: 前のコマから同じ所に接地したままの足の、足首と接地点のずれ
      b.feet.forEach((f, k) => { if (f.planted && A0[k] && A0[k].distanceTo(f.A) < 1e-9) slip = Math.max(slip, b.wp[f.ankle].distanceTo(f.heel > 0 ? f.Aeff : f.A)) })
      const cy = b.wp[N.chest].y; if (tDown >= 0 && i < 300 && b.state === 'down') { if (i - tDown < 18) settle = Math.max(settle, cy - prevY); else if (cy - prevY > bounce) { bounce = cy - prevY; bAt = i } } prevY = cy
    }
    out.push({ part, deg: a * 45, fell, stood, steps: b.staggers, minYmm: +(worst * 1000).toFixed(1), at: wn, standCm: +(maxStand * 100).toFixed(2), fallCm: +(maxOther * 100).toFixed(2), bounceMm: +(bounce * 1000).toFixed(1), bAt, settleMm: +(settle * 1000).toFixed(1), slipMm: +(slip * 1000).toFixed(2), nan: b.nanCount, end: b.state })
  }
  const w = k => Math.max(...out.map(o => o[k]))
  return { out, worstMinYmm: Math.min(...out.map(o => o.minYmm)), standCm: w('standCm'), fallCm: w('fallCm'), bounceMm: w('bounceMm'), settleMm: w('settleMm'), slipMm: w('slipMm'), nan: w('nan'), notStood: out.filter(o => o.fell && !o.stood).length }
}
