/**
 * An id for something new: its prefix, then the time it is made, then six random characters. This is the
 * one maker of ids, for exercises, routines and routine items (rule E1).
 *
 * - Two devices cannot both make it, and neither can one device twice in the same millisecond: the random
 *   characters tell them apart.
 * - Ids of one prefix sort in the order they were made in, which is the order the catalogs list in. That
 *   holds beside the ids exercises got before, which are the time alone. Nothing else may depend on an
 *   id's form: no code reads the time out of one.
 * - It is made without `crypto.randomUUID`, which browsers only offer on https.
 */
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

/**
 * The id of a mutation: 128 random bits from the browser's own source of them (`crypto.getRandomValues`,
 * which is there without https too), written as 32 hex digits. The server takes a mutation it has seen for
 * applied (rule S7), so two mutations must never share an id: these do not.
 */
export const newMutationId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
