const REGION = 'data-live-region'
const DELAY_MS = 500

let timer: ReturnType<typeof setTimeout> | undefined
let source: Element | null = null
let region: HTMLElement | null = null

function regionFor(from: Element): HTMLElement {
  const inDialog = from.closest('dialog')?.querySelector<HTMLElement>(`[${REGION}]`)
  if (inDialog) return inDialog
  let page = document.querySelector<HTMLElement>(`body > [${REGION}]`)
  if (page === null) {
    page = document.createElement('div')
    page.setAttribute(REGION, '')
    page.setAttribute('aria-live', 'polite')
    page.className = 'sr-only'
    document.body.append(page)
  }
  return page
}

// The text is set a moment later, so it does not talk over the field that takes focus next.
export function announce(from: Element, text: string): void {
  silence()
  const target = regionFor(from)
  source = from
  region = target
  timer = setTimeout(() => {
    if (from.isConnected) target.textContent = text
  }, DELAY_MS)
}

export function silence(from?: Element): void {
  if (from !== undefined && from !== source) return
  clearTimeout(timer)
  if (region !== null) region.textContent = ''
  source = null
  region = null
}
