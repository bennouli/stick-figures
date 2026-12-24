import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CODE_VALID_FOR } from '../../account/codeStep'
import { Privacy } from '../Legal'

type Lang = 'de' | 'en'

/** A piece of the page as a reader gets it: its words, with one space between them. */
const words = (piece: Element | null | undefined) => (piece?.textContent ?? '').replace(/\s+/g, ' ')

/** The privacy policy in one language. */
function policy(lang: Lang): Element {
  const article = render(<Privacy />).container.querySelector(`article[lang="${lang}"]`)
  if (!article) throw new Error(`The privacy policy has no ${lang} text`)
  return article
}

/** The words of the section of the policy that has this heading, or none if there is no such section. */
function section(lang: Lang, heading: string): string {
  return words([...policy(lang).querySelectorAll('section')].find((part) => part.querySelector('h3')?.textContent === heading))
}

const ACCOUNT = { de: 'Benutzerkonto (freiwillig)', en: 'Account (optional)' }
const DEVICE = { de: 'Speicherung auf deinem Gerät', en: 'Storage on your device' }

/** What the policy said while the app had no accounts. With accounts each of these is false. */
const NO_LONGER_TRUE: Array<[said: string, de: string, en: string]> = [
  ['there are no accounts', 'keine Benutzerkonten', 'no user accounts'],
  // Of the app as a whole. That Cloudflare sets none for Web Analytics is still said, and still true.
  ['the app sets no cookies', 'und setzt keine Cookies', 'and sets no cookies'],
  ['nothing on the device is ever sent anywhere', 'Diese Daten werden nicht an uns oder an Dritte übertragen', 'This data is not sent to us or to anyone else'],
]

/** What rule P8 lists, point by point, and the words that say it in the account's section of each language. */
const SAID_OF_ACCOUNTS: Array<[point: string, de: RegExp, en: RegExp]> = [
  [
    'an account is optional, and without one everything stays on the device as before',
    /Ein Konto ist freiwillig\. Ohne Konto bleibt alles wie bisher auf deinem Gerät\./,
    /An account is optional\. Without one, everything stays on your device as before\./,
  ],
  ['the email address is stored', /Für ein Konto speichern wir:\s?deine E-Mail-Adresse;/, /For an account we store:\s?your email address;/],
  [
    'the exercises, the routines and the two settings are stored',
    /deine eigenen Übungen und Routinen, .*und die zwei Einstellungen des Editors/,
    /your own exercises and routines, .*and the editor's two settings/,
  ],
  [
    'the session is stored with the network address and the browser’s identification, as the sign-in library records them',
    /die Sitzung\), mit der IP-Adresse und der Kennung des Browsers \(User-Agent\), wie die Anmelde-Bibliothek sie beim Anmelden festhält/,
    /the session\), with the IP address and the browser's identification \(user agent\) as the sign-in library records them when you sign in/,
  ],
  [
    'the time and network address of sign-in attempts are stored, for the limits on codes',
    /damit Anmeldecodes nicht beliebig oft angefordert oder ausprobiert werden können: wie oft und wann zuletzt von einer IP-Adresse ein Code angefordert oder eingegeben/,
    /so that sign-in codes cannot be asked for or tried without limit: how often and when last an IP address asked for a code, entered one/,
  ],
  [
    'the times at which codes were sent to the address are stored',
    /die Zeitpunkte, zu denen Codes an deine E-Mail-Adresse geschickt wurden/,
    /the times at which codes were sent to your email address/,
  ],
  [
    'signing in sets one cookie that is needed for it to work and is used for nothing else',
    /Beim Anmelden wird ein Cookie gesetzt\. Es ist nötig, damit die Anmeldung funktioniert.* Für etwas anderes wird es nicht verwendet/,
    /Signing in sets one cookie\. It is needed for signing in to work.* It is not used for anything else/,
  ],
  [
    'the data is at Cloudflare, in a database kept in the EU',
    /bei Cloudflare, in einer Datenbank, die in der EU geführt wird/,
    /at Cloudflare, in a database that is kept in the EU/,
  ],
  [
    'the sign-in code is sent by Cloudflare’s mail service',
    /Den Anmeldecode verschickt der E-Mail-Dienst von Cloudflare/,
    /The sign-in code is sent by Cloudflare's email service/,
  ],
  ['the data is kept until the account is deleted', /Wir speichern diese Daten, bis du dein Konto löschst\./, /We keep this data until you delete your account\./],
  [
    'the deletion mark of an exercise or routine is kept for 30 days',
    /nach 30 Tagen: der Vermerk, dass eine Übung oder Routine gelöscht wurde/,
    /after 30 days: the mark that an exercise or routine was deleted/,
  ],
  [
    'what asking for a code leaves behind without a sign-in (the unused code, the record of attempts and of sent codes) is kept for a day',
    /nach einem Tag: was das Anfordern eines Codes hinterlässt, auch wenn sich danach niemand anmeldet, also der unbenutzte Code und die Aufzeichnungen über Anfragen und verschickte Codes/,
    /after a day: what asking for a code leaves behind even when nobody signs in afterwards, which is the unused code and the records of requests and of sent codes/,
  ],
  [
    'Cloudflare’s backups of the database keep deleted data for up to 30 days more',
    /In den Sicherungen, die Cloudflare von der Datenbank anlegt, bleiben gelöschte Daten bis zu 30 Tage länger erhalten/,
    /Cloudflare's backups of the database keep deleted data for up to 30 days more/,
  ],
  [
    'the account and everything stored for it can be deleted in the app, on the account page',
    /Dein Konto und alles, was dafür gespeichert ist, kannst du jederzeit selbst löschen: in der App, auf der Kontoseite\./,
    /You can delete your account and everything stored for it yourself at any time: in the app, on the account page\./,
  ],
]

