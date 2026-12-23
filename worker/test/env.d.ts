declare namespace Cloudflare {
  interface Env {
    /** The files of migrations/, read by vitest.worker.config.ts. Only the tests have this. */
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[]
  }
}
