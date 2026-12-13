import { describe, expect, it } from 'vitest'
import { pickThree, wordError, wordMatches } from '../../src/renderer/lib/phraseQuiz'

function sequence(values: readonly number[]): () => number {
  let next = 0
  return () => values[next++ % values.length]!
}

describe('recovery phrase quiz', () => {
  it('picks three different positions in ascending order', () => {
    expect(pickThree(12, sequence([0.99, 0, 0.5]))).toEqual([0, 6, 11])
    expect(pickThree(12, sequence([0.5, 0.5, 0.5, 0.1, 0.5, 0.9]))).toEqual([1, 6, 10])
    for (let run = 0; run < 200; run++) {
      const picked = pickThree(12)
      expect(new Set(picked).size).toBe(3)
      expect([...picked].sort((a, b) => a - b)).toEqual(picked)
      expect(picked.every((position) => Number.isInteger(position) && position >= 0 && position < 12)).toBe(true)
    }
  })
  it('never asks for more words than the phrase has', () => {
    expect(pickThree(2, sequence([0.9, 0.1]))).toEqual([0, 1])
    expect(pickThree(0)).toEqual([])
  })
  it('accepts a word regardless of case and surrounding spaces', () => {
    expect(wordMatches('  Legal ', 'legal')).toBe(true)
    expect(wordMatches('legal winner', 'legal')).toBe(false)
    expect(wordError(3, ' YEAR\t', 'year')).toBeNull()
  })
  it('names the word by its place in the phrase', () => {
    expect(wordError(0, '', 'legal')).toBe('Enter word #1.')
    expect(wordError(11, '   ', 'yellow')).toBe('Enter word #12.')
    expect(wordError(4, 'wave ', 'sausage')).toBe("That's not word #5 of your phrase.")
    expect(wordError(4, 'sausag', 'sausage')).toBe("That's not word #5 of your phrase.")
  })
})
