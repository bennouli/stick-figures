import type { ReactNode } from 'react'
import { APP_NAME } from '../appName'
import { AnalyticsChoice } from '../consent/AnalyticsConsent'

/** The person responsible for the app, named in the Impressum and the privacy policy. */
const OPERATOR = {
  name: 'Benno Selig',
  street: 'Grazer Damm 113',
  city: '12157 Berlin',
  country: { de: 'Deutschland', en: 'Germany' },
  email: 'bennouli@pm.me',
}

const DOMAIN = 'gruv.app'
const LAST_UPDATED = { de: '24. Dezember 2026', en: '24 December 2026' }

type Lang = keyof typeof LAST_UPDATED

export function Impressum() {
  return (
    <LegalPage
      de={
        <>
          <h2 className="text-2xl font-bold">Impressum</h2>
          <Section title="Angaben gemäß § 5 DDG">
            <Address lang="de" />
          </Section>
          <Section title="Kontakt">
            <p>
              E-Mail: <Email />
            </p>
          </Section>
          <Section title="Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV">
            <Address lang="de" />
          </Section>
          <Section title="Hinweis">
            <p>
              {APP_NAME} ({DOMAIN}) ist ein privates, nicht-kommerzielles Projekt. Die App zeigt keine Werbung und verkauft nichts.
            </p>
          </Section>
        </>
      }
      en={
        <>
          <h2 className="text-2xl font-bold">Legal notice</h2>
          <Section title="Information according to § 5 DDG">
            <Address lang="en" />
          </Section>
          <Section title="Contact">
            <p>
              Email: <Email />
            </p>
          </Section>
          <Section title="Responsible for the content according to § 18 (2) MStV">
            <Address lang="en" />
          </Section>
          <Section title="Note">
            <p>{APP_NAME} ({DOMAIN}) is a private, non-commercial project. The app shows no ads and sells nothing.</p>
          </Section>
        </>
      }
    />
  )
}