/** What the code does beyond the rule's list. The text says so, because it has to be true of the code. */
const SAID_BESIDES: Array<[point: string, de: RegExp, en: RegExp]> = [
  ['Keep running is stored with a routine', /zu jeder Routine, ob sie weiterläuft/, /for each routine whether it keeps running/],
  ['each is stored with the time it was saved', /jeweils mit dem Zeitpunkt, zu dem sie gespeichert wurden/, /each with the time it was saved/],
  [
    'the limit per network address counts every request about an account, not only sign-in attempts',
    /oder eine andere Anfrage zu einem Konto gestellt wurde/,
    /or made another request about an account/,
  ],
  [
    'the record of a sent code names the network address that asked for it, as a keyed hash',
    /jeweils mit der IP-Adresse, von der aus der Code angefordert wurde, diese nicht im Klartext, sondern als Hash mit einem geheimen Schlüssel/,
    /each with the IP address that asked for the code, not in the clear but as a hash with a secret key/,
  ],
  [
    'how much an account holds and how many changes it took over in a day is counted, for the limits on both',
    /wie viel dein Konto enthält und wie viele Änderungen es an dem Tag übernommen hat, an dem zuletzt welche gesendet wurden, weil beides begrenzt ist;/,
    /how much your account holds, and how many changes it took over on the day when some were last sent, because both are limited;/,
  ],
  ['the app sets no other cookie', /ein weiteres Cookie setzt die App nicht/, /the app sets no other cookie/],
  ['the mail service is given the address and the code', /der dafür deine E-Mail-Adresse und den Code erhält/, /which is given your email address and the code for that/],
  [
    'a session goes at sign-out, and at the latest 90 days after its last use',
    /eine Sitzung, wenn du dich abmeldest, und sonst spätestens 90 Tage nach ihrer letzten Benutzung/,
    /a session when you sign out, and otherwise at the latest 90 days after it was last used/,
  ],
  [
    'a deleted record’s content goes at once, and the note of an applied change is kept 30 days like the deletion mark',
    /\(ihr Inhalt wird sofort gelöscht\), und der Vermerk, dass eine Änderung übernommen wurde/,
    /\(its content is deleted at once\), and the note that a change was applied/,
  ],
  [
    'deleting the account removes the unused codes and the record of sent codes at once, and only what is counted per IP address, and that a code was sent, without the email address, stays until the cleanup',
    /Das löscht es sofort, auch die unbenutzten Codes und die Aufzeichnung der an deine Adresse verschickten Codes\. Nur was pro IP-Adresse gezählt wird und dass ein Code verschickt wurde, ohne deine E-Mail-Adresse, bleibt, bis das Aufräumen es entfernt: Es gehört zu keinem Konto\./,
    /That removes it at once, with the unused codes and the record of the codes sent to your address\. Only what is counted per IP address, and that a code was sent, without your email address, stays until the cleanup removes it: it belongs to no account\./,
  ],
  [
    'the cleanup runs once a day, so what goes after a set time can stay up to a day longer',
    /entfernt ein Aufräumen, das einmal am Tag läuft\. Es kann deshalb jeweils bis zu einem Tag länger dauern/,
    /removed by a cleanup that runs once a day, so each can take up to a day longer/,
  ],
]

/** How long a code is good for, as the texts say it. */
const MINUTES = CODE_VALID_FOR / 60_000

