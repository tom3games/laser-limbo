// 한국어 문구（ゲームの処理に直接書かない）
const jo = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b) } // 받침で助詞を選ぶ
export default {
  title: "LASER LIMBO | 레이저 피하며 끝없이 달리기",
  kicker: '무한 달리기',
  lead: ["레이저를 피하며 몇 m까지 달릴 수 있을까?"],
  start: '시작', practice: '포즈 연구실', testLaser: '레이저',
  hint: '몸을 드래그해서 움직여 보세요',
  hintSub: '가슴·허리·팔·다리, 몸 어디든 잡을 수 있어요',
  reset: '자세 리셋', depth: '앞뒤', depthOn: '앞뒤로 움직이기', cam: '시점',
  camNames: { play: '게임', front: '정면', frontOblique: '비스듬히 앞', backOblique: '비스듬히 뒤', side: '옆', high: '위에서' },
  parts: { head: '머리', chest: '가슴', hips: '허리', handR: '오른손', handL: '왼손', kneeR: '오른 무릎', kneeL: '왼 무릎', footR: '오른발', footL: '왼발' },
  hitParts: { head: '머리', chest: '가슴', hips: '허리', shoulderR: '오른쪽 어깨', shoulderL: '왼쪽 어깨', armR: '오른팔', armL: '왼팔', handR: '오른손', handL: '왼손', legR: '오른쪽 다리', legL: '왼쪽 다리', footR: '오른쪽 신발', footL: '왼쪽 신발' },
  limit: '더는 안 굽혀져요', balance: '균형이 무너질 것 같아요', stagger: '어이쿠', fell: '넘어졌다!', rise: '일어나기',
  paused: '일시정지', resume: '계속', toTitle: '타이틀로', retry: '다시 하기',
  dodged: '회피', time: '생존 시간', near: '아슬아슬', best: '최고 기록', newBest: '최고 기록 갱신',
  go: '피해라!', lang: '한국어',
  bestLine: m => `최고 기록 ${m}m`,
  hitLine: (hit, near, unstable) => near ? [`${jo(near, '은', '는')} 피했는데`, ` ${jo(hit, '이', '가')} 맞았습니다.`] : unstable ? ['균형을 잃어서', ` ${jo(hit, '이', '가')} 맞았습니다.`] : [`${jo(hit, '이', '가')} 맞았습니다.`],
  share: (m, line) => `LASER LIMBO에서 ${m}m 달렸다! ${line}`,
  lastMove: move => '마지막 기술 · ' + move,
  moves: {"left": "왼쪽 벽차기", "limbo": "뒤로 젖히기", "right": "오른쪽 벽차기", "flip": "앞공중돌기", "slide": "슬라이딩", "split": "개각 점프"},
  how: [
    { h: "달린 거리가 곧 점수", items: [["gate", "자동으로 달려요", "빨간 점선은 앞에서 다가오는 레이저가 지나갈 자리예요."], ["timing", "흰 바늘이 초록색에 오면 기술을 누르세요", "한 번에 한 기술만! 너무 빠르면 일찍 착지해요."]] },
    { h: "빈틈 찾기", items: [["limbo", "머리 높이면 뒤로 젖히기", "허리 높이는 슬라이딩으로 피하세요."], ["left", "세로선은 벽차기로 피해요", "공간이 더 넓은 쪽 벽으로 뛰세요."]] },
    { h: "계속 달려요", items: [["flip", "낮은 선은 뛰어넘어요", "좁으면 앞공중돌기, 넓으면 개각 점프!"], ["hit", "손끝만 닿아도 끝", "달릴수록 속도가 빨라지고 레이저도 늘어나요."]] },
  ],
  next: '다음', play: '시작', close: '닫기',
}
