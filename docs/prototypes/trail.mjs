// 시제품 C: 지난 판에 내가 걸은 칸이 이번 판의 벽이 된다. 왼쪽 끝 아무 칸에서 오른쪽 끝까지 몇 번 건너나.
export function cross(size, walls, pick) {
  // 너비 우선 탐색. pick 이 같은 거리의 이웃 중 무엇을 먼저 볼지 정한다.
  const key = (x, y) => y * size + x
  const starts = pick([...Array(size).keys()].filter((y) => !walls.has(key(0, y))))
  const prev = new Map(starts.map((y) => [key(0, y), null]))
  const q = starts.map((y) => [0, y])
  while (q.length) {
    const [x, y] = q.shift()
    if (x === size - 1) {
      const path = []
      for (let k = key(x, y); k !== null; k = prev.get(k)) path.push(k)
      return path.reverse()
    }
    for (const [dx, dy] of pick([[1, 0], [0, 1], [0, -1], [-1, 0]])) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny)
      if (nx < 0 || ny < 0 || ny >= size || walls.has(k) || prev.has(k)) continue
      prev.set(k, key(x, y)); q.push([nx, ny])
    }
  }
  return null
}
export function survive(size, pick) {
  const walls = new Set()
  for (let n = 0; ; n++) {
    const p = cross(size, walls, pick)
    if (!p) return n
    p.forEach((k) => walls.add(k))
  }
}
