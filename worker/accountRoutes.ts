/**
 * The largest body a request to an account route may have, in bytes: 4 KB. The largest the app sends is an
 * address and a code, or an address and what the code is for. That is at most some 300 bytes, and under 2 KB
 * if every character of the address is written as an escape.
 *
 * Better Auth has no limit of its own: it reads whatever comes, and the sign-in tables keep what they are given.
 */
export const MAX_ACCOUNT_REQUEST_BYTES = 4 * 1024