export function Privacy() {
  return (
    <LegalPage
      de={
        <>
          <h2 className="text-2xl font-bold">Datenschutzerklärung</h2>
          <Section title="Kurz gesagt">
            <p>
              Du kannst {APP_NAME} ohne Benutzerkonto nutzen. Dann bleiben deine Übungen, Routinen und Einstellungen auf deinem Gerät. Ein Konto
              ist freiwillig: Mit einem Konto speichern wir deine Übungen, deine Routinen und die Einstellungen des Editors zusätzlich auf unserem
              Server, damit du sie auf all deinen Geräten hast, und die Anmeldung setzt ein Cookie. Klangsets, die du importierst, bleiben immer
              auf deinem Gerät. Beim Laden der App verarbeitet unser Hosting-Anbieter technisch notwendige Daten. Besuche zählen wir mit
              Cloudflare Web Analytics nur, wenn du es erlaubst.
            </p>
          </Section>

          <Section title="Verantwortlicher">
            <Address lang="de" />
            <p>
              E-Mail: <Email />
            </p>
          </Section>

          <Section title="Hosting und Server-Logs">
            <p>
              Die App wird bei Cloudflare, Inc. (USA) gehostet. Wenn du die App aufrufst, verarbeitet Cloudflare die Daten, die dein Browser dabei
              automatisch sendet: IP-Adresse, Datum und Uhrzeit, aufgerufene Adresse, Referrer sowie Browser und Betriebssystem (User-Agent).
              Cloudflare braucht diese Daten, um die App auszuliefern und den Betrieb abzusichern, und speichert sie in Server-Logs für einen
              begrenzten Zeitraum.
            </p>
            <p>
              Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse liegt darin, die App zuverlässig und sicher
              bereitzustellen. Mit Cloudflare besteht ein Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO. Daten können dabei in die USA
              übermittelt werden. Cloudflare ist nach dem EU-U.S. Data Privacy Framework zertifiziert (Art. 45 DSGVO); zusätzlich gelten
              EU-Standardvertragsklauseln. Mehr dazu in der <ExternalLink href={CLOUDFLARE_PRIVACY}>Datenschutzerklärung von Cloudflare</ExternalLink>.
            </p>
          </Section>

          <Section title="Web Analytics (nur mit Einwilligung)">
            <p>
              Wenn du es erlaubst, lädt die App ein Skript von Cloudflare Web Analytics. Damit sehen wir, wie oft die App aufgerufen wird, welche
              Seiten geöffnet werden und wie schnell sie laden. Erfasst werden Zeitpunkt, aufgerufene Seite (ohne URL-Parameter), Referrer, Land,
              Browser, Betriebssystem und Gerätetyp sowie Messwerte zur Ladezeit. Beim Laden des Skripts und beim Senden der Messwerte überträgt
              dein Browser wie bei jedem Aufruf deine IP-Adresse und den User-Agent an Cloudflare. Cloudflare setzt dafür keine Cookies, speichert
              nichts auf deinem Gerät und bildet nach eigenen Angaben keinen Fingerabdruck aus IP-Adresse oder User-Agent. Einzelne Besucher
              werden nicht wiedererkannt: Als Besuch zählt ein Seitenaufruf, der von einer anderen Website oder einem direkten Link kommt.
            </p>
            <p>
              Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG). Für den Anbieter, den Auftragsverarbeitungsvertrag
              und die Übermittlung in die USA gilt dasselbe wie beim Hosting. Du kannst deine Einwilligung jederzeit hier widerrufen; die
              Verarbeitung bis dahin bleibt rechtmäßig.
            </p>
            <AnalyticsChoice lang="de" />
          </Section>

          <Section title="Benutzerkonto (freiwillig)">
            <p>
              Ein Konto ist freiwillig. Ohne Konto bleibt alles wie bisher auf deinem Gerät. Mit einem Konto gleicht die App deine Übungen und
              Routinen zwischen deinen Geräten ab. Du meldest dich mit deiner E-Mail-Adresse an und bekommst dafür einen sechsstelligen Code per
              E-Mail. Ein Passwort gibt es nicht.
            </p>
            <p>Für ein Konto speichern wir:</p>
            <List>
              <li>deine E-Mail-Adresse;</li>
              <li>
                deine eigenen Übungen und Routinen, zu jeder Routine, ob sie weiterläuft, und die zwei Einstellungen des Editors (Pausen automatisch
                auffüllen, getrennte Stimmen für Hände und Füße), jeweils mit dem Zeitpunkt, zu dem sie gespeichert wurden;
              </li>
              <li>
                wie viel dein Konto enthält und wie viele Änderungen es an dem Tag übernommen hat, an dem zuletzt welche gesendet wurden, weil
                beides begrenzt ist;
              </li>
              <li>
                deine Anmeldung auf jedem deiner Geräte (die Sitzung), mit der IP-Adresse und der Kennung des Browsers (User-Agent), wie die
                Anmelde-Bibliothek sie beim Anmelden festhält;
              </li>
              <li>
                damit Anmeldecodes nicht beliebig oft angefordert oder ausprobiert werden können: wie oft und wann zuletzt von einer IP-Adresse ein
                Code angefordert oder eingegeben oder eine andere Anfrage zu einem Konto gestellt wurde, und die Zeitpunkte, zu denen Codes an deine
                E-Mail-Adresse geschickt wurden, jeweils mit der IP-Adresse, von der aus der Code angefordert wurde, diese nicht im Klartext,
                sondern als Hash mit einem geheimen Schlüssel.
              </li>
            </List>
            <p>
              Beim Anmelden wird ein Cookie gesetzt. Es ist nötig, damit die Anmeldung funktioniert: Es hält dich auf diesem Gerät angemeldet. Für
              etwas anderes wird es nicht verwendet, und ein weiteres Cookie setzt die App nicht.
            </p>
            <p>
              Gespeichert wird das alles bei Cloudflare, in einer Datenbank, die in der EU geführt wird. Den Anmeldecode verschickt der E-Mail-Dienst
              von Cloudflare, der dafür deine E-Mail-Adresse und den Code erhält. Cloudflare ist derselbe Anbieter, der auch die App ausliefert
              (siehe „Hosting und Server-Logs“).
            </p>
            <p>Wir speichern diese Daten, bis du dein Konto löschst. Manches wird früher gelöscht:</p>
            <List>
              <li>eine Sitzung, wenn du dich abmeldest, und sonst spätestens 90 Tage nach ihrer letzten Benutzung;</li>
              <li>
                nach 30 Tagen: der Vermerk, dass eine Übung oder Routine gelöscht wurde (ihr Inhalt wird sofort gelöscht), und der Vermerk, dass
                eine Änderung übernommen wurde;
              </li>
              <li>
                nach einem Tag: was das Anfordern eines Codes hinterlässt, auch wenn sich danach niemand anmeldet, also der unbenutzte Code und die
                Aufzeichnungen über Anfragen und verschickte Codes.
              </li>
            </List>
            <p>
              Was nach einer Frist gelöscht wird, entfernt ein Aufräumen, das einmal am Tag läuft. Es kann deshalb jeweils bis zu einem Tag länger
              dauern. In den Sicherungen, die Cloudflare von der Datenbank anlegt, bleiben gelöschte Daten bis zu 30 Tage länger erhalten.
            </p>
            <p>
              Dein Konto und alles, was dafür gespeichert ist, kannst du jederzeit selbst löschen: in der App, auf der Kontoseite. Das löscht es
              sofort, auch die unbenutzten Codes und die Aufzeichnung der an deine Adresse verschickten Codes. Nur was pro IP-Adresse gezählt wird und
              dass ein Code verschickt wurde, ohne deine E-Mail-Adresse, bleibt, bis das Aufräumen es entfernt: Es gehört zu keinem Konto.
            </p>
          </Section>

          <Section title="Speicherung auf deinem Gerät">
            <p>
              Deine eigenen Übungen, deine Routinen und die Einstellungen des Editors speichert die App in der Datenbank deines Browsers
              (IndexedDB), dazu zu jeder Routine, ob sie weiterläuft. Wenn du dich anmeldest, merkt sie sich dort auch, mit welchem Konto dieses
              Gerät verbunden ist (seine E-Mail-Adresse und seine Kennung), und den Stand von Anmeldung und Abgleich. Meldest du dich dann mit
              einem anderen Konto an, merkt sie sich auch dessen E-Mail-Adresse und Kennung, bis du dich für eines der beiden entschieden hast.
              Die Einstellungen dieses Geräts (zum Beispiel Tempo und Takt des Metronoms und wie Übungen abgespielt werden: Einzähler,
              Schleife, stumm geschaltete Instrumente, Lautstärke und das gewählte Klangset) und deine Antwort zu Web Analytics speichert sie im
              lokalen Speicher deines Browsers (localStorage). Damit die App offline funktioniert, legt sie außerdem ihre eigenen Dateien im
              Cache des Browsers ab (Service Worker). Ohne Konto wird nichts davon an uns oder an Dritte übertragen, und wir haben keinen Zugriff
              darauf. Mit einem Konto überträgt die App deine Übungen, deine Routinen und die Einstellungen des Editors an unseren Server (was
              genau, steht unter „Benutzerkonto“). Die Einstellungen dieses Geräts und deine Antwort zu Web Analytics bleiben immer auf deinem
              Gerät.
            </p>
            <p>
              Klangsets, die du importierst, speichert die App nur auf diesem Gerät, in einer eigenen Datenbank deines Browsers (IndexedDB): die
              Klänge, den Namen und den Lizenztext. Die Dateien, die du dafür auswählst, liest und verarbeitet sie auf deinem Gerät. Weder
              die Dateien noch die Klangsets werden je hochgeladen oder abgeglichen, auch nicht mit einem Konto. Die eingebauten Klänge gehören
              zu den Dateien der App. Zum Abspielen und beim Importieren wird nichts von Dritten geladen, auch nicht, wenn in einer Datei eine
              Internetadresse steht. Importierte Klangsets gehören zu keinem Konto und bleiben deshalb auf dem Gerät, wenn du dich abmeldest
              oder dein Konto löschst. Du kannst jedes einzeln löschen: in den Einstellungen neben „Play“, unter „Sounds“.
            </p>
            <p>
              Wenn du einen Anmeldecode anforderst, merkt sich die App im lokalen Speicher außerdem die E-Mail-Adresse, an die er geschickt
              wird, und wie weit du damit bist: wann du ihn angefordert hast, wie oft er falsch eingegeben wurde und, wenn du damit dein Konto
              löschst, um welches Konto es geht. So kannst du den Code auch dann noch eingeben, wenn die App zwischendurch neu startet. Sie
              löscht das, sobald der richtige Code eingegeben ist, du abbrichst oder dieses Gerät nicht mehr mit seinem Konto verbunden ist
              (zum Beispiel, weil du dich abgemeldet hast). Ein Code gilt 5 Minuten; ist er abgelaufen, löscht sie es spätestens, wenn die App
              das nächste Mal startet.
            </p>
            <p>
              Diese Speicherung ist unbedingt erforderlich, damit die App die von dir gewünschten Funktionen bereitstellen kann (§ 25 Abs. 2 Nr.
              2 TDDDG). Du kannst die Daten jederzeit löschen, indem du die Websitedaten in deinem Browser löschst oder die App von deinem Gerät
              entfernst. Deine eigenen Übungen und Routinen gehen dabei verloren, soweit sie nicht in einem Konto gespeichert sind.
              Importierte Klangsets gehen dabei immer verloren.
            </p>
          </Section>

          <Section title="Link zu GitHub">
            <p>
              Die App verlinkt auf ihren Quellcode bei GitHub. Erst wenn du den Link antippst, öffnet sich die Seite von GitHub; dann gilt die{' '}
              <ExternalLink href={GITHUB_PRIVACY}>Datenschutzerklärung von GitHub</ExternalLink>.
            </p>
          </Section>

          <Section title="Deine Rechte">
            <p>
              Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art.
              18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen die Verarbeitung (Art. 21). Schreib dazu eine E-Mail an <Email />.
              Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO).
            </p>
          </Section>

          <p className="text-fg-muted">Stand: {LAST_UPDATED.de}</p>
        </>
      }
      en={
        <>
          <h2 className="text-2xl font-bold">Privacy policy</h2>
          <Section title="In short">
            <p>
              You can use {APP_NAME} without an account. Then your exercises, routines and settings stay on your device. An account is optional:
              with one, we also store your exercises, your routines and the editor's settings on our server, so that you have them on all your
              devices, and signing in sets one cookie. Sound sets that you import always stay on your device. When the app loads, our hosting
              provider processes technically necessary data. We count visits with Cloudflare Web Analytics only if you allow it.
            </p>
          </Section>

          <Section title="Controller">
            <Address lang="en" />
            <p>
              Email: <Email />
            </p>
          </Section>

          <Section title="Hosting and server logs">
            <p>
              The app is hosted by Cloudflare, Inc. (USA). When you open the app, Cloudflare processes the data your browser sends automatically: IP
              address, date and time, the address requested, the referrer, and your browser and operating system (user agent). Cloudflare needs this
              data to deliver the app and to keep it secure, and keeps it in server logs for a limited time.
            </p>
            <p>
              The legal basis is Art. 6(1)(f) GDPR. Our legitimate interest is to provide the app reliably and securely. We have a data processing
              agreement with Cloudflare under Art. 28 GDPR. Data may be transferred to the USA. Cloudflare is certified under the EU-U.S. Data Privacy
              Framework (Art. 45 GDPR), and the EU Standard Contractual Clauses apply in addition. See{' '}
              <ExternalLink href={CLOUDFLARE_PRIVACY}>Cloudflare's privacy policy</ExternalLink>.
            </p>
          </Section>

          <Section title="Web Analytics (only with your consent)">
            <p>
              If you allow it, the app loads a script from Cloudflare Web Analytics. It shows us how often the app is opened, which pages are
              opened and how fast they load. It records the time, the page (without URL parameters), the referrer, the country, browser, operating
              system and device type, and load-time measurements. When the script loads and when it sends the measurements, your browser
              transmits your IP address and user agent to Cloudflare, as with any request. Cloudflare sets no cookies for this, stores nothing on
              your device and, by its own account, builds no fingerprint from the IP address or user agent. Individual visitors are not
              recognised again: a visit is a page view that comes from another website or a direct link.
            </p>
            <p>
              The legal basis is your consent (Art. 6(1)(a) GDPR, § 25(1) TDDDG). The provider, the data processing agreement and the transfer to
              the USA are the same as for hosting. You can withdraw your consent here at any time; processing up to then remains lawful.
            </p>
            <AnalyticsChoice lang="en" />
          </Section>

          <Section title="Account (optional)">
            <p>
              An account is optional. Without one, everything stays on your device as before. With an account, the app keeps your exercises and
              routines in sync between your devices. You sign in with your email address and a six-digit code that is sent to it. There is no
              password.
            </p>
            <p>For an account we store:</p>
            <List>
              <li>your email address;</li>
              <li>
                your own exercises and routines, for each routine whether it keeps running, and the editor's two settings (autofill rests, separate
                hand and feet voices), each with the time it was saved;
              </li>
              <li>
                how much your account holds, and how many changes it took over on the day when some were last sent, because both are limited;
              </li>
              <li>
                your sign-in on each of your devices (the session), with the IP address and the browser's identification (user agent) as the
                sign-in library records them when you sign in;
              </li>
              <li>
                so that sign-in codes cannot be asked for or tried without limit: how often and when last an IP address asked for a code, entered
                one or made another request about an account, and the times at which codes were sent to your email address, each with the IP
                address that asked for the code, not in the clear but as a hash with a secret key.
              </li>
            </List>
            <p>
              Signing in sets one cookie. It is needed for signing in to work: it keeps you signed in on this device. It is not used for anything
              else, and the app sets no other cookie.
            </p>
            <p>
              All of this is stored at Cloudflare, in a database that is kept in the EU. The sign-in code is sent by Cloudflare's email service,
              which is given your email address and the code for that. Cloudflare is the same provider that delivers the app (see “Hosting and
              server logs”).
            </p>
            <p>We keep this data until you delete your account. Some of it is deleted sooner:</p>
            <List>
              <li>a session when you sign out, and otherwise at the latest 90 days after it was last used;</li>
              <li>
                after 30 days: the mark that an exercise or routine was deleted (its content is deleted at once), and the note that a change was
                applied;
              </li>
              <li>
                after a day: what asking for a code leaves behind even when nobody signs in afterwards, which is the unused code and the records of
                requests and of sent codes.
              </li>
            </List>
            <p>
              What is deleted after a set time is removed by a cleanup that runs once a day, so each can take up to a day longer. Cloudflare's
              backups of the database keep deleted data for up to 30 days more.
            </p>
            <p>
              You can delete your account and everything stored for it yourself at any time: in the app, on the account page. That removes it at
              once, with the unused codes and the record of the codes sent to your address. Only what is counted per IP address, and that a
              code was sent, without your email address, stays until the cleanup removes it: it belongs to no account.
            </p>
          </Section>

          <Section title="Storage on your device">
            <p>
              The app keeps your own exercises, your routines and the editor's settings in your browser's database (IndexedDB), and for each
              routine whether it keeps running. If you sign in, it also remembers there which account this device is connected to (its email
              address and its id) and where signing in and syncing stand. If you then sign in to another account, it remembers that one's email
              address and id too, until you have chosen between the two. It keeps this device's settings (for example the metronome's tempo and
              time signature, and how exercises are played: count-in, loop, muted drums, volume and the sound set in use) and your answer about Web Analytics in your browser's local storage (localStorage). So that the app works offline, it
              also keeps its own files in the browser's cache (service worker). Without an account, none of this is sent to us or to anyone else,
              and we have no access to it. With an account, the app sends your exercises, your routines and the editor's settings to our server
              (“Account” says exactly what). This device's settings and your answer about Web Analytics always stay on your device.
            </p>
            <p>
              The app keeps sound sets that you import on this device only, in a database of their own in your browser (IndexedDB): the sounds,
              the name and the text of the licence. It reads and processes the files you choose for this on your device. Neither the
              files nor the sound sets are ever uploaded or synced, not with an account either. The built-in sounds are part of the app's own
              files. Nothing is loaded from anyone else to play or to import, not even when a file has an internet address in it. Imported sound
              sets belong to no account, so they stay on the device when you sign out or delete your account. You can delete each of them: in the settings beside “Play”, under “Sounds”.
            </p>
            <p>
              When you ask for a sign-in code, the app also remembers in local storage the email address it is sent to, and how far you have
              got: when you asked for it, how often it was entered wrong and, if you are deleting your account with it, which account that is.
              That way you can still enter the code if the app starts again in between. It deletes this once the right code has been entered,
              you cancel, or this device is no longer connected to its account (for example because you signed out). A code is valid for 5
              minutes; once it has expired, the app deletes this at the latest when it next starts.
            </p>
            <p>
              This storage is strictly necessary to provide the features you ask for (§ 25(2) no. 2 TDDDG). You can delete the data at any time
              by clearing the site data in your browser or by removing the app from your device. Your own exercises and routines are lost when you
              do, unless they are stored in an account. Imported sound sets are always lost when you do.
            </p>
          </Section>

          <Section title="Link to GitHub">
            <p>
              The app links to its source code on GitHub. GitHub's page opens only when you tap the link; from then on{' '}
              <ExternalLink href={GITHUB_PRIVACY}>GitHub's privacy statement</ExternalLink> applies.
            </p>
          </Section>

          <Section title="Your rights">
            <p>
              You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18), data
              portability (Art. 20) and to object to processing (Art. 21). To use them, email <Email />. You can also lodge a complaint with a
              data protection supervisory authority (Art. 77 GDPR).
            </p>
          </Section>

          <p className="text-fg-muted">Last updated: {LAST_UPDATED.en}</p>
        </>
      }
    />
  )
}

