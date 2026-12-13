export function pickThree(count: number, random: () => number = Math.random): number[] {
  const picked = new Set<number>()
  while (picked.size < Math.min(3, count)) picked.add(Math.floor(random() * count))
  return [...picked].sort((a, b) => a - b)
}

export function wordMatches(answer: string, word: string): boolean {
  return answer.trim().toLowerCase() === word
}

/** `position` is the zero-based place of `word` in the phrase. */
export function wordError(position: number, answer: string, word: string): string | null {
  if (answer.trim() === '') return `Enter word #${String(position + 1)}.`
  return wordMatches(answer, word) ? null : `That's not word #${String(position + 1)} of your phrase.`
}