/** What the app writes to localStorage and to IndexedDB beside what the user makes, and the words that say it in the device's section. */
const KEPT_ON_THE_DEVICE: Array<[point: string, de: RegExp, en: RegExp]> = [
  ['each routine’s Keep running', /zu jeder Routine, ob sie weiterläuft/, /for each routine whether it keeps running/],
  [
    'the account the device is connected to, by its address and its id, and where its session and syncing stand',
    /mit welchem Konto dieses Gerät verbunden ist \(seine E-Mail-Adresse und seine Kennung\), und den Stand von Anmeldung und Abgleich/,
    /which account this device is connected to \(its email address and its id\) and where signing in and syncing stand/,
  ],
  [
    'another account that somebody signed in to, until the user has chosen between the two',
    /Meldest du dich dann mit einem anderen Konto an, merkt sie sich auch dessen E-Mail-Adresse und Kennung, bis du dich für eines der beiden entschieden hast\./,
    /If you then sign in to another account, it remembers that one's email address and id too, until you have chosen between the two\./,
  ],
  [
    'the address a code was asked for, with everything else the code step holds',
    /Wenn du einen Anmeldecode anforderst, merkt sich die App im lokalen Speicher .* die E-Mail-Adresse, an die er geschickt wird, .*wann du ihn angefordert hast, wie oft er falsch eingegeben wurde und, wenn du damit dein Konto löschst, um welches Konto es geht\./,
    /When you ask for a sign-in code, the app also remembers in local storage the email address it is sent to, .*when you asked for it, how often it was entered wrong and, if you are deleting your account with it, which account that is\./,
  ],
  [
    'how long it remembers that address: until the code was entered, or the device’s account goes from it, or the code has expired, and then until the app starts next',
    new RegExp(`Sie löscht das, sobald der richtige Code eingegeben ist, du abbrichst oder dieses Gerät nicht mehr mit seinem Konto verbunden ist \\(zum Beispiel, weil du dich abgemeldet hast\\)\\. Ein Code gilt ${MINUTES} Minuten; ist er abgelaufen, löscht sie es spätestens, wenn die App das nächste Mal startet\\.`),
    new RegExp(`It deletes this once the right code has been entered, you cancel, or this device is no longer connected to its account \\(for example because you signed out\\)\\. A code is valid for ${MINUTES} minutes; once it has expired, the app deletes this at the latest when it next starts\\.`),
  ],
]

/** What the policy says of playback and of the sound sets the user has imported. */
const SAID_OF_SOUNDS: Array<[point: string, de: RegExp, en: RegExp]> = [
  [
    'the settings of playback are among the device’s, in localStorage',
    /Die Einstellungen dieses Geräts \(.*wie Übungen abgespielt werden: Einzähler, Schleife, stumm geschaltete Instrumente, Lautstärke und das gewählte Klangset\) .* \(localStorage\)/,
    /this device's settings \(.*how exercises are played: count-in, loop, muted drums, volume and the sound set in use\) .* \(localStorage\)/,
  ],
  [
    'imported sound sets are in a database of the browser, on this device only',
    /Klangsets, die du importierst, speichert die App nur auf diesem Gerät, in einer eigenen Datenbank deines Browsers \(IndexedDB\)/,
    /The app keeps sound sets that you import on this device only, in a database of their own in your browser \(IndexedDB\)/,
  ],
  [
    'neither they nor the files chosen for them are ever uploaded or synced, with an account neither',
    /Weder die Dateien noch die Klangsets werden je hochgeladen oder abgeglichen, auch nicht mit einem Konto/,
    /Neither the files nor the sound sets are ever uploaded or synced, not with an account either/,
  ],
  [
    'nothing is loaded from others for playback or for an import',
    /Die eingebauten Klänge gehören zu den Dateien der App\. Zum Abspielen und beim Importieren wird nichts von Dritten geladen/,
    /The built-in sounds are part of the app's own files\. Nothing is loaded from anyone else to play or to import/,
  ],
  [
    'signing out and deleting the account leave them, and how each can be deleted (rule K2)',
    /Importierte Klangsets gehören zu keinem Konto und bleiben deshalb auf dem Gerät, wenn du dich abmeldest oder dein Konto löschst\. Du kannst jedes einzeln löschen: in den Einstellungen neben „Play“, unter „Sounds“/,
    /Imported sound sets belong to no account, so they stay on the device when you sign out or delete your account\. You can delete each of them: in the settings beside “Play”, under “Sounds”/,
  ],
  [
    'clearing the site data deletes them too, for good',
    /Importierte Klangsets gehen dabei immer verloren/,
    /Imported sound sets are always lost when you do/,
  ],
]

