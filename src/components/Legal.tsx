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

const DOMAIN = 'stickfigures.online'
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
              {APP_NAME} hat keine Benutzerkonten und setzt keine Cookies. Deine Übungen, Routinen und Einstellungen bleiben auf deinem Gerät. Beim
              Laden der App verarbeitet unser Hosting-Anbieter technisch notwendige Daten. Besuche zählen wir mit Cloudflare Web Analytics nur, wenn
              du es erlaubst.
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

          <Section title="Speicherung auf deinem Gerät">
            <p>
              Deine eigenen Übungen, deine Routinen, deine Einstellungen (zum Beispiel Tempo und Takt des Metronoms) und deine Antwort zu Web Analytics speichert die App im lokalen Speicher
              deines Browsers (localStorage). Damit die App offline funktioniert, legt sie außerdem ihre eigenen Dateien im Cache des Browsers ab
              (Service Worker). Diese Daten werden nicht an uns oder an Dritte übertragen. Wir haben keinen Zugriff darauf.
            </p>
            <p>
              Diese Speicherung ist unbedingt erforderlich, damit die App die von dir gewünschten Funktionen bereitstellen kann (§ 25 Abs. 2 Nr.
              2 TDDDG). Du kannst die Daten jederzeit löschen, indem du die Websitedaten in deinem Browser löschst oder die App von deinem Gerät
              entfernst. Deine eigenen Übungen und Routinen gehen dabei verloren.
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
              {APP_NAME} has no user accounts and sets no cookies. Your exercises, routines and settings stay on your device. When the app loads, our
              hosting provider processes technically necessary data. We count visits with Cloudflare Web Analytics only if you allow it.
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

          <Section title="Storage on your device">
            <p>
              The app keeps your own exercises, your routines, your settings (for example the metronome's tempo and time signature) and your answer about Web
              Analytics in your browser's local
              storage (localStorage). So that the app works offline, it also keeps its own files in the browser's cache (service worker). This
              data is not sent to us or to anyone else. We have no access to it.
            </p>
            <p>
              This storage is strictly necessary to provide the features you ask for (§ 25(2) no. 2 TDDDG). You can delete the data at any time
              by clearing the site data in your browser or by removing the app from your device. Your own exercises and routines are lost when you do.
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
