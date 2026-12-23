/**
 * The user settings: the editor's autofill and its voice mode. They are one record of the device store,
 * under the kind `settings` and always the id `user` (rule E7).
 */

import type { UserSettings } from './content'
import { contentAt, type Held, setting, type Step } from './held'
import type { RecordKey } from './record'

export const USER_SETTINGS: RecordKey = { kind: 'settings', id: 'user' }

/** What an editor starts with while the user has never changed a setting. */
const DEFAULTS: UserSettings = { autofill: true, voices: 'single' }

/** The user settings as the records have them. Without a record, or with one the app cannot read, the defaults. */
export const userSettings = (held: Held): UserSettings => contentAt(held, 'settings', USER_SETTINGS.id) ?? DEFAULTS

/** The user changes a setting: both are stored, as they are now. The last change counts (rule Y7). */
export const settingUserSettings = ({ autofill, voices }: UserSettings, now: number): Step => setting(USER_SETTINGS, { autofill, voices }, now)