describe.each<[string, Lang]>([
  ['German', 'de'],
  ['English', 'en'],
])('the privacy policy in %s', (_, lang) => {
  const at = lang === 'de' ? 1 : 2

  it.each(NO_LONGER_TRUE)('P8: it no longer says that %s', (...said) => {
    expect(words(policy(lang))).not.toContain(said[at])
    // Not for want of words: the text is there, and has a section about accounts.
    expect(section(lang, ACCOUNT[lang])).not.toBe('')
  })

  it.each(SAID_OF_ACCOUNTS)('P8: it says that %s', (...said) => {
    expect(section(lang, ACCOUNT[lang])).toMatch(said[at])
  })

  it.each(SAID_BESIDES)('P8: it says what the code does besides: %s', (...said) => {
    expect(section(lang, ACCOUNT[lang])).toMatch(said[at])
  })

  it('P8: it says in short that an account is optional, what one stores on the server, and that signing in sets a cookie', () => {
    const inShort = section(lang, { de: 'Kurz gesagt', en: 'In short' }[lang])

    expect(inShort).toMatch({ de: /ohne Benutzerkonto nutzen\. Dann bleiben .* auf deinem Gerät\./, en: /without an account\. Then .* stay on your device\./ }[lang])
    expect(inShort).toMatch({ de: /Ein Konto ist freiwillig: .* zusätzlich auf unserem Server/, en: /An account is optional: .* also store .* on our server/ }[lang])
    expect(inShort).toMatch({ de: /die Anmeldung setzt ein Cookie/, en: /signing in sets one cookie/ }[lang])
  })

  it('P8: it says what is kept where on the device: exercises, routines and the editor’s settings in IndexedDB, the device’s settings and the analytics answer in localStorage', () => {
    const onTheDevice = section(lang, DEVICE[lang])

    expect(onTheDevice).toMatch(
      {
        de: /Deine eigenen Übungen, deine Routinen und die Einstellungen des Editors speichert die App in der Datenbank deines Browsers \(IndexedDB\)/,
        en: /The app keeps your own exercises, your routines and the editor's settings in your browser's database \(IndexedDB\)/,
      }[lang],
    )
    expect(onTheDevice).toMatch(
      {
        de: /Die Einstellungen dieses Geräts \(.*\) und deine Antwort zu Web Analytics speichert sie im lokalen Speicher deines Browsers \(localStorage\)/,
        en: /It keeps this device's settings \(.*\) and your answer about Web Analytics in your browser's local storage \(localStorage\)/,
      }[lang],
    )
  })

  it.each(KEPT_ON_THE_DEVICE)('P8: it says that the device keeps %s', (...said) => {
    expect(section(lang, DEVICE[lang])).toMatch(said[at])
  })

  it.each(SAID_OF_SOUNDS)('it says that %s (rule K6)', (...said) => {
    expect(section(lang, DEVICE[lang])).toMatch(said[at])
  })

  it('it says in short that imported sound sets always stay on the device (rule K6)', () => {
    expect(section(lang, { de: 'Kurz gesagt', en: 'In short' }[lang])).toMatch(
      { de: /Klangsets, die du importierst, bleiben immer auf deinem Gerät\./, en: /Sound sets that you import always stay on your device\./ }[lang],
    )
  })

  it('P8: it says that what is on the device is sent nowhere without an account, and what an account sends to the server', () => {
    const onTheDevice = section(lang, DEVICE[lang])

    expect(onTheDevice).toMatch({ de: /Ohne Konto wird nichts davon an uns oder an Dritte übertragen/, en: /Without an account, none of this is sent to us or to anyone else/ }[lang])
    expect(onTheDevice).toMatch(
      {
        de: /Mit einem Konto überträgt die App deine Übungen, deine Routinen und die Einstellungen des Editors an unseren Server/,
        en: /With an account, the app sends your exercises, your routines and the editor's settings to our server/,
      }[lang],
    )
    expect(onTheDevice).toMatch(
      {
        de: /Die Einstellungen dieses Geräts und deine Antwort zu Web Analytics bleiben immer auf deinem Gerät\./,
        en: /This device's settings and your answer about Web Analytics always stay on your device\./,
      }[lang],
    )
  })

  it('P8: it says that clearing the device loses exercises and routines only where no account stores them', () => {
    expect(section(lang, DEVICE[lang])).toMatch(
      {
        de: /Deine eigenen Übungen und Routinen gehen dabei verloren, soweit sie nicht in einem Konto gespeichert sind\./,
        en: /Your own exercises and routines are lost when you do, unless they are stored in an account\./,
      }[lang],
    )
  })

  it('P8: its date is the day the text was last changed', () => {
    expect(words(policy(lang))).toContain({ de: 'Stand: 24. Dezember 2026', en: 'Last updated: 24 December 2026' }[lang])
  })
})
