/** Messages for a new password and its confirmation, as `useFieldErrors` expects them. */
export function newPasswordErrors(password: string, confirm: string): { password: string | null; confirm: string | null } {
  return {
    password: password === '' ? 'Enter a password.' : password.length < 8 ? 'Use at least 8 characters.' : null,
    confirm: confirm === '' ? 'Enter the password again.' : password !== confirm ? "Passwords don't match." : null,
  }
}
