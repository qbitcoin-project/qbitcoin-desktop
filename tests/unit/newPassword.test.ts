import { describe, expect, it } from 'vitest'
import { newPasswordErrors } from '../../src/renderer/lib/newPassword'

describe('newPasswordErrors', () => {
  it('names an empty password and an empty confirmation', () => {
    expect(newPasswordErrors('', '')).toEqual({ password: 'Enter a password.', confirm: 'Enter the password again.' })
  })
  it('asks for at least 8 characters', () => {
    expect(newPasswordErrors('1234567', '1234567')).toEqual({ password: 'Use at least 8 characters.', confirm: null })
  })
  it('reports a confirmation that differs', () => {
    expect(newPasswordErrors('12345678', '1234567')).toEqual({ password: null, confirm: "Passwords don't match." })
  })
  it('accepts a matching password of 8 characters', () => {
    expect(newPasswordErrors('12345678', '12345678')).toEqual({ password: null, confirm: null })
  })
})
