import { expect, test } from 'vitest'
import { DEV_SERVER, newAddress, PRODUCTION, server } from '../test/server'
import { terminal } from '../test/terminal'

test.each([
  ['localhost', 'http://localhost'],
  ['localhost:5173', 'http://localhost:5173'],
  ['localhost:*', 'http://localhost:5173'],
  ['*.localhost:*', 'http://app.localhost:5173'],
  ['app.localhost:5173', 'http://app.localhost:5173'],
  ['my-app.2.localhost', 'http://my-app.2.localhost'],
  ['127.0.0.1:*', 'http://127.0.0.1:8787'],
  ['127.255.255.254', 'http://127.255.255.254'],
  ['[::1]:*', 'http://[::1]:5173'],
  ['10.0.0.0:*', 'http://10.0.0.0:5173'],
  ['10.199.249.255:*', 'http://10.199.249.255:5173'],
  ['172.16.0.1:*', 'http://172.16.0.1:5173'],
  ['172.19.0.1:*', 'http://172.19.0.1:5173'],
  ['172.20.0.1:*', 'http://172.20.0.1:5173'],
  ['172.29.0.1:*', 'http://172.29.0.1:5173'],
  ['172.31.255.255:*', 'http://172.31.255.255:5173'],
  ['192.168.1.20:*', 'http://192.168.1.20:5173'],
  [' localhost:* , 192.168.1.20:5173 ', 'http://192.168.1.20:5173'],
])('A5: a Worker whose local hosts are %s writes the code to the terminal, and it signs in there', async (hosts, page) => {
  const on = server({ AUTH_LOCAL_HOSTS: hosts })
  const email = newAddress()
  const browser = on.browser(page)

  await browser.askForCode(email)
  const code = await on.codeFor(email)

  expect(on.mailbox).toEqual([])
  expect((await browser.enterCode(email, code)).status).toBe(200)
  expect(browser.sessionCookie()).not.toMatch(/Secure/i)
})

test.each([
  ['nothing, as on Cloudflare', undefined],
  ['the deployed host', 'www.stickfigures.online'],
  ['a developer’s host and the deployed one', 'localhost:*, www.stickfigures.online'],
  ['every host', '*'],
  ['every host on every port', '*:*'],
  ['a name that starts like localhost', 'localhost.evil.example'],
  ['a name that ends like localhost', 'evillocalhost'],
  ['any name that ends like localhost', '*localhost'],
  ['any name that starts like localhost', 'localhost*'],
  ['a name under localhost with a character no name has', 'evil.example/.localhost'],
  ['an entry with nothing in it', 'localhost:*,'],
  ['the address below 127.0.0.0/8', '126.255.255.255'],
  ['the address above 127.0.0.0/8', '128.0.0.1'],
  ['the address below 10.0.0.0/8', '9.255.255.255'],
  ['the address above 10.0.0.0/8', '11.0.0.1'],
  ['the address below 172.16.0.0/12', '172.15.255.255'],
  ['the address above 172.16.0.0/12', '172.32.0.1'],
  ['172.1.0.1, which is no private address', '172.1.0.1'],
  ['172.160.0.1, which is no private address', '172.160.0.1'],
  ['the address below 192.168.0.0/16', '192.167.255.255'],
  ['the address above 192.168.0.0/16', '192.169.0.1'],
  ['193.168.0.1, which is no private address', '193.168.0.1'],
  ['a private range with any name in it', '10.*'],
  ['a private address with any last part', '192.168.1.*'],
  ['a name that starts like a private address', '10.0.0.1.evil.example'],
  ['a private address with a part too large', '10.0.0.256'],
  ['an address that a browser reads as octal', '010.0.0.1'],
  ['a private address with a zero before a part', '10.0.0.01'],
  ['a private address with three parts', '10.0.1'],
  ['a private address with five parts', '10.0.0.0.1'],
  ['another IPv6 address', '[::2]'],
  ['the IPv6 loopback without its brackets', '::1'],
  ['a port that is no number', 'localhost:http'],
  ['a port with any run of characters after it', 'localhost:5*'],
  ['an empty port', 'localhost:'],
])('A5: a Worker whose local hosts name %s is a deployed one: it mails the code and logs nothing', async (_, hosts) => {
  const written = terminal()
  const on = server({ AUTH_LOCAL_HOSTS: hosts })
  const email = newAddress()
  const browser = on.browser(PRODUCTION)

  const asked = await browser.askForCode(email)
  expect(asked.status).toBe(200)
  const code = await on.codeFor(email)

  expect(on.mailbox.map((mail) => mail.to)).toEqual([email])
  expect((await browser.enterCode(email, code)).status).toBe(200)
  expect(browser.sessionCookie()).toMatch(/; Secure/)
  expect(written()).toEqual([])
})

test('A5: a Worker whose local hosts name a host that is not local answers on none of them', async () => {
  const written = terminal()
  const on = server({ AUTH_LOCAL_HOSTS: 'localhost:*, www.stickfigures.online' })
  const email = newAddress()

  const asked = await on.browser(DEV_SERVER).askForCode(email)

  expect(asked.ok).toBe(false)
  expect(written().filter((line) => line.includes(email))).toEqual([])
})

test('S3: a Worker whose local hosts name a host that is not local has no sign-in without a way to send mail', async () => {
  const written = terminal()
  const on = server({ AUTH_LOCAL_HOSTS: 'localhost:*, www.stickfigures.online', EMAIL: undefined })

  const asked = await on.browser(PRODUCTION).askForCode(newAddress())

  expect(asked.status).toBe(503)
  expect(await asked.json()).toEqual({ error: 'auth-not-configured' })
  expect(written()).toEqual([])
})
