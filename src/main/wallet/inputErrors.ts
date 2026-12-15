import type { Network } from '@qbtc/crypto'
import { decodeAddress, validateAddress } from '../crypto'
import { FieldInputError, type InputField } from '../../shared/fieldError'

/** Refuses an address the user typed before it reaches the transaction builder. */
export function requireAddress(address: string, network: Network, field: InputField): void {
  if (validateAddress(address, network)) return
  let other = false
  try { other = decodeAddress(address).network !== network } catch { /* Not an address of any network. */ }
  throw new FieldInputError(field, other ? 'That address belongs to another network.' : 'That is not a valid address.')
}

/** Runs a check of a typed value; what it throws becomes a refusal of that field with the same message. */
export function refusedWith<T>(field: InputField, read: () => T): T {
  try { return read() } catch (error) { throw refusal(field, error) }
}

/** The same for a check that answers later. `only` narrows it to the errors that are about the value. */
export async function refusedLater<T>(field: InputField, work: () => Promise<T>, only: (error: unknown) => boolean = () => true): Promise<T> {
  try { return await work() } catch (error) { throw only(error) ? refusal(field, error) : error }
}

function refusal(field: InputField, error: unknown): unknown {
  return error instanceof Error && !(error instanceof FieldInputError) ? new FieldInputError(field, error.message) : error
}

/** Runs a decoder over a typed value; whatever it throws becomes a refusal of that field. */
export function refusedAs<T>(field: InputField, message: string, read: () => T): T {
  try { return read() } catch { throw new FieldInputError(field, message) }
}
