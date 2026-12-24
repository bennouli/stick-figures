import { env } from 'cloudflare:workers'

/** The tests' database: the local D1 that the Worker under test reads and writes. */
export function database(): D1Database {
  if (!env.DB) throw new Error('The tests need the D1 binding DB of wrangler.jsonc')
  return env.DB
}

/**
 * The tests' database, which from `failOn` on fails every statement that names one table, or that holds any other
 * piece of SQL, the way D1 fails: by throwing what it is given. `mend` ends that.
 */
export function breakable() {
  let broken: { table: string; failure: unknown } | undefined
  const DB = new Proxy(database(), {
    get(target, property) {
      const value: unknown = Reflect.get(target, property)
      if (typeof value !== 'function') return value
      if (property !== 'prepare') return value.bind(target)
      return (statement: string) => {
        if (broken && statement.includes(broken.table)) throw broken.failure
        return target.prepare(statement)
      }
    },
  })
  return { DB, failOn: (table: string, failure: unknown) => void (broken = { table, failure }), mend: () => void (broken = undefined) }
}
