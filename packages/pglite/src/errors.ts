import { DatabaseError } from '@electric-sql/pg-protocol/messages'
import { QueryOptions } from './interface'

export interface PGliteError extends DatabaseError {
  query: string | undefined
  params: any[] | undefined
  queryOptions: QueryOptions | undefined
}

/**
 * Thrown when PGlite's Postgres backend has terminated and can no longer be
 * used.
 *
 * The backend runs as a WASM module in the host process. If it exits or traps
 * part way through a wire protocol message it stops consuming input, and the
 * connection cannot be recovered. An instance that has thrown this error
 * rejects every subsequent operation with it and should be closed.
 */
export class PGliteTerminatedError extends Error {
  /** The backend's exit status, as reported by `_pgl_setPGliteExitStatus`. */
  readonly exitStatus: number
  /** The original exception thrown out of the WASM module, if any. */
  readonly cause: unknown

  constructor(exitStatus: number, cause?: unknown) {
    // Emscripten's `ExitStatus` carries a useful message but is not an Error,
    // so duck-type rather than testing the prototype.
    const causeMessage = (cause as { message?: unknown } | undefined)?.message
    const detail = typeof causeMessage === 'string' ? `: ${causeMessage}` : ''
    super(
      `PGlite's Postgres backend terminated unexpectedly and can no longer be used${detail}`,
    )
    this.name = 'PGliteTerminatedError'
    this.exitStatus = exitStatus
    this.cause = cause
  }
}

export function makePGliteError(data: {
  e: DatabaseError
  query: string
  params: any[] | undefined
  options: QueryOptions | undefined
}) {
  const pgError = data.e as PGliteError
  pgError.query = data.query
  pgError.params = data.params
  pgError.queryOptions = data.options
  return pgError
}
