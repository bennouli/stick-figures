import type { ServedHosts } from './authOptions'

declare const local: unique symbol

/**
 * A host that only a developer's machine or its own network has: a loopback or private-network address, with
 * or without a port. `localHosts` is the only maker of one, so no value of this type is a public host.
 */
export type LocalHost = string & { readonly [local]: true }

/**
 * Where the Worker runs: deployed, or on a developer's machine. Decided once, from the environment, and
 * everything that differs between the two follows from it: the hosts it answers on, whether over https, and
 * whether a sign-in code may be written to the log (rule A5).
 */
export type Surroundings =
  | { local: false; hosts: ServedHosts & { protocol: 'https' } }
  | { local: true; hosts: { allowedHosts: LocalHost[]; protocol: 'http' } }

/** Where the deployed Worker is reached: the domain, its workers.dev address, and each pull request's preview. */
const DEPLOYED: Surroundings = {
  local: false,
  hosts: {
    allowedHosts: [
      'www.stickfigures.online',
      'stick-figures.bennouli-cloudflare.workers.dev',
      '*-stick-figures.bennouli-cloudflare.workers.dev',
    ],
    protocol: 'https',
  },
}

const PART = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)'

const LOCAL_HOSTS = [
  // localhost and the names under it, which every machine resolves to itself.
  '(?:\\*\\.|(?:[a-z0-9-]+\\.)+)?localhost',
  // The loopback addresses, 127.0.0.0/8 and ::1.
  `127(?:\\.${PART}){3}`,
  '\\[::1\\]',
  // The private networks: 10.0.0.0/8, 172.16.0.0/12 and 192.168.0.0/16.
  `10(?:\\.${PART}){3}`,
  `172\\.(?:1[6-9]|2\\d|3[01])(?:\\.${PART}){2}`,
  `192\\.168(?:\\.${PART}){2}`,
]

/**
 * One of the hosts above, then nothing, a port or `*` for any port. An address is written out in full: a `*`
 * in it could stand for the rest of a public name (`10.*` for `10.example.com`).
 */
const LOCAL_HOST = new RegExp(`^(?:${LOCAL_HOSTS.join('|')})(?::(?:\\*|\\d+))?$`)

/**
 * The hosts that AUTH_LOCAL_HOSTS names, separated by commas, if each of them is local. Null if any is not,
 * and when the variable is empty or missing: then it says nothing about where the Worker runs.
 */
function localHosts(named: string | undefined): LocalHost[] | null {
  const hosts = (named ?? '').split(',').map((host) => host.trim())
  return hosts.every((host): host is LocalHost => LOCAL_HOST.test(host)) ? hosts : null
}

/**
 * Deployed, or on a developer's machine: the one place that is decided. A Worker is local when
 * AUTH_LOCAL_HOSTS names local hosts and no others, which .dev.vars does.
 *
 * - Deployed, it answers on its own hosts over https and mails its codes.
 * - Local, it answers on the hosts the variable names, over plain http, and writes its codes to the terminal.
 *
 * The variable is the only thing that tells the two apart, and it cannot make a deployed Worker a local one.
 * A Worker at Cloudflare is reached under a public host. With that host in the variable, the variable is
 * ignored. With local hosts alone in it, the Worker answers on none of the hosts it is reached under, so
 * nobody is handed a code, on the terminal or anywhere.
 */
export function surroundings(env: Pick<Cloudflare.Env, 'AUTH_LOCAL_HOSTS'>): Surroundings {
  const hosts = localHosts(env.AUTH_LOCAL_HOSTS)
  return hosts ? { local: true, hosts: { allowedHosts: hosts, protocol: 'http' } } : DEPLOYED
}
