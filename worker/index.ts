import { env } from 'cloudflare:workers'
import { createApp } from './app'
import { dailyCleanup } from './cleanup'

export default { fetch: createApp(env).fetch, scheduled: dailyCleanup(env) } satisfies ExportedHandler
