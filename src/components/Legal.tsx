import type { ReactNode } from 'react'

/** The person responsible for the app, named in the Impressum and the privacy policy. */
const OPERATOR = {
  name: '[NAME]',
  street: '[STREET AND NUMBER]',
  city: '[POSTCODE CITY]',
  country: 'Deutschland',
  email: '[EMAIL]',
}

const LAST_UPDATED = '21. Dezember 2026'

export function Impressum() {
  return (
    <LegalPage title="Impressum">
      <Section title="Angaben gemäß § 5 DDG">
        <Address />
      </Section>
      <Section title="Kontakt">
        <p>
          E-Mail: <Email />
        </p>
      </Section>
      <Section title="Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV">
        <Address />
      </Section>
      <Section title="Hinweis">
        <p>Stick Figures ist ein privates, nicht-kommerzielles Projekt. Die App zeigt keine Werbung und verkauft nichts.</p>
      </Section>
    </LegalPage>
  )
}

export function Privacy() {
  return (
    <LegalPage title="Datenschutzerklärung">
      <Section title="Kurz gesagt">
        <p>
          Stick Figures hat keine Benutzerkonten, setzt keine Cookies und verwendet keine Analyse- oder Tracking-Dienste. Deine Übungen und
          Einstellungen bleiben auf deinem Gerät. Beim Laden der App verarbeitet nur unser Hosting-Anbieter technisch notwendige Daten.
        </p>
      </Section>

      <Section title="Verantwortlicher">
        <Address />
        <p>
          E-Mail: <Email />
        </p>
      </Section>

      <Section title="Hosting und Server-Logs">
        <p>
          Die App wird bei Vercel Inc. (USA) gehostet. Wenn du die App aufrufst, verarbeitet Vercel
          die Daten, die dein Browser dabei automatisch sendet: IP-Adresse, Datum und Uhrzeit, aufgerufene Adresse, Referrer sowie Browser und
          Betriebssystem (User-Agent). Vercel braucht diese Daten, um die App auszuliefern und den Betrieb abzusichern, und speichert sie in
          Server-Logs für einen begrenzten Zeitraum.
        </p>
        <p>
          Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse liegt darin, die App zuverlässig und sicher
          bereitzustellen. Mit Vercel besteht ein Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO. Daten können dabei in die USA
          übermittelt werden. Vercel ist nach dem EU-U.S. Data Privacy Framework zertifiziert (Art. 45 DSGVO); zusätzlich gelten
          EU-Standardvertragsklauseln. Mehr dazu in der{' '}
          <ExternalLink href="https://vercel.com/legal/privacy-policy">Datenschutzerklärung von Vercel</ExternalLink>.
        </p>
      </Section>

      <Section title="Speicherung auf deinem Gerät">
        <p>
          Deine eigenen Übungen und deine Einstellungen (zum Beispiel Tempo und Takt des Metronoms) speichert die App im lokalen Speicher deines
          Browsers (localStorage). Damit die App offline funktioniert, legt sie außerdem ihre eigenen Dateien im Cache des Browsers ab (Service
          Worker). Diese Daten werden nicht an uns oder an Dritte übertragen. Wir haben keinen Zugriff darauf.
        </p>
        <p>
          Diese Speicherung ist unbedingt erforderlich, damit die App die von dir gewünschten Funktionen bereitstellen kann (§ 25 Abs. 2 Nr. 2
          TDDDG). Du kannst die Daten jederzeit löschen, indem du die Websitedaten in deinem Browser löschst oder die App von deinem Gerät
          entfernst. Deine eigenen Übungen gehen dabei verloren.
        </p>
      </Section>

      <Section title="Link zu GitHub">
        <p>
          Die App verlinkt auf ihren Quellcode bei GitHub. Erst wenn du den Link antippst, öffnet sich die Seite von GitHub; dann gilt die{' '}
          <ExternalLink href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">
            Datenschutzerklärung von GitHub
          </ExternalLink>
          .
        </p>
      </Section>

      <Section title="Deine Rechte">
        <p>
          Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18),
          Datenübertragbarkeit (Art. 20) und Widerspruch gegen die Verarbeitung (Art. 21). Schreib dazu eine E-Mail an <Email />. Außerdem
          kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO).
        </p>
      </Section>

      <p className="text-fg-muted">Stand: {LAST_UPDATED}</p>
    </LegalPage>
  )
}

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article lang="de" className="flex max-w-prose flex-col gap-6 page-pad">
      <h2 className="text-2xl font-bold">{title}</h2>
      {children}
    </article>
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

function Address() {
  return (
    <address className="not-italic">
      {OPERATOR.name}
      <br />
      {OPERATOR.street}
      <br />
      {OPERATOR.city}
      <br />
      {OPERATOR.country}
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
