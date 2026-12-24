import { Link } from 'react-router'
import { APP_NAME } from '../appName'
import { Button } from '../ui/Button'
import { setAnalyticsConsent, useAnalyticsConsent } from './analyticsConsent'
import { Beacon } from './Beacon'

/**
 * Loads Cloudflare Web Analytics once the visitor allows it, and asks until they answer.
 * It stays mounted on every screen, since it is also what acts on a withdrawal of consent. A screen that
 * takes the whole display sets `hidden`, which keeps only the question out of sight for that long.
 */
export function AnalyticsConsent({ hidden = false }: { hidden?: boolean }) {
  const consent = useAnalyticsConsent()
  if (consent === 'granted') return <Beacon />
  if (consent === 'denied' || hidden) return null
  return (
    <section
      aria-label="Analytics consent"
      className="mx-auto flex max-w-prose flex-wrap items-center justify-center gap-3 page-px pt-3 text-sm text-fg-muted"
    >
      <p>
        May {APP_NAME} count visits with Cloudflare Web Analytics? No cookies.{' '}
        <Link to="/privacy" className="underline">
          Details
        </Link>
      </p>
      <div className="flex gap-2">
        <Button className="min-h-11 px-4" onClick={() => setAnalyticsConsent('denied')}>
          No thanks
        </Button>
        <Button className="min-h-11 px-4" onClick={() => setAnalyticsConsent('granted')}>
          Allow
        </Button>
      </div>
    </section>
  )
}

/** The current answer and a button to change it, for the privacy policy. */
export function AnalyticsChoice({ lang }: { lang: 'de' | 'en' }) {
  const consent = useAnalyticsConsent()
  const text = TEXT[lang]
  const allowed = consent === 'granted'
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p>{allowed ? text.on : consent === 'denied' ? text.off : text.unanswered}</p>
      <Button className="min-h-11 px-4" onClick={() => setAnalyticsConsent(allowed ? 'denied' : 'granted')}>
        {allowed ? text.withdraw : text.allow}
      </Button>
    </div>
  )
}

const TEXT = {
  de: {
    on: 'Du hast Web Analytics erlaubt.',
    off: 'Du hast Web Analytics abgelehnt.',
    unanswered: 'Du hast noch nicht entschieden.',
    withdraw: 'Einwilligung widerrufen',
    allow: 'Erlauben',
  },
  en: {
    on: 'You allowed Web Analytics.',
    off: 'You declined Web Analytics.',
    unanswered: 'You have not decided yet.',
    withdraw: 'Withdraw consent',
    allow: 'Allow',
  },
}
