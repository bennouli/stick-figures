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
  close(then: () => void): void
}

/** The connection to the database: none until it is needed, and none again once it is of no use. */
function createConnection(open: () => Promise<Database>) {
  let database: Database | undefined

  function letGo() {
    database?.close()
    database = undefined
  }

  return {
    letGo,
    /** Does something over the connection there is. When that fails or when there is none, it is done over a new one, unless `mayOpen` says no. */
    async with<T>(work: (database: Database) => Promise<T>, mayOpen: () => boolean): Promise<T> {
      if (database) {
        try {
          return await work(database)
        } catch (error) {
          letGo()
          if (!mayOpen()) throw error
        }
      }
      database = await open()
      return work(database)
    },
  }
}

/** Those who wait until something is over. */
function createWaiting() {
  const waiting: Array<() => void> = []
  return {
    wait: () => new Promise<void>((resolve) => waiting.push(resolve)),
    over() {
      for (const resolve of waiting.splice(0)) resolve()
    },
  }
}

const waits = (job: Job) => job.dropped === undefined

/** Tells those of `jobs` that do not wait why they are dropped. */
function drop(jobs: Job[], why: unknown) {
  for (const job of jobs) job.dropped?.(why)
}

/**
 * The work over a connection that `open` opens. `givenUp` is called each time the work is given up for now,
 * before the jobs that are dropped are told.
 */
export function createWork(open: () => Promise<Database>, givenUp: () => void): Work {
  const connection = createConnection(open)
  const rest = createWaiting()
  /** What is not done yet, in the order in which it was asked for. */
  let jobs: Job[] = []
  let busy = false
  /** What is called when the work has let go for good. Nothing: nobody has closed it. */
  let closed: (() => void) | undefined

  /** Gives the work up for now: lets go of the connection, which is of no use, and drops what does not wait. */
  function giveUp(why: unknown) {
    connection.letGo()
    const undone = jobs
    jobs = undone.filter(waits)
    if (!closed) givenUp()
    drop(undone, why)
  }

  /** Does everything that is asked for, until nothing is left or something fails for good. One at a time: whoever comes while it goes on is waited for. */
  async function goOn() {
    if (busy) return
    busy = true
    try {
      while (jobs.length > 0) {
        const follows = await connection.with(jobs[0].with, () => !closed)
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
      connection.letGo()
      closed()
    }
    rest.over()
  }

  return {
    add(job) {
      jobs.push(job)
      void goOn()
    },
    settled: () => (busy ? rest.wait() : Promise.resolve()),
    close(then) {
      closed = then
      if (!busy) atRest()
    },
  }
}
