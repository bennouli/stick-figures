/**
 * What a device store does with IndexedDB: one job after the other, in the order in which they were asked
 * for, over one connection.
 *
 * A browser can drop that connection while IndexedDB itself is as it was: it does so to an app in the
 * background, on iPads above all. So a job that fails is done once more over a connection that is opened
 * for it (rule D8). Only when that fails too is the work given up for now. What was only asked for is then
 * dropped and told so. What has to be stored waits, in its order, and is taken up again before whatever is
 * asked for next. A job never overtakes one that was asked for before it: a later change that was stored
 * first would be undone by the earlier one.
 */

import type { Database } from './database'

/** One thing to do with the database. */
export interface Job {
  /**
   * Does it, and gives what is to follow once it is done. It fails only when nothing of it is stored, as
   * far as the browser says. Then it may be done again, on what the database holds by then.
   */
  with(database: Database): Promise<() => void>
  /** Is told why the job is dropped when the work is given up. A job without this is not dropped: it waits. */
  dropped?(why: unknown): void
}

export interface Work {
  /** Does `job` after everything that was asked for before it, and what waits from the last time first. */
  add(job: Job): void
  /** Settles when nothing is being done any more: everything asked for is done, dropped, or waits. */
  settled(): Promise<void>
  /**
   * Does everything that is asked for until nothing is left, as far as the connection there is allows it,
   * and then lets go of the database for good. `then` is called at that moment: nothing is to be asked for
   * any more.
   */
  close(then?: () => void): void
}

/**
 * The work over a connection that `open` opens. `givenUp` is called each time the work is given up for now,
 * before the jobs that are dropped are told.
 */
export function createWork(open: () => Promise<Database>, givenUp: () => void): Work {
  let database: Database | undefined
  /** What is not done yet, in the order in which it was asked for. */
  let jobs: Job[] = []
  let busy = false
  /** What is called when the work has let go for good. Nothing: nobody has closed it. */
  let closed: (() => void) | undefined
  const waiting: Array<() => void> = []

  function letGo() {
    database?.close()
    database = undefined
  }

  /** Does a job over the connection there is, and over a new one when that fails or when there is none. */
  async function done(job: Job): Promise<() => void> {
    if (database) {
      try {
        return await job.with(database)
      } catch (error) {
        letGo()
        if (closed) throw error
      }
    }
    database = await open()
    return job.with(database)
  }

  /** Gives the work up for now: lets go of the connection, which is of no use, and drops what does not wait. */
  function giveUp(why: unknown) {
    letGo()
    const dropped = jobs.filter((job) => job.dropped)
    jobs = jobs.filter((job) => !job.dropped)
    if (!closed) givenUp()
    for (const job of dropped) job.dropped?.(why)
  }

  /** Does everything that is asked for, until nothing is left or something fails for good. One at a time: whoever comes while it goes on is waited for. */
  async function goOn() {
    if (busy) return
    busy = true
    try {
      while (jobs.length > 0) {
        const follows = await done(jobs[0])
        jobs.shift()
        follows()
      }
      // At once, with nothing awaited since the last look at `jobs`: whatever is asked for next starts anew.
      busy = false
    } catch (why) {
      busy = false
      giveUp(why)
    }
    // Whoever was told may have asked for something new, which goes on already.
    if (!busy) atRest()
  }

  function atRest() {
    if (closed) {
      letGo()
      closed()
    }
    for (const resolve of waiting.splice(0)) resolve()
  }

  return {
    add(job) {
      jobs.push(job)
      void goOn()
    },
    settled: () => (busy ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve()),
    close(then = () => {}) {
      closed = then
      if (!busy) atRest()
    },
  }
}
