import { describe, it, expect } from 'vitest'
import { PGlite, PGliteTerminatedError } from '../dist/index.js'

// See #1058. When the WASM backend exits or traps part way through a message,
// it stops consuming input, so neither `#readOffset` nor
// `_pq_buffer_remaining_data()` can advance again and the protocol loop in
// `execProtocolRawSync` spins synchronously at 100% CPU. Because the loop is
// synchronous the event loop never runs again, so no timer, `Promise.race` or
// `AbortSignal` can rescue the caller — the process has to be killed from
// outside. Every test in this file therefore doubles as a hang check: without
// the fix they do not fail, they never return.

describe('backend termination', () => {
  it('rejects instead of spinning when the backend exits mid-message', async () => {
    const db = await PGlite.create()
    await db.exec('CREATE TABLE t(a int)')

    // `COPY ... FROM STDIN` issued through `exec()` hits EOF and the backend
    // calls exit(1) part way through the message.
    await expect(db.exec('COPY t FROM STDIN')).rejects.toThrow(
      PGliteTerminatedError,
    )
  })

  it('reports the backend as no longer ready once it has terminated', async () => {
    const db = await PGlite.create()
    await db.exec('CREATE TABLE t(a int)')
    expect(db.ready).toBe(true)

    await expect(db.exec('COPY t FROM STDIN')).rejects.toThrow()

    expect(db.ready).toBe(false)
  })

  it('rejects subsequent queries rather than re-entering the dead backend', async () => {
    const db = await PGlite.create()
    await db.exec('CREATE TABLE t(a int)')
    await expect(db.exec('COPY t FROM STDIN')).rejects.toThrow()

    await expect(db.query('SELECT 1')).rejects.toThrow(PGliteTerminatedError)
    await expect(db.exec('SELECT 1')).rejects.toThrow(PGliteTerminatedError)
  })

  it('can still be closed after the backend has terminated', async () => {
    const db = await PGlite.create()
    await db.exec('CREATE TABLE t(a int)')
    await expect(db.exec('COPY t FROM STDIN')).rejects.toThrow()

    await expect(db.close()).resolves.toBeUndefined()
    expect(db.closed).toBe(true)
  })

  // Negative controls. Ordinary database errors reach the same `catch` but
  // carry the longjmp sentinel, and must keep being handled in place: the
  // backend is still alive and the connection is still usable afterwards.
  describe('ordinary database errors are unaffected', () => {
    it('reports the error and leaves the connection usable', async () => {
      const db = await PGlite.create()

      await expect(db.exec('SELECT 1/0')).rejects.toThrow('division by zero')

      expect(db.ready).toBe(true)
      const result = await db.query<{ n: number }>('SELECT 42 AS n')
      expect(result.rows).toEqual([{ n: 42 }])

      await db.close()
    })

    it('still surfaces the first error of a batch without terminating', async () => {
      const db = await PGlite.create()

      await expect(db.exec("SELECT 1/0; SELECT 'after' AS x;")).rejects.toThrow(
        'division by zero',
      )

      expect(db.ready).toBe(true)
      const result = await db.query<{ n: number }>('SELECT 7 AS n')
      expect(result.rows).toEqual([{ n: 7 }])

      await db.close()
    })
  })
})
