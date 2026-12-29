// 시제품 B: 플레이어가 정렬 알고리즘의 비교 함수다. 거짓말해서 원하는 카드를 맨 앞에 세운다.
// 병합 정렬이 물어보고, 앞선 대답들과 모순되면(추이성 위반) 들킨다.
export function* mergeSort(a) {
  if (a.length < 2) return a
  const m = a.length >> 1
  const l = yield* mergeSort(a.slice(0, m)), r = yield* mergeSort(a.slice(m))
  const out = []
  while (l.length && r.length) out.push((yield [l[0], r[0]]) ? l.shift() : r.shift())
  return [...out, ...l, ...r]
}
export function play(cards, answer) {
  const it = mergeSort(cards)
  let s = it.next(), asked = 0, lies = 0
  while (!s.done) {
    const [a, b] = s.value, v = answer(a, b)
    asked++
    if (v !== a < b) lies++
    s = it.next(v)
  }
  return { result: s.value, asked, lies }
}
