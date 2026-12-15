import { useId, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'

// A hint shown when its trigger is hovered or focused. The browser opens and
// closes it (interest invokers) and anchors it to the trigger.
export function useHint(text: string | undefined, variant?: string): readonly [trigger: object, hint: ReactNode] {
  const id = useId()
  if (text === undefined) return [{}, null]
  return [{ interestfor: id }, <span id={id} className={variant === undefined ? 'hint' : `hint ${variant}`} {...({ popover: 'hint' } as object)}>{text}</span>]
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title'> {
  ref?: Ref<HTMLButtonElement>
  label: string
  hint?: string
}

// A button that shows only an icon: `label` names it, `hint` is the short text
// shown next to it (the label itself unless given).
export function IconButton({ label, hint = label, type = 'button', children, ...rest }: IconButtonProps) {
  const [trigger, popover] = useHint(hint)
  return (
    <>
      <button type={type} aria-label={label} {...rest} {...trigger}>
        {children}
      </button>
      {popover}
    </>
  )
}
