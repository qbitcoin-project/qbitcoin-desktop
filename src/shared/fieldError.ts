const INPUT_FIELDS = ['recipient', 'address', 'phrase', 'key', 'source', 'url', 'name', 'amount'] as const
export type InputField = typeof INPUT_FIELDS[number]

/** A value the user typed was refused; `field` says which one, so the form can show the message there. */
export class FieldInputError extends Error {
  override readonly name = 'FieldInputError'
  constructor(readonly field: InputField, message: string) {
    super(message)
  }
}

/** The refused field of an error, on either side of the bridge. */
export function inputField(error: unknown): InputField | undefined {
  if (!(error instanceof Error) || error.name !== 'FieldInputError') return undefined
  const field = (error as Error & { field?: unknown }).field
  return INPUT_FIELDS.find((known) => known === field)
}
