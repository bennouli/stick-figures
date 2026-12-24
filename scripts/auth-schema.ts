// The database that Better Auth's command line compares the sign-in options with when it writes a migration:
//
//   npx auth@1.7.31 generate --config scripts/auth-schema.ts --output migrations/<number>_<name>.sql
//
// with the installed better-auth's version after the @. The command cannot reach D1, so this is a SQLite
// database in memory, holding what migrations/ creates so far. The command then writes only the tables and
// columns that are still missing, or says that the schema is up to date.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { authOptions } from '../worker/authOptions.ts'

const migrations = new URL('../migrations/', import.meta.url)
const database = new DatabaseSync(':memory:')
for (const file of readdirSync(migrations).sort()) database.exec(readFileSync(new URL(file, migrations), 'utf8'))

export const auth = betterAuth(
  authOptions({
    database,
    // The rest plays no part in the tables.
    secret: 'only-for-writing-migrations',
    hosts: { allowedHosts: ['localhost'], protocol: 'http' },
    sendSignInCode: async () => {},
    mayBeSentACode: async () => true,
    deleteAccount: async () => {},
    inBackground: () => {},
  }),
)
