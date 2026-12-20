// 한국어 문구（ゲームの処理に直接書かない）
const jo = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b) } // 받침で助詞を選ぶ
export default {
  title: 'LASER LIMBO | 레이저 회피 시뮬레이터',
  kicker: '레이저 회피 시뮬레이터',
  lead: ['몸을 잡고', ' 다가오는 레이저를 피해라'],
  start: '시작', practice: '연습 모드', testLaser: '레이저',
  hint: '몸을 드래그해서 움직여 보세요',
  hintSub: '가슴·허리·팔·다리, 몸 어디든 잡을 수 있어요',
  reset: '자세 리셋', depth: '앞뒤', depthOn: '앞뒤로 움직이기', cam: '시점',
  camNames: { play: '게임', front: '정면', frontOblique: '비스듬히 앞', backOblique: '비스듬히 뒤', side: '옆', high: '위에서' },
  parts: { head: '머리', chest: '가슴', hips: '허리', handR: '오른손', handL: '왼손', kneeR: '오른 무릎', kneeL: '왼 무릎', footR: '오른발', footL: '왼발' },
  hitParts: { head: '머리', chest: '가슴', hips: '허리', shoulderR: '오른쪽 어깨', shoulderL: '왼쪽 어깨', armR: '오른팔', armL: '왼팔', handR: '오른손', handL: '왼손', legR: '오른쪽 다리', legL: '왼쪽 다리', footR: '오른쪽 신발', footL: '왼쪽 신발' },
  limit: '더는 안 굽혀져요', balance: '균형이 무너질 것 같아요', stagger: '어이쿠', fell: '넘어졌다!', rise: '일어나기',
  paused: '일시정지', resume: '계속', toTitle: '타이틀로', retry: '다시 하기',
  dodged: '회피', time: '생존 시간', near: '아슬아슬', best: '최고', over: 'GAME OVER', clear: 'CLEAR', newBest: '최고 기록 갱신',
  go: '피해라!', lang: '한국어',
  bestLine: (d, t) => `최고 ${d}개 · ${t}`,
  hitLine: (hit, near, unstable) => near ? [`${jo(near, '은', '는')} 피했는데`, ` ${jo(hit, '이', '가')} 맞았습니다.`] : unstable ? ['균형을 잃어서', ` ${jo(hit, '이', '가')} 맞았습니다.`] : [`${jo(hit, '이', '가')} 맞았습니다.`],
  needLine: cm => `${cm}cm만 더 움직였으면 피했습니다.`,
  clearLine: n => [`레이저 ${n}개 전부 회피.`, ' 출구가 열렸다.'],
  share: (clear, n, line) => clear ? `LASER LIMBO에서 레이저 ${n}개를 전부 피했다.` : `LASER LIMBO에서 레이저 ${n}개를 피했다. ${line}`,
  how: [
    { h: '조작', items: [['drag', '몸을 잡아서 움직이기', '가슴·허리·팔·다리. 머리는 잡을 수 없어요'], ['chain', '몸은 이어져서 움직여요', '가슴을 당기면 등이 젖혀지고, 기울면 발로 버텨요']] },
    { h: '레이저', items: [['gate', '안쪽 문이 빛나면 온다', '벽의 빨간 선이 지나갈 높이와 위치'], ['hit', '몸 어디든 닿으면 끝', '바닥에서 오는 선도 있어요. 누우면 맞아요']] },
    { h: '곤란할 때', items: [['hold', '손을 떼도 자세는 남아요', '한 곳씩 움직여 자세를 만들 수 있어요'], ['rise', '넘어져도 계속', '「일어나기」로 설 수 있어요. PC는 Shift로 앞뒤']] },
  ],
  next: '다음', play: '시작', close: '닫기',
}
