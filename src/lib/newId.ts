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
