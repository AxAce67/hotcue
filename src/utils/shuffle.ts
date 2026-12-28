/** Always changes the order, because a short list would otherwise often look untouched. */
export function shuffleInPlace<T>(items: T[]): T[] {
  const before = [...items];
  do {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [items[index], items[other]] = [items[other]!, items[index]!];
    }
  } while (new Set(items).size > 1 && items.every((item, index) => item === before[index]));
  return items;
}
