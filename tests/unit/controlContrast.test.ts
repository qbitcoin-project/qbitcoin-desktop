import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(process.cwd(), 'src/renderer/styles/app.css'), 'utf8')
const SURFACES = ['--bg', '--card', '--card-el', '--well', '--sidebar']

function tokens(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThanOrEqual(0)
  const block = css.slice(start, css.indexOf('}', start))
  return new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i)
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('the border of a control', () => {
  for (const [theme, selector] of [['dark', ':root'], ['light', '[data-theme="light"]']] as const) {
    it(`stands out 3:1 from every surface in the ${theme} theme`, () => {
      const theme = tokens(selector)
      const border = theme.get('--border-control')!
      for (const surface of SURFACES) expect(contrast(border, theme.get(surface)!), surface).toBeGreaterThanOrEqual(3)
    })
  }
})