const CLOUDFLARE_PRIVACY = 'https://www.cloudflare.com/privacypolicy/'
const GITHUB_PRIVACY = 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement'

/** The German text, which is binding, then the English translation. */
function LegalPage({ de, en }: Record<Lang, ReactNode>) {
  return (
    <div className="flex max-w-prose flex-col gap-10 page-pad">
      <nav aria-label="Language" className="flex gap-4 text-sm text-fg-muted">
        <a className="underline" href="#de">
          Deutsch
        </a>
        <a className="underline" href="#en">
          English
        </a>
      </nav>
      <article id="de" lang="de" className="flex flex-col gap-6">
        {de}
      </article>
      <article id="en" lang="en" className="flex flex-col gap-6 border-t border-border pt-10">
        <p className="text-fg-muted">English translation. The German version is binding.</p>
        {en}
      </article>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>
}

function Address({ lang }: { lang: Lang }) {
  return (
    <address className="not-italic">
      {OPERATOR.name}
      <br />
      {OPERATOR.street}
      <br />
      {OPERATOR.city}
      <br />
      {OPERATOR.country[lang]}
    </address>
  )
}

function Email() {
  return (
    <a className="underline" href={`mailto:${OPERATOR.email}`}>
      {OPERATOR.email}
    </a>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="underline" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}
