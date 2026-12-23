# Sending sign-in mail from a Worker

Research note. Facts only; no recommendation. Every source below was fetched on **2026-12-23**; that is the "date checked" for every claim. Numbers are as the vendor's page worded them on that day.

Question: which services can send a sign-in code (one-time code) or link by email from a Cloudflare Worker, at no or near-zero cost until the app has revenue. Volume: a handful to a few hundred mails a month at first. The sender is in Germany/EU. The sending domain's DNS is at Cloudflare and today declares that it sends no mail: no MX records, SPF `v=spf1 -all`, DMARC `p=reject`, and an empty DKIM wildcard record (`*._domainkey`). These would be loosened for exactly one sending service.

Method: Cloudflare's and Better Auth's pages were read as raw Markdown or source (verbatim). The other vendors' pages were read by research agents, mostly as raw page source (plain HTTP requests for the pages, their Markdown versions, or the help centres' public JSON), with a verbatim quote taken for every number. Quoted strings are the vendor's wording; "..." inside a quote marks an omission. Where a vendor's page prints a date in US format, the date is given here in ISO form and not quoted. Nobody signed up anywhere, so nothing was seen from inside a dashboard: DKIM keys, selectors and tokens that a vendor generates per account are shown as patterns. Anything that could not be confirmed on a fetched page is listed under [Not verified](#not-verified) and is not stated as fact elsewhere.

## Comparison at a glance

Every cell is sourced in the service's section below. "Apex" is the bare domain (`example.com`). "Both stay" means the apex SPF record `v=spf1 -all` and the DMARC policy `p=reject` need no change for mail sent from an address on the apex.

### Cost and access

| Service | Standing free allowance | Where it ends | Card needed | Gate before mail reaches real users |
|---|---|---|---|---|
| **Cloudflare Email Service** (Beta) | None for arbitrary recipients: Workers Free sends only to verified destination addresses | Workers Paid, USD 5 a month minimum: 3,000 mails included, then USD 0.35 per 1,000 | Paid plan | No review described; unpublished starting daily quota |
| **Resend** | 3,000 a month, 100 a day, "free-forever" | `429` at the cap, nothing billed; next plan USD 20 a month | No | None: "no sandbox mode, no approval process" |
| **Postmark** | 100 a month, never expires | No overage; next plan USD 15 a month | No | Manual approval (under 24 h on weekdays); sign-up wants a work address; before approval only recipients on the own domain |
| **Amazon SES** | None that lasts (USD 200 credits, Free plan ends after 6 months) | USD 0.16 per 1,000 (Essentials) or USD 0.10 (à la carte): cents at this volume | Yes on the classic sign-up; the newer sign-up "might request payment information" (USD 1 hold) | Sandbox until a production-access request is granted (first answer within 96 h) |
| **Brevo** | 300 a day, no time limit | 1,000 queued, the rest dropped; Starter USD 9 / EUR 7 a month | No | Account approval, plus activation of transactional sending by support ticket |
| **Mailgun** | 3,000 a month, 100 a day | Stops until the next day; Basic USD 15 a month | No (pages conflict on whether a card-less account may use a custom domain) | Email and phone verification; possible business verification |
| **Mailjet** | 6,000 a month, 200 a day, no time limit | Queued up to 3 days; Starter USD 9 / EUR 8 a month | No | Possible "Test Mode" (10 an hour) until reviewed; 1,000-contact limit |
| **MailerSend** | 500 a month, 100 a day | Paused at the cap; Hobby USD 7 a month | Yes | Approval (up to 48 h); before it, 100 a month to 2 recipients |
| **Scaleway TEM** | 300 a month | Overage is billed: EUR 0.25 per 1,000 | Payment method at account creation | None found ("New users may face stricter initial limits") |
| **SMTP2GO** | 1,000 a month, 200 a day, no time limit | Rejected at the monthly cap; Starter USD 10 or 15 a month | No | Sign-up wants a work or own-domain address; account review |
| **Zoho ZeptoMail / CPaaS** | None (one sign-up credit: 10,000 mails, 100 a day, one month) | USD 2.50 per credit of 10,000 mails, valid 6 months | At purchase | Account review (about 2 business days); mobile number |

### Technical fit

| Service | How a Worker calls it | DNS records added | Apex SPF `-all` and `p=reject` | Where data is stored | Catching mail in dev and tests |
|---|---|---|---|---|---|
| **Cloudflare Email Service** | `send_email` binding, `env.EMAIL.send()`; no key, no `fetch` | MX and SPF TXT on `cf-bounce`, DKIM TXT at `cf-bounce._domainkey`; added automatically; none on the apex | Both stay | No region documented; DPA part of the agreement | `wrangler dev` and the Vite plugin simulate the binding: mail is logged and saved to files, not sent |
| **Resend** | `fetch`, JSON, bearer key, `User-Agent` required; or SDK `resend` | DKIM TXT at `resend._domainkey`; MX and SPF TXT on `send` (or two CNAMEs, `send` and `rsend`); none on the apex | Both stay (DKIM `d=` not documented) | United States; the EU (Ireland) region covers sending only | Test addresses `...@resend.dev`; no sandbox; counts against the quota |
| **Postmark** | `fetch`, JSON, `X-Postmark-Server-Token` | One DKIM TXT; optional CNAME `pm-bounces`; none on the apex | Both stay | United States only | Token `POSTMARK_API_TEST`; sandbox server |
| **Amazon SES** | `fetch` signed with AWS Signature Version 4 (for example `aws4fetch`) | Three DKIM CNAMEs; optional MAIL FROM subdomain (MX and TXT); none on the apex | Both stay | The chosen AWS Region, for example Frankfurt | Mailbox-simulator addresses (billed); no local emulator |
| **Brevo** | `fetch`, JSON, `api-key` header | Ownership TXT **on the apex**; two DKIM CNAMEs | Both stay (envelope sender is Brevo's domain; DMARC rests on DKIM) | EU (France, Germany, Belgium) | Sandbox header `X-Sib-Sandbox: drop` |
| **Mailgun** | `fetch`, multipart form, HTTP Basic | On the sending domain: SPF TXT, DKIM TXT, two MX ("virtually required") | Subdomain as sending domain: both stay. Apex as sending domain: apex SPF must gain `include:mailgun.org`, MX on the apex | EU region per domain (Ireland, Belgium) | `o:testmode` (counted); sandbox domain with 5 authorised recipients |
| **Mailjet** | `fetch`, JSON, HTTP Basic | DKIM TXT at `mailjet._domainkey`; ownership TXT `mailjet._<token>`; documented SPF include on the apex | `p=reject` stays (DKIM). SPF `-all` is not what receivers consult; effect on Mailjet's own check Not verified | EU only (Frankfurt, Belgium) | `"SandboxMode": true` |
| **MailerSend** | `fetch`, JSON, bearer key | SPF TXT on the sending domain; two DKIM CNAMEs; ownership TXT `_mailersend`; return-path CNAME `mta` | Apex as sending domain: apex SPF is expected to gain the include. `p=reject` stays | EU (Belgium); US corporation | Test domain; discard addresses |
| **Scaleway TEM** | `fetch`, JSON, `X-Auth-Token` | On the sending domain: SPF TXT, DKIM TXT at `<uuid>._domainkey`, MX (recommended), `_dmarc` | Apex as sending domain: apex SPF becomes `v=spf1 include:_spf.tem.scaleway.com -all`. `p=reject` is a documented policy | France only | None found |
| **SMTP2GO** | `fetch`, JSON, `X-Smtp2go-Api-Key` | Three CNAMEs: `em<id>`, `s<id>._domainkey`, `link`; none on the apex | Both stay; without MX, bounce notifications must be off | EU data centre (Amsterdam); New Zealand company; DPA not readable | Sandboxed API key (counts against the quota) |
| **Zoho ZeptoMail / CPaaS** | `fetch`, JSON, `Authorization: Zoho-enczapikey` | DKIM TXT and one bounce CNAME; none on the apex | Both stay | EU (Amsterdam, Dublin) when signed up on `zoho.eu`; DPA on request | Sandbox Agent |

Three patterns recur in the DNS column:

- **Records only under `_domainkey` and a bounce subdomain** (Cloudflare, Resend, Postmark, Amazon SES, SMTP2GO, Zoho; Brevo too, apart from an ownership TXT on the apex; Mailjet too, apart from an ownership TXT and the SPF include its docs ask for): the apex keeps saying "no mail from here" for SPF, and DMARC passes on the DKIM signature.
- **SPF on the sending domain itself** (Mailgun, MailerSend, Scaleway): either the apex SPF record is opened for that one service, or a subdomain is used.
- **A subdomain as sending domain fixes the `From:` address to that subdomain** for Resend, MailerSend and Scaleway; Mailgun allows an apex `From:` with a subdomain sending domain in relaxed alignment.

## What the current DNS records mean for any sender

These rules decide whether apex SPF `-all` and DMARC `p=reject` can stay. They come from the RFCs, not from a vendor.

- **DMARC passes on one aligned mechanism.** A message passes when SPF *or* DKIM passes with a domain aligned to the `From:` header domain. "a single email can contain multiple DKIM signatures, and it is considered to be a DMARC "pass" if any DKIM signature is aligned and verifies." Source: https://datatracker.ietf.org/doc/html/rfc7489 (section 3.1.1; pass rule in sections 4.2 and 6.6.2)
- **Relaxed and strict alignment.** DKIM: "In relaxed mode, the Organizational Domains of both the [DKIM]-authenticated signing domain ... and that of the RFC5322.From domain must be equal"; "In strict mode, only an exact match between both of the Fully Qualified Domain Names (FQDNs) is considered to produce Identifier Alignment." SPF: relaxed needs "the same Organizational Domain"; "In strict mode, only an exact DNS domain match is considered to produce Identifier Alignment." Both tags `adkim` and `aspf` are "OPTIONAL; default is "r"" (relaxed). Source: RFC 7489 sections 3.1.1, 3.1.2, 6.3.
- **So a DKIM signature with `d=` equal to the `From:` domain passes DMARC in both modes, whatever SPF says.** A return-path on a subdomain (for example `bounce.example.com` with `From: login@example.com`) aligns for SPF only in relaxed mode. The existing record's `adkim`, `aspf` and `sp` tags were not looked up (no DNS query was made for the domain); see Not verified.
- **SPF is checked on the envelope sender's domain, not on the `From:` header.** "SPF verifiers MUST check the "MAIL FROM" identity"; "a DNS query needs to be made for the <domain> name, querying for type TXT only."; "Each SPF record is placed in the DNS tree at the owner name it pertains to, not in a subdomain under the owner name." Source: https://www.rfc-editor.org/rfc/rfc7208.txt (sections 2.4, 4.4, 3). When a service uses its own domain or a subdomain of ours as envelope sender, the apex record `v=spf1 -all` is never the record consulted for that mail.
- **DMARC policy for a subdomain `From:`.** Receivers query the `From:` domain first and, "If the set is now empty", "the Organizational Domain in place of the RFC5322.From domain". For the `sp` tag: "If absent, the policy specified by the "p" tag MUST be applied for subdomains." Source: RFC 7489 sections 6.6.3, 6.3. A `From:` address on a subdomain therefore inherits the apex `p=reject` unless the subdomain has its own `_dmarc` record.
- **The empty DKIM wildcard does not shadow a real selector.** A wildcard answers only for names that do not exist. RFC 4592 section 2.2.1 lists responses that "would not be synthesized from any of the wildcards in the zone", for example a query for an existing name "because host1.example. exists". A selector record created at `<selector>._domainkey` (TXT or CNAME) is an existing name, so the wildcard `*._domainkey` no longer answers for it. Source: https://datatracker.ietf.org/doc/html/rfc4592 . Cloudflare's DNS docs say the same of its own resolver: "A wildcard record applies only when no exact record exists at the queried name. If a record or delegation exists, the wildcard does not apply." Source: https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/ . The wildcard keeps answering (with the empty key) for every other selector, and it does not reach selectors under a subdomain such as `<selector>._domainkey.mg.example.com`.

## Cloudflare Email Service (Email Sending, the `send_email` binding)

Two things share the binding name. **Email Routing** (inbound, forwarding) has long let a Worker send to verified destination addresses. **Email Sending** is the newer outbound product; both now sit under "Cloudflare Email Service". Docs index: https://developers.cloudflare.com/email-service/llms.txt

### Status, recipients, price

- **Beta, not generally available.** The overview page labels it: "**Email Sending** Beta sends outbound transactional emails. Available on Free and Paid plans". Source: https://developers.cloudflare.com/email-service/
- Changelog: 2026-04-16 "Email Sending now in public beta" ("Email Sending is available on the Workers paid plan"); 2026-06-08 "Authenticated SMTP submission now available in beta"; 2026-11-24 "Email Sending is now available on the Workers Free plan". The changelog has no entry announcing general availability. Source: https://developers.cloudflare.com/email-service/platform/changelog/
- Beta terms in Cloudflare's Self-Serve Subscription Agreement: "Beta Services are intended for testing purposes only"; "We may discontinue, suspend, or remove Beta Services". Source: https://www.cloudflare.com/terms/
- **Arbitrary recipients need the Workers Paid plan.** "**Workers Paid plan, with a sending domain**: Any recipient." "**Workers Free plan, with a sending domain**: Only verified destination addresses in your account." Source: https://developers.cloudflare.com/email-service/platform/limits/
- A verified destination address is one that received Cloudflare's verification mail and whose owner selected "Verify email address"; they are account-level, at most 200 per account. Sources: https://developers.cloudflare.com/email-service/configuration/destination-addresses/ , https://developers.cloudflare.com/email-service/platform/limits/
- **Price:**

  | | Outbound emails (Email Sending) |
  |---|---|
  | Workers Free | "Free, to verified destination addresses only" |
  | Workers Paid | "3,000 included per month, then $0.35 per 1,000 emails" |

  "The 3,000 included emails apply per account, per month". "Emails that hard-bounce or are otherwise accepted by Email Service count toward the quota." Sends to verified destination addresses "do not count toward the included quota." Source: https://developers.cloudflare.com/email-service/platform/pricing/
- Workers Paid costs "a minimum charge of $5 USD per month for an account". Source: https://developers.cloudflare.com/workers/platform/pricing/
- **Limits:** "New accounts start with a conservative daily quota and scale up over time based on your sending behavior, deliverability rates, and account standing." The page gives no number. At the limit the binding throws `E_DAILY_LIMIT_EXCEEDED`. 50 recipients per email; 25 MiB total message size. A higher limit is requested in the dashboard under Settings > Limits. Source: https://developers.cloudflare.com/email-service/platform/limits/
- "Can I use Email Service for marketing emails? No. Email Service supports transactional email only." Source: https://developers.cloudflare.com/email-service/reference/faq/

### How a Worker calls it

- A binding in the Wrangler configuration, no API key and no `fetch`:
  ```jsonc
  { "send_email": [{ "name": "EMAIL" }] }
  ```
  ```ts
  const response = await env.EMAIL.send({
  	to: "recipient@example.com",
  	from: "welcome@yourdomain.com",
  	subject: "Welcome to our service!",
  	html: "<h1>Welcome!</h1><p>Thanks for signing up.</p>",
  	text: "Welcome! Thanks for signing up.",
  });
  ```
  `send()` returns `{ messageId }`; failures throw an `Error` with a `code` (`E_SENDER_DOMAIN_NOT_AVAILABLE`, `E_RECIPIENT_PLAN_RESTRICTED`, `E_RECIPIENT_SUPPRESSED`, `E_RATE_LIMIT_EXCEEDED`, `E_DAILY_LIMIT_EXCEEDED`, `E_ACCOUNT_SUSPENDED`, ...). Source: https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
- The binding can be narrowed with `allowed_sender_addresses`, `allowed_destination_addresses` or `destination_address`. "The sender address must belong to an onboarded Email Service domain." Deploying needs no Email Sending permission on the API token: "The permissions that deploy any Worker, such as **Workers Scripts Edit**, are enough". Source: https://developers.cloudflare.com/email-service/configuration/send-bindings/
- Outside a Worker: REST `POST https://api.cloudflare.com/client/v4/accounts/{account_id}/email/sending/send` with `Authorization: Bearer <API_TOKEN>`, or SMTP on `smtp.mx.cloudflare.net:465`. Source: https://developers.cloudflare.com/email-service/get-started/send-emails/
- Cloudflare's own example "Email a login link" awaits `env.EMAIL.send(...)` before returning the response. Source: https://developers.cloudflare.com/email-service/examples/email-sending/magic-link/

### DNS records

- "You must be using Cloudflare DNS to use Email Service." Source: https://developers.cloudflare.com/email-service/get-started/send-emails/
- Onboarding a domain in the dashboard (Compute > Email Service > Email Sending > Onboard Domain) adds these records itself. Exactly as documented (`yourdomain.com` is the sending domain):

  | Type | Name | Value |
  |---|---|---|
  | MX | `cf-bounce.yourdomain.com` | `route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net` (priority "Assigned automatically by Cloudflare") |
  | TXT | `cf-bounce.yourdomain.com` | `v=spf1 include:_spf.mx.cloudflare.net ~all` |
  | TXT | `cf-bounce._domainkey.yourdomain.com` | `v=DKIM1; h=sha256; k=rsa; p=<public key provided by Cloudflare>` |
  | TXT | `_dmarc.yourdomain.com` | `v=DMARC1; p=reject;` — "Cloudflare adds this record only if the domain has no DMARC record. If a DMARC record already exists, Cloudflare keeps it unchanged." |

  Source: https://developers.cloudflare.com/email-service/configuration/domains/
- **Nothing is written to the apex.** "Email Sending creates DNS records on a `cf-bounce.` subdomain of your domain to handle bounce processing." "When using Email Service for sending emails, no special MX records are required on your domain." The apex SPF and MX records in the docs belong to Email Routing (inbound), which is a separate onboarding. Sources: https://developers.cloudflare.com/email-service/configuration/domains/ , https://developers.cloudflare.com/email-service/reference/postmaster/
- **Envelope sender:** "The `cf-bounce.<SENDING_DOMAIN>` subdomain (for example, `cf-bounce.example.com` or `cf-bounce.mail.example.com`) is dedicated to Cloudflare's return-path." Source: https://developers.cloudflare.com/email-service/reference/troubleshooting/
- **DKIM:** "Email Service adds DKIM signatures to outgoing emails on behalf of the customer's sending domain"; the key is published under the sending domain with selector `cf-bounce`. "Outbound emails sent through Email Service are always authenticated with both SPF and DKIM". Source: https://developers.cloudflare.com/email-service/reference/postmaster/
- **Fit with the current records:** the existing `p=reject` record is kept unchanged; Cloudflare itself says "If Email Service is the only service that sends email for the domain, keep the default `p=reject` policy." The apex `v=spf1 -all` record is not touched by onboarding. No subdomain is required for sending from `login@yourdomain.com`. The selector is fixed (`cf-bounce`) and the subdomain name is not configurable; the sending records are locked: "Email Sending records on the `cf-bounce` subdomain stay managed by Email Service for the lifetime of the domain configuration." Source: https://developers.cloudflare.com/email-service/configuration/domains/
- A subdomain can be onboarded as its own sending domain (`mail.example.com` gets `cf-bounce.mail.example.com`, `cf-bounce._domainkey.mail.example.com`, and a `_dmarc.mail.example.com` record if none exists). Cloudflare suggests separate subdomains per mail type for reputation, and lists "`yourdomain.com` for important account-related communications". Sources: https://developers.cloudflare.com/email-service/configuration/subdomains/ , https://developers.cloudflare.com/email-service/concepts/deliverability/
- Removing the domain from Email Sending "deletes the managed `MX` and SPF records on `cf-bounce.<DOMAIN>` and the DKIM record" and "leaves any DMARC record on `_dmarc.<DOMAIN>` intact." Source: https://developers.cloudflare.com/email-service/configuration/domains/

### Data location and DPA

- The Email Service docs name no region and offer no region choice for Email Sending (pages read: overview, limits, pricing, domains, logs, postmaster, FAQ). Outbound mail leaves from Cloudflare prefixes `104.30.0.0/19` and `2405:8100:c000::/38`. Source: https://developers.cloudflare.com/email-service/reference/postmaster/
- Cloudflare's Data Localization Suite compatibility table has a row for "Email Routing" (Customer Metadata Boundary: compatible) and no row for Email Sending or Email Service. Source: https://developers.cloudflare.com/data-localization/compatibility/
- **Sent mail is stored for preview by default.** "New sending domains have **Email preview** turned on automatically." "Previews cover messages sent while the setting is turned on and are retained for about seven days." It is a per-domain toggle. A sign-in code or link would be readable in the Activity log for that time unless the setting is turned off. The Activity log itself can be filtered "between 30 minutes and 30 days". Sources: https://developers.cloudflare.com/email-service/configuration/domains/ , https://developers.cloudflare.com/email-service/observability/logs/
- **DPA:** "This Data Processing Addendum, including the appendices (the "DPA"), forms part of the Main Agreement." The page gives version 6.4, effective 3 April 2026. It names the EU Standard Contractual Clauses and "Customer acknowledges that Cloudflare complies with the Data Privacy Framework"; "Cloudflare (and its sub-Processors) may process outside of the European Economic Area". Sub-processors: https://www.cloudflare.com/gdpr/subprocessors/ . Source: https://www.cloudflare.com/cloudflare-customer-dpa/ . The Self-Serve Subscription Agreement incorporates the DPA by reference "If Customer Content includes the personal data of European data subjects". Source: https://www.cloudflare.com/terms/

### Local development and tests

- "By default, `wrangler dev` simulates the email binding locally. It logs emails to the console but does not send them." "Emails are not sent. Instead, the email content is logged to the console and saved to local files for inspection." Documented output:
  ```txt
  [wrangler:info] send_email binding called with MessageBuilder:
  From: sender@yourdomain.com
  To: recipient@example.com
  Subject: Test Email

  Text: /tmp/miniflare-.../files/email-text/<message-id>.txt
  ```
- With `"remote": true` on the binding, `wrangler dev` runs the Worker locally and "send[s] actual emails through Email Service". "Remote bindings send real emails to real recipients." The get-started guide uses `remote: true`; the local-development page shows both. Source: https://developers.cloudflare.com/email-service/observability/local-development/sending/
- The same holds outside `wrangler dev`: "You can use local bindings in `wrangler dev` and the Cloudflare Vite plugin." The table row "Email Bindings" shows local support and remote binding connections both as supported, with the note "Local simulation logs outgoing emails and saves message content and attachments to local files without delivering them." Source: https://developers.cloudflare.com/workers/development-testing/bindings-per-env/
- On the Workers Free plan, real sends to verified destination addresses are free and do not count toward quotas, so one's own mailbox can be the test recipient. Source: https://developers.cloudflare.com/email-service/configuration/destination-addresses/
- No test or sandbox recipient addresses (accepted-but-not-delivered) are documented on the pages read.

### Deliverability and hurdles

- No sign-up review or production-access request is described; the gate is the plan (Workers Paid) plus the unpublished starting daily quota above.
- "Include both HTML and plain text versions of a complete message. A short plain-text message with a single bare link is more likely to be rejected." "Do not use preview or app-builder hosting domains in links". Source: https://developers.cloudflare.com/email-service/concepts/deliverability/
- Email Service runs its own spam check after accepting a send: status "**Spam rejected**: Email Sending accepted the message through the API, then rejected it during a spam check before delivery." Such a send has already returned a `messageId` to the Worker. Source: https://developers.cloudflare.com/email-service/observability/logs/
- New domains: "If your domain is new or has a low sending volume, inbox placement problems are common during an initial period while you build a sending history." Targets: "Delivery rate >95%", "Hard bounce rate < 2%", "Complaint rate < 0.1%". `E_ACCOUNT_SUSPENDED`: "Account paused because of poor sending reputation". Sources: https://developers.cloudflare.com/email-service/concepts/deliverability/ , https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
- **Suppression after a bounce:** a hard bounce where "The recipient mailbox or domain does not exist" creates a suppression with "No expiration"; other hard bounces "7 days"; soft bounces "24 hours by default"; spam complaints "No expiration". Entries are per sending domain and can be deleted through the dashboard or API unless `read_only`. With the default setting, a send to a suppressed address throws `E_RECIPIENT_SUPPRESSED`. Source: https://developers.cloudflare.com/email-service/concepts/suppressions/
- The pages read describe no open or click tracking and no link rewriting.

## Brevo

The pricing page is rendered by script; prices come from the page's raw HTML, Brevo's `pricing.md` and its pricing JSON.

### Free tier

- "The Free plan includes 300 email sends per day. The daily limit resets every day, and unused emails do not roll over to the next day." "No. The Free plan has no time limit." Source: https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan
- The cap is shared: "Email volume includes campaign and transactional emails." Source: https://www.brevo.com/pricing/see-all-features/
- "Free forever, no credit card needed". Source: https://www.brevo.com/pricing/
- At the cap: "Transactional emails: once you reach your daily limit, up to 1,000 additional emails are held in a retry queue. Emails beyond this queue are not delivered." Source: help article 208580669 above.
- **Branding:** "Emails sent from the Free plan always include the Sent with Brevo sticker." (Whether that covers raw HTML sent through the API: Not verified.) Source: same article.
- Inactivity: "Free plan accounts that are not used for 4 months will be automatically deleted."; "any account with automatic activities (such as automations or transactional emails) is considered active". Source: https://help.brevo.com/hc/en-us/articles/4410311028626-About-the-deletion-of-inactive-Free-plan-accounts
- Cheapest paid plan: "Starter: $9 per month in USD", "From 5,000 emails per month"; EUR 7.00 per month in `pricing.md`; "The Starter plan includes no daily sending limit". Removing the logo on Starter is an add-on: "$9 per month". Sources: https://www.brevo.com/pricing/ , https://www.brevo.com/pricing.md , https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans , https://help.brevo.com/hc/en-us/articles/4409354969746-Customize-your-plan-with-add-ons

### How a Worker calls it

- "POST https://api.brevo.com/v3/smtp/email", JSON body, header `api-key`. Needs `sender`, `to`, `subject` and one of `htmlContent`, `textContent`, `templateId` ("You can only pick one of the three body types per request."). Success is `201` with `messageId`. Sources: https://developers.brevo.com/reference/send-transac-email.md , https://developers.brevo.com/docs/send-a-transactional-email.md
- SDK `@getbrevo/brevo` (6.5.0): README lists "Cloudflare Workers" under runtime compatibility; `package.json` has `"dependencies": {}` and it uses the global `fetch`. Not run in a Worker here. Source: https://github.com/getbrevo/brevo-node
- **IP blocking of API keys turns itself on.** "When you first use an API key, Brevo automatically authorizes the IP addresses that make API calls." "If no new IPs are detected for 30 days, Brevo automatically: Activates the blocking of unknown IP addresses. Blocks all API calls from unknown IP addresses." It can be switched off: "Deactivate the automatic IP blocking to allow all IP addresses again." Source: https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security
- Idle keys: "a key is deactivated if it hasn't made a successful API call in 90 days." Source: https://help.brevo.com/hc/en-us/articles/40159485019794-Create-and-manage-your-API-keys

### DNS records

Brevo documents a classic flow and a new "domain setup flow" that is "being gradually rolled out and is only available to some accounts". Which one a new account gets was not seen.

| Type | Name | Value pattern |
|---|---|---|
| TXT | apex (`@`) | "Brevo code", sample `brevo-code:e760f020e6d438149540cfc757e99b5a` (ownership check; classic flow) |
| CNAME ×2 | `brevo1._domainkey`, `brevo2._domainkey` | targets shown only in the account (newer DKIM form, 2048-bit, rotated by Brevo) |
| or TXT | `mail._domainkey` | `k=rsa;p=...` (older DKIM form) |
| TXT | `_dmarc` | Brevo's own value is `v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com`; an existing record can stay if the domain is authenticated manually |

Sources: https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC , https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication

- **Envelope sender is Brevo's domain:** "By default, Brevo uses its own domains for tracking links, bounce handling, and the return-path in your emails (such as brevosend.com)." Source: https://help.brevo.com/hc/en-us/articles/35946791638802-FAQs-About-branded-subdomains
- **No SPF or MX is asked for on a shared IP:** "The SPF and MX records are not required to authenticate a domain. We only provide these records when setting up a dedicated IP." Source: article 12163873383186 above.
- **DMARC then rests on DKIM:** "SPF still passes but is no longer aligned with your domain, so DMARC depends on DKIM alone. Keep your DKIM records in place, especially if your DMARC policy is set to quarantine or reject." Source: https://help.brevo.com/hc/en-us/articles/39952969613970-Remove-the-branded-subdomain-from-your-domain
- **`p=reject` is accepted**, with an order: "If your sender domain has a DMARC policy of p=quarantine or p=reject, you need to authenticate your domain before creating a sender." Brevo recommends a `rua` tag ("your domain should have a single DMARC record with a rua tag"). Source: article 16045394674066 above.
- **Fit:** apex SPF `-all` is not consulted (envelope sender is `brevosend.com`); `p=reject` can stay with DKIM on the apex; the one apex record is the ownership TXT. The `From:` address must be exactly on the authenticated domain: for a subdomain sender under an apex-only authentication "the sender domain will be replaced with the brevosend.com domain." Source: https://help.brevo.com/hc/en-us/articles/35852083084178-Domain-setup-for-better-email-deliverability
- Cloudflare specifics from Brevo: "deactivate the Proxy status toggle" on the DKIM CNAMEs and "deactivate CNAME flattening in Cloudflare. If CNAME flattening is activated, Cloudflare converts the record to a TXT record, and DKIM authentication will fail." Source: article 12163873383186 above.

### Data location and DPA

- "The hosting servers on which Brevo processes and stores its databases are all located within the European Union, on our own servers, on Google Cloud. We are using OVH as primary hosting provider in France and Germany only. Data is stored on Google Cloud in Belgium." Source: https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location
- Brevo is a French company (Paris); "For Users incorporated in Germany, Switzerland or Austria ... Brevo GmbH ... Berlin, Germany ... is the signatory and billing entity". The DPA is Appendix 3 of the terms and "is part of the Terms of Service between You and Us"; transfers outside the EEA rely on "Standard Contractual Clauses and supplementary measures" and "the EU-US Data Privacy Framework for transfers to the US". Listed US sub-processors include Cloudflare (CDN and WAF), Zendesk (support) and Omni (dashboards). Source: https://www.brevo.com/legal/termsofuse/
- Logs: "Transactional logs and email previews are stored indefinitely by default." The same article also says "Never store previews (selected by default)" and recommends that option for "authentication codes"; the two statements conflict (Not verified). Source: https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews

### Local development and tests

- Sandbox flag in the JSON body: `"headers": { "X-Sib-Sandbox": "drop" }`. "No emails are sent to recipients. No email logs are created in your Brevo account. You receive a success response". "Sandbox mode only validates the API request format." No test recipient addresses are documented. Source: https://developers.brevo.com/docs/using-sandbox-mode.md

### Deliverability and hurdles

- **Approval:** "Once we approve your account for sending, you can start sending up to 300 emails per day." Source: https://www.brevo.com/pricing/
- **Transactional sending is activated separately, by ticket:** "Transactional email sending requires a separate activation step from Brevo. If you've never sent transactional emails from your account, contact our support team by creating a ticket from your account to request activation." Source: https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP
- **Tracking is on by default and rewrites links:** "By default, Brevo embeds a tracking pixel in your emails to measure opens, and uses individualized links to measure clicks", for "Transactional email via SMTP or API" too; "Brevo uses link redirection to track clicks." The documented controls are anonymised tracking and, on Enterprise only, pixel removal ("Click tracking is unchanged."). No documented way to switch link rewriting off was found. Sources: https://help.brevo.com/hc/en-us/articles/37113920427922-About-email-tracking-pixels-and-the-CNIL-recommendation-in-Brevo , https://help.brevo.com/hc/en-us/articles/209421325-Why-is-the-URL-of-my-links-different-from-what-I-have-chosen , https://developers.brevo.com/reference/send-transac-email.md
- "Brevo includes a mandatory list-unsubcribe header in all emails, which may result in an Unsubscribe link being displayed by some email providers." Source: https://help.brevo.com/hc/en-us/articles/7922954371858-What-is-a-transactional-email
- Shared IPs by default; dedicated IPs "in the Professional and Enterprise plans". Hard bounces: "we automatically blocklist email addresses that hard bounce". Sources: https://help.brevo.com/hc/en-us/articles/209466865-Differences-between-a-shared-IP-and-a-dedicated-IP , https://help.brevo.com/hc/en-us/articles/209435165-What-are-soft-bounces-and-hard-bounces-in-email

## Mailgun (Sinch)

Help-centre pages returned HTTP 403 to the fetch tool; the same articles were read through the help centre's public JSON API. Several official pages contradict each other; those are marked.

### Free tier

- Free: $0/mo, "3,000 emails/mo included", "100 emails per day", "1 custom sending domain", "1 API key", "1 day log retention". Source: https://www.mailgun.com/pricing/
- "Mailgun's Free plan requires no credit card". Source: https://help.mailgun.com/hc/en-us/articles/203068914-What-does-the-Free-plan-offer
- **Conflict on custom domains without a card.** One article: "If you're on the Free plan without credit card information present or using your sandbox domain for testing, you're restricted to sending just to Authorized Recipients." The docs FAQ: "(Free accounts do not include the ability to create a custom domain)". The pricing page and the Free-plan article say one custom domain and no card. Sources: https://help.mailgun.com/hc/en-us/articles/217531258-Authorized-Recipients , https://documentation.mailgun.com/docs/mailgun/faq/faqs
- At the cap: "Mailgun stops sending until the next day or you upgrade to a paid plan." (from an integration guide). Source: https://help.mailgun.com/hc/en-us/articles/43583501539355-Mailgun-Integration-Guide-Replit-AI-Powered-Email-Setup
- Cheapest paid plan: Basic, "Starting at $15/mo", "10,000 emails/mo included", "No daily email limit"; overage "from $1.80 / 1,000 emails" and "Extra usage cannot be deactivated." Sources: https://www.mailgun.com/pricing/ , https://help.mailgun.com/hc/en-us/articles/6745531451547-What-happens-if-I-send-more-emails-than-my-monthly-plan-provides

### How a Worker calls it

- `POST https://api.eu.mailgun.net/v3/{domain_name}/messages` for an EU-region domain (`api.mailgun.net` for US). "HTTP Basic Auth: Username: api Password: YOUR_API_KEY". Body: "multipart/form-data required", fields `from`, `to`, and one of `text`, `html`, `amp-html`, `template`. Success: 200 with `{"id": ..., "message": "Queued. Thank you."}`. Sources: https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/messages/post-v3--domain-name--messages , https://documentation.mailgun.com/docs/mailgun/api-reference/mg-auth
- Mailgun's own edge-runtime example uses plain `fetch` with `FormData` and `btoa`: "Mailgun's Messages API requires FormData encoding, not JSON." Source: https://help.mailgun.com/hc/en-us/articles/43654346999963-Supabase-Integration-Guide-Create-Mailgun-Edge-Functions
- A domain sending key can only send: "Domain Sending Keys are API keys that only allow sending messages via a POST call on /messages and /messages.mime endpoints for the domain in which they are created for." Source: mg-auth page above.
- SDK `mailgun.js` 14.1.2 depends on `axios`, `base-64`, `url-join`; README: "This can be used in node or in the browser". Since 12.1.0 a `useFetch` option exists "for use in environments that do not support `XMLHttpRequest`". The README does not mention Workers; a repo collaborator wrote in issue 341 on 2025-10-30 that it works in a Worker with `useFetch: true`. Sources: https://github.com/mailgun/mailgun.js , https://github.com/mailgun/mailgun.js/issues/341
- Rate limit: "/messages 80,000 API calls per 10 seconds, per account". Source: https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview

### DNS records

For a sending domain `mg.example.com` (the API's example) the records are:

| Type | Name | Value pattern | Needed for |
|---|---|---|---|
| TXT | `mg.example.com` (the sending domain itself) | `v=spf1 include:mailgun.org ~all` | sending |
| TXT | `<selector>._domainkey.mg.example.com` (examples: `mx`, `pic`, `krs`, `smtp`, `mailo`; "only use the value Mailgun has assigned for your domain") | `k=rsa; p=...` | sending |
| MX ×2 | `mg.example.com` | `10 mxa.mailgun.org`, `10 mxb.mailgun.org` (EU: `mxa.eu.mailgun.org`, `mxb.eu.mailgun.org`) | receiving, and bounce tracking |
| CNAME | `email.mg.example.com` | `mailgun.org` (EU: `eu.mailgun.org`) | open and click tracking only |

Sources: https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/domains/get-v4-domains--name- , https://help.mailgun.com/hc/en-us/articles/15585722150299-Cloudflare-DNS-Setup-Guide , https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview

- "While the two TXT records (SPF and DKIM) are all that's required to send messages via Mailgun, you do also have the option to add MX and CNAME records". But: "Though the MX records are "technically optional" for using Mailgun's system, they are "virtually required" for optimal email deliverability", and delayed bounces are tracked "only if the domain that the email message was sent from has MX records pointing to Mailgun". Sources: https://help.mailgun.com/hc/en-us/articles/360011565514-DNS-frequently-asked-questions , Cloudflare guide above, https://documentation.mailgun.com/docs/mailgun/user-manual/tracking-messages/tracking-failures
- SPF qualifier: "If desired, you may use -all (hard fail) instead of ~all (soft fail). Using either will have no impact on the domain's verification status". Source: Cloudflare guide above.
- **Envelope sender is the sending domain itself** (`bounce+...@<sending domain>`): "The mail-from host will remain the domain name being created, not the root domain." Source: https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/domains/post-v4-domains
- **DKIM authority** is the sending domain by default ("Domain's authority is set to itself by default."); the root domain can be made the DKIM host with `force_root_dkim_host`. Sources: https://documentation.mailgun.com/docs/mailgun/api-reference/send/mailgun/domain-keys/put-v3-domains--name--dkim-authority , post-v4-domains page above.
- **Subdomain is recommended, not required:** "our standard recommendation is to have your sending domain be a subdomain off your main root domain." Source: DNS FAQ above.
- **Fit, two ways:**
  - Sending domain = a subdomain (`mg.<domain>`): every record sits at or below the subdomain; the apex SPF `-all` is not consulted. A `From:` at the apex then needs relaxed alignment: "Do not use the root domain in the From address if your DMARC record has the aspf tag set to "strict"", and "with a strict policy a mail-from of "mg.domain.com" and a from of "domain.com" will fail but would pass with a relaxed policy." A `From:` on the subdomain itself inherits the apex `p=reject` (RFC rule above) and passes on exact-domain DKIM and SPF. Mailgun adds a `Sender:` header when `From:` and sending domain differ. Sources: https://help.mailgun.com/hc/en-us/articles/13285772266011-DMARC , https://help.mailgun.com/hc/en-us/articles/360012491394-Why-would-an-email-display-On-behalf-of
  - Sending domain = the apex: the apex SPF record must change to include `include:mailgun.org` (it may keep `-all`), and MX on the apex is "virtually required". `p=reject` can stay.
- Region is chosen per domain and cannot be changed: "there is not a way to change the region of a domain once it has been created". Source: https://help.mailgun.com/hc/en-us/articles/360007512013-Can-I-transfer-my-domain-to-another-region-US-to-EU-EU-to-US

### Data location and DPA

- "Mailgun allows the ability to send and receive email in US, EU and AU regions". "message data never leaves the region in which it is processed. Only a limited amount of account data is replicated globally" (account metadata, users, billing details, API keys). Region-bound: sending domains, "Messages (MIME content)", event logs, suppressions. Source: https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview
- EU hosting per the sub-processor list ("Update as of 17 December 2026"): AWS "Mailgun: Ireland – eu-west-1" and Google "Belgium – europe-west1". Others listed for Mailgun include Atlassian, Zendesk, Stripe and Mailgun Technologies, Inc. (USA, support). Source: https://sinch.com/legal/data-protection-agreement-sub-processors/
- DPA (Sinch, "Version 8 – Date of release: 29 October 2025") "shall become part of the Agreement" through the terms; transfers under "Standard Contractual Clauses" and "for Sinch Email, the EU-US Data Privacy Framework". Sources: https://www.mailgun.com/legal/terms/ , https://sinch.com/legal/terms-and-conditions/other-sinch-terms-conditions/data-processing-agreement/
- Message bodies on Free: "Free - 0 days of message retention". Source: https://help.mailgun.com/hc/en-us/articles/8841411163035-Adjusting-a-domain-s-message-retention-settings

### Local development and tests

- Sandbox domain per account: "Sandbox domains can only send to authorized recipients."; "Up to 5 Authorized Recipients can be added.", each must click an activation link. Sources: https://documentation.mailgun.com/docs/mailgun/user-manual/domains/domains-sandbox , Authorized Recipients article above.
- Test mode: "setting the o:testmode parameter to either yes or true ... Mailgun will accept the message but will not send it." "You are charged for messages sent in test mode!" Source: https://documentation.mailgun.com/docs/mailgun/user-manual/sending-messages/test-mode

### Deliverability and hurdles

- Activation needs email and phone: "verifying both your email address and a phone number"; "Voice over IP (VoIP), virtual numbers, and landlines cannot be used." Source: https://help.mailgun.com/hc/en-us/articles/37182933150491-Account-Activation
- Accounts can be flagged for manual business verification: "Until the business verification is completed, the account will remain on probation, which means sending and the account as a whole will be partially limited." Source: https://help.mailgun.com/hc/en-us/articles/202850080-Why-did-I-receive-the-error-Business-verification-is-required
- Open and click tracking are off by default ("Event tracking is automatically enabled, with the exception for Unsubscribes , Opens , and Clicks."); per message `o:tracking-clicks` overrides the domain setting. Source: https://documentation.mailgun.com/docs/mailgun/user-manual/tracking-messages/tracking-messages
- Shared IP by default. Hard bounces go to a per-domain Bounces table and "Mailgun will not attempt delivery of future emails" to that address until it is removed (dashboard or `DELETE` on the Bounces API). Sources: https://documentation.mailgun.com/docs/mailgun/faq/faqs , https://help.mailgun.com/hc/en-us/articles/203306590-What-is-the-difference-between-soft-temporary-and-hard-permanent-bounces

## Amazon SES

### Free tier and price

- **The old free tier no longer applies to new accounts.** The FAQ still carries the legacy sentence "Receive up to 3,000 message charges for free each month for the first 12 months after you start using SES."; the pricing page no longer has it and says: "New AWS customers will receive up to $200 in AWS Free Tier credits, which can be applied towards eligible AWS services, including Amazon Simple Email Service. At account sign-up, you can choose between a free plan and a paid plan. The free plan will be available for 6 months after account creation." Source: https://aws.amazon.com/ses/pricing/ . The FAQ dates the change: "Starting [2025-07-15], new AWS customers will receive up to $200 in AWS Free Tier credits". Source: https://aws.amazon.com/ses/faqs/
- The AWS Free plan ends: "Your Free plan expires the earlier of (1) 6 months from the date you opened your AWS account, or (2) once you have exhausted your Free Tier credits." "When your Free plan expires, AWS suspends your account and any associated projects"; data is kept 90 days. Source: https://aws.amazon.com/free/free-tier-faqs/
- **Paid price:** since 2026-07-21 new SES accounts "will start on the Essentials plan": "$0.16 per 1,000 emails", no fixed fee. "You can upgrade or switch to à-la-carte pricing at any time."; à la carte is "$0.10 / 1,000 emails" plus "$0.12 per GB of attachment data sent", "with no minimum fees". Source: https://aws.amazon.com/ses/pricing/
- Derived from those prices: 300 mails a month cost about $0.05 (Essentials) or $0.03 (à la carte), before tax.
- Payment card: the classic sign-up needs one ("You can't proceed with the sign-up process until you add a valid payment method."); the new default sign-up says "we might request payment information. Our verification process holds USD $1 (or equivalent) for 3-5 days". Sources: https://docs.aws.amazon.com/accounts/latest/reference/getting-started.html , https://docs.aws.amazon.com/accounts/latest/reference/sign-in-new.html

### How a Worker calls it

- `POST https://email.<region>.amazonaws.com/v2/email/outbound-emails` (for example `email.eu-central-1.amazonaws.com`), JSON body with `FromEmailAddress`, `Destination.ToAddresses`, `Content.Simple`. Response `{"MessageId": ...}`. "It's possible for Amazon SES to accept a message without sending it." Sources: https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html , https://docs.aws.amazon.com/general/latest/gr/ses.html
- **Every request must be signed with AWS Signature Version 4**, not a bearer key: "Make direct HTTPS requests – This is the most advanced method, because you have to manually handle authentication and signing of your requests". Source: https://docs.aws.amazon.com/ses/latest/dg/send-email-api.html
- Cloudflare has no SES tutorial (its Workers tutorials cover Postmark and Resend). For signing it documents `aws4fetch`, on its R2 pages: "aws4fetch is a lightweight option for Workers because it has no Node.js dependencies." Source: https://developers.cloudflare.com/r2/examples/aws/aws4fetch/
- Cloudflare also has a federated-credentials binding (labelled Beta): "Connect a Worker to Amazon Web Services (AWS) without storing Identity and Access Management (IAM) access keys. Cloudflare exchanges a short-lived OpenID Connect (OIDC) token for a 15-minute AWS Security Token Service (STS) session, signs outbound requests with Signature Version 4 (SigV4)". Its examples are S3, Bedrock and DynamoDB, not SES. Source: https://developers.cloudflare.com/workers/configuration/federated-credentials/aws/
- AWS SDK v3: the README names Node.js, browsers and React Native; an AWS contributor on the SDK's issue tracker: "AWS does not guarantee support for 3rd party offerings like Cloudflare Workers." Sources: https://github.com/aws/aws-sdk-js-v3/blob/main/README.md , https://github.com/aws/aws-sdk-js-v3/issues/4765
- SMTP is not a route on port 25: "By default, Workers cannot create outbound TCP connections on port 25 to send email to SMTP mail servers." Source: https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/
- Credentials: an IAM identity allowed `ses:SendEmail`, which can be limited to one identity and one `ses:FromAddress`. Source: https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html

### DNS records

| Type | Name | Value pattern | Needed |
|---|---|---|---|
| CNAME ×3 | `<token1..3>._domainkey.example.com` | `<token>.dkim.amazonses.com` for Frankfurt, Ireland, Paris, Stockholm ("All other regions \| dkim.amazonses.com"; Milan, Spain and Zurich have regional zones). "Always use the SigningHostedZone value returned by the CreateEmailIdentity or GetEmailIdentity operation". | yes (Easy DKIM; this also verifies the domain) |
| MX | `<sub>.example.com` (custom MAIL FROM) | `10 feedback-smtp.<region>.amazonses.com`, exactly one MX | optional |
| TXT | `<sub>.example.com` (custom MAIL FROM) | `"v=spf1 include:amazonses.com ~all"` | optional |
| TXT | `_dmarc.example.com` | existing record stays: "Amazon SES never replaces an existing DMARC policy" | already there |

Sources: https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim-easy-managing.html , https://docs.aws.amazon.com/general/latest/gr/ses.html , https://docs.aws.amazon.com/ses/latest/dg/regions.html , https://docs.aws.amazon.com/ses/latest/dg/mail-from.html , https://docs.aws.amazon.com/ses/latest/dg/creating-identities.html

- **Verification is the DKIM records, nothing on the apex:** "As soon as Amazon SES detects all of the required DKIM records in your domain's DNS settings, the verification process is complete." Source: creating-identities page above.
- **Envelope sender by default is Amazon's:** "Messages that you send through Amazon SES automatically use a subdomain of amazonses.com as the default MAIL FROM domain." "Therefore, in SES, SPF is implicitly set up for you." A custom MAIL FROM "has to be a subdomain of the parent domain of a verified identity". Sources: mail-from page above, https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-spf.html
- **DKIM:** "You only need to set up DKIM for the domain that you use in your "From" address." SES also adds its own second signature (`d=amazonses.com`), which "You can ignore". AWS's messaging blog (2 October 2023): "DMARC authentication will result in "DMARC=PASS" because the domain that publishes the DKIM signature is aligned to the domain in the "From" header (the SES domain identity)." Sources: https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dkim.html , https://docs.aws.amazon.com/ses/latest/dg/troubleshoot-dkim.html , https://aws.amazon.com/blogs/messaging-and-targeting/email-authenctication-dmarc-policy/
- **DMARC:** "A message passes DMARC if one or both of the described SPF or DKIM checks pass." For the SPF route with a custom MAIL FROM: "the domain's DMARC policy must not specify a strict SPF policy (aspf=s)." "If only DKIM is domain-aligned, then the messages will still pass the DMARC policy, even if the SPF "pass" is unaligned." Sources: https://docs.aws.amazon.com/ses/latest/dg/send-email-authentication-dmarc.html , blog above.
- **Fit:** with Easy DKIM on the apex and the default MAIL FROM, the apex SPF `-all` is not consulted and `p=reject` can stay; no subdomain is required. Three records are added, all under `_domainkey`.
- **Automatic setup at Cloudflare:** "If your domain's DNS is hosted at GoDaddy or Cloudflare, you can set up the required records automatically instead of copying them to your provider manually." Source: creating-identities page above.
- The DKIM set-up is per Region: "You have to perform the Easy DKIM setup process for each AWS Region where you want to use Easy DKIM." Source: regions page above.

### Data location and DPA

- SES API endpoints exist in Frankfurt (eu-central-1), Ireland, Paris, Stockholm, Milan, Spain, Zurich and London. Source: https://docs.aws.amazon.com/general/latest/gr/ses.html
- **The new default sign-up assigns the Region by country, and Germany maps to Stockholm (eu-north-1)**; "If you need to access a specific Region, use Sign up for AWS (advanced)." Source: https://docs.aws.amazon.com/accounts/latest/reference/project-regions.html
- Residency: "You can use AWS services with the confidence that your customer data stays in the AWS Region you select." SES is on the list of services where transfer is part of the function (content goes to where the recipient is). Service Terms 15.3: "we (or our third-party providers) may store and scan your SES Email and Your Content included in SES Email to protect you and SES by preventing and blocking "spam"". Sources: https://aws.amazon.com/compliance/privacy-features/ , https://aws.amazon.com/service-terms/
- **DPA applies automatically:** "These Service Terms incorporate the AWS Data Processing Addendum ("DPA"), when you use AWS Services to process Customer Data". The 2021 Standard Contractual Clauses are incorporated the same way; "AWS has certified to the EU-U.S. Data Privacy Framework (DPF)". Sources: https://aws.amazon.com/service-terms/ , https://aws.amazon.com/compliance/eu-us-data-privacy-framework/

### Local development and tests

- Mailbox simulator addresses: `success@simulator.amazonses.com`, `bounce@simulator.amazonses.com` (not added to the suppression list), `complaint@simulator.amazonses.com`, `ooto@simulator.amazonses.com`, `suppressionlist@simulator.amazonses.com`. They "do not count toward your sending quota or your bounce and complaint rates" but are billed like normal mail. They work in the sandbox. There is no local emulator; a test call goes to the real endpoint with real credentials. Source: https://docs.aws.amazon.com/ses/latest/dg/send-an-email-from-console.html

### Deliverability and hurdles

- **Sandbox:** "We place all new accounts in the Amazon SES sandbox. The sandbox status for your account is unique per each AWS Region." "You can only send mail to verified email addresses and domains, or to the Amazon SES mailbox simulator." "You can send a maximum of 200 messages per 24-hour period." "You can send a maximum of 1 message per second."
- **Leaving it is a reviewed request:** the form asks for mail type (marketing or transactional), website URL and an acknowledgement. "The AWS Support team provides an initial response to your request within 96 hours." Source for both: https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html
- **Suppression is permanent until removed:** "Only hard bounces are added to your account-level suppression list." "Email addresses on your account-level suppression list remain there until you remove them." For a suppressed address "SES accepts the message, but doesn't send it". Source: https://docs.aws.amazon.com/ses/latest/dg/sending-email-suppression-list.html
- Shared IPs by default. "For best results, you should maintain a bounce rate below 2%." and "a complaint rate below 0.1%"; above that AWS may review or pause the account. Sources: https://docs.aws.amazon.com/ses/latest/dg/dedicated-ip.html , https://docs.aws.amazon.com/ses/latest/dg/faqs-enforcement.html

## Postmark (ActiveCampaign)

### Free tier

- "**Free** is $0.00/mo and includes 100 emails/month with no overages allowed." "We do not offer a tier between 100 emails/month (our free developer plan) and 10,000 emails/month." Source: https://postmarkapp.com/pricing.txt
- "Everyone starts on our free Developer plan, which includes 100 emails every month. And it never expires or runs out." The page shows "No Credit Card Required" beside the sign-up button. Source: https://postmarkapp.com/pricing
- Test mail counts: "A sent Transactional or Broadcast message, a Sandboxed test message, and a processed Inbound message all count as 1 email." Source: https://postmarkapp.com/support/article/1107-how-does-monthly-pricing-work
- Cheapest paid plan: Basic, "$15.00/mo", "Starting at 10,000 emails/month", "Extra emails @ $1.80 / 1,000"; on paid plans overage cannot be capped ("Currently, it is not possible to disable the sending of Additional emails"). Sources: https://postmarkapp.com/pricing , https://postmarkapp.com/support/article/1285-pricing-billing-faq

### How a Worker calls it

- `POST https://api.postmarkapp.com/email` with headers `Accept: application/json`, `Content-Type: application/json`, `X-Postmark-Server-Token: <server token>`; JSON fields `From`, `To`, `Subject`, `TextBody` and/or `HtmlBody`, `MessageStream` (defaults to the transactional stream `outbound`). Success is HTTP 200 with `MessageID` and `"ErrorCode": 0`. Source: https://postmarkapp.com/developer/api/email-api
- Cloudflare has a tutorial that uses plain `fetch`: "In your Worker, make a post request with `fetch` to Postmark's email API and include your token and message body". Source: https://developers.cloudflare.com/workers/tutorials/send-emails-with-postmark/
- **SDK: the two vendors disagree.** Cloudflare's tutorial (modified 2026-11-30): "Postmark's JavaScript library is currently not supported on Workers. Use the email API instead." Postmark's changelog for `postmark` 5.0.0 (published 2026-07-08): "Migrated the HTTP client from axios to the native Fetch API, making the SDK dependency-free" and "restores compatibility with Edge/Workers runtimes". Postmark's library docs name "Node.js 18+ or Bun". Sources: tutorial above, https://github.com/ActiveCampaign/postmark.js/blob/main/CHANGELOG.md , https://postmarkapp.com/developer/integration/official-libraries
- "Postmark does not have a hard rate limit for requests/second when sending email." Source: https://postmarkapp.com/migration-guides/resend

### DNS records

| Type | Name | Value pattern | Needed |
|---|---|---|---|
| TXT | `<selector>._domainkey.example.com` (API example: `20131031155228pm._domainkey`; the real selector is shown in the account) | `k=rsa; p=...` (1024-bit key, unique per domain) | yes; this verifies the whole domain |
| CNAME | `pm-bounces.example.com` (the label can be changed) | `pm.mtasv.net` (must be DNS-only at Cloudflare, not proxied) | optional custom Return-Path |
| none | apex | no SPF record is asked for | |
| TXT | `_dmarc.example.com` | own policy; "we encourage you to set up DMARC" | already there |

Sources: https://postmarkapp.com/developer/api/domains-api , https://postmarkapp.com/support/article/1002-getting-started-with-postmark , https://postmarkapp.com/support/article/adding-dkim-and-return-path-records-to-cloudflare , https://postmarkapp.com/support/article/how-do-i-verify-a-domain

- **Envelope sender:** default "Return-Path: <pm_bounces@pm.mtasv.net>" (Postmark's domain); with the CNAME, "Return-Path: <pm_bounces@pm-bounces.example.com>". Source: https://postmarkapp.com/support/article/910-how-do-i-add-a-custom-return-path
- **SPF:** "It is no longer required to include Postmark in your own custom SPF record." "adding include: spf.mtasv.net to your SPF record will do nothing for you because it will be for your root domain which is not used in your Return Path." "the custom Return-Path CNAME record (by pointing to pm.mtasv.net) already includes a TXT record for SPF." Source: https://postmarkapp.com/support/article/how-do-i-set-up-spf-for-postmark
- **DKIM `d=` is the customer's domain:** "Look for: Authentication-Results: ... dkim=pass header.d=yourdomain.com". Source: https://postmarkapp.com/support/article/troubleshooting-dkim-issues-in-postmark
- **DMARC:** "either DKIM or SPF are sufficient for an email to pass DMARC check." "Your custom Return-Path will always have to be on a subdomain containing your domain name and therefore cannot meet the requirement aspf=s (strict alignment)." Source: SPF article above.
- **Fit:** nothing is added on the apex ("our CNAME record points to a sub-domain and not the root domain"); apex SPF `-all` is not consulted; `p=reject` can stay with DKIM on the apex. No subdomain is required; Postmark's own example sends from `example.com`.
- The DNS route replaces mailbox confirmation: with a verified DKIM record "you can send from any email address on the domain without needing to add it as a Sender Signature first." Source: https://postmarkapp.com/support/article/1091-how-do-i-set-up-dkim-for-postmark

### Data location and DPA

- **No EU region:** "Postmark is a US-based company and we also store our data in the US, including personal data of our customers, and the data we process on behalf of our customers." "We currently don't have plans to add servers in the EU". Sources: https://postmarkapp.com/support/article/1218-gdpr-faq , https://postmarkapp.com/eu-privacy
- Retention: "Postmark collects and retains content and metadata for all emails for 45 days". Shortening it (7 days at the least) is a paid add-on on Pro or higher. Sources: https://postmarkapp.com/eu-privacy , https://postmarkapp.com/support/article/how-does-the-retention-add-on-work
- DPA: incorporated in the Terms of Service ("the Data Processing Addendum incorporated herein by this reference"); "It is therefore no longer necessary to obtain a signed copy of our DPA." Transfers: "AC PM has certified its compliance to the EU-U.S. Data Privacy Framework Principles", alternatively the 2021 Standard Contractual Clauses under Irish law. Sub-processors: Deft (hosting near Chicago) and Amazon Web Services. Sources: https://postmarkapp.com/terms-of-service , https://postmarkapp.com/dpa , https://postmarkapp.com/eu-privacy

### Local development and tests

- Test token: send `POSTMARK_API_TEST` as `X-Postmark-Server-Token`; the call is validated and answered but "nor will they get sent out", and nothing shows in the activity feed. Sources: https://postmarkapp.com/developer/api/overview , https://postmarkapp.com/support/article/1213-best-practices-for-testing-your-emails-through-postmark
- Sandbox server: "Sandbox servers are servers that will never send messages to a recipient. Instead, the messages are delivered to a black hole." They show as delivered in the UI and "do count towards your monthly sending volume." Source: https://postmarkapp.com/developer/user-guide/sandbox-mode/server-sandbox-mode
- Test recipients: `test@blackhole.postmarkapp.com` (dropped, counted) and `HardBounce@bounce-testing.postmarkapp.com` and siblings. Sources: best-practices article above, https://postmarkapp.com/support/article/1239-how-to-test-bounces

### Deliverability and hurdles

- **Sign-up wants a work address on a private domain** (form field "Work email"). API error 503: "You can't use public domain emails or public domains." Sources: https://account.postmarkapp.com/sign_up , https://postmarkapp.com/developer/api/overview
- **Manual approval, and a recipient limit before it:** "We manually review each new account"; "Until your account is approved, you won't be able to send to any email address outside the domains you've added to your account and verified." API error 412: "While your account is pending approval, all recipient addresses must share the same domain as the From address." "The review process will be completed in less than 24 hours on weekdays". A sending domain with no MX has no mailbox to receive such a pre-approval test. Sources: https://postmarkapp.com/support/article/1084-how-does-the-account-approval-process-work , https://postmarkapp.com/developer/api/overview
- Transactional and broadcast mail are separate: "Transactional and broadcast traffic do not mix in Postmark, including IP ranges." Source: https://postmarkapp.com/support/article/1002-getting-started-with-postmark
- Tracking is off by default: "The default value of TrackOpens is false"; link tracking "None - No links will be replaced or tracked. This is the default setting". Sources: https://postmarkapp.com/developer/user-guide/tracking-opens/tracking-opens-per-email , https://postmarkapp.com/developer/user-guide/tracking-links
- Hard bounces and spam complaints deactivate the address; a later send returns error 406 "Inactive recipient."; bounced addresses can be reactivated in the stream's Suppressions tab. Sources: https://postmarkapp.com/support/article/what-are-bounces-and-spam-complaints , https://postmarkapp.com/support/article/903-an-address-has-been-marked-as-inactive-how-can-i-reactivate-it
- Speed: Postmark publishes a "Time to Inbox" page per mailbox provider (https://tti.postmarkapp.com/) and writes "we aim to deliver crucial transactional emails in under 10 seconds." Source: https://postmarkapp.com/blog/magic-links

## Mailjet (Sinch)

Added because it has a free tier and EU-only storage. Help-centre pages were read through the help centre's public JSON API.

- **Free tier:** "Free $0/month 6,000 emails/month 200 emails per day"; "there is no credit card required for the free plan at sign up". At the daily cap mail is queued ("typically the following day") and dropped if still unsent after 3 days. "Free accounts can store up to 1,000 contacts", and API recipients become contacts ("the contact is automatically created and saved"); "Exceeding this limit will trigger a sending hold." Inactive free accounts are deleted after about 400 days. Cheapest paid plan: Starter, 8,000 emails a month, USD 9 / EUR 8 a month. Sources: https://www.mailjet.com/pricing/ , https://documentation.mailjet.com/hc/en-us/articles/19154256993051-Understanding-Mailjet-Free-Plan-Limits , https://dev.mailjet.com/email/guides/send-api-v31/ , https://documentation.mailjet.com/hc/en-us/articles/36935583263131-Inactive-FREE-Accounts-Deletion-Process-and-Notifications
- **Worker call:** `POST https://api.mailjet.com/v3.1/send`, HTTP Basic auth (public key : private key), JSON `{"Messages":[{"From":{"Email":...},"To":[{"Email":...}],"Subject":...,"TextPart":...,"HTMLPart":...}]}`. SDK `node-mailjet` 7.1.1 depends on `axios` and is documented for Node and browsers only. Sources: https://dev.mailjet.com/email/guides/send-api-v31/ , https://github.com/mailjet/mailjet-apiv3-nodejs
- **DNS records:**

  | Type | Name | Value pattern |
  |---|---|---|
  | TXT | `mailjet._<token>.example.com` | ownership token (or host a file on the website instead) |
  | TXT | `mailjet._domainkey.example.com` | `k=rsa; p=...` (2048-bit by default) |
  | TXT | apex (`@`) | `v=spf1 include:spf.mailjet.com ~all` — the documented SPF record |
  | CNAME | `bounce.example.com` → `bnc3.mailjet.com` | custom Return-Path; not on Free, activated by support ticket |

  Sources: https://documentation.mailjet.com/hc/en-us/articles/360049641733-Authenticating-Domains-with-SPF-and-DKIM-A-Complete-Guide , https://dev.mailjet.com/docs/email-api/senders-domains/sender-validation.md , https://documentation.mailjet.com/hc/en-us/articles/360047253194-Set-up-a-custom-Return-Path-in-Mailjet
- **Fit:** the envelope sender is Mailjet's ("Mailjet uses bnc3.mailjet.com as the default Return-Path domain"), and Mailjet itself says "With Mailjet's default Return-Path, SPF can pass for bnc3.mailjet.com. SPF alignment still fails ... To pass DMARC, your messages must have a valid DKIM signature that aligns with the domain in your From address." and "A valid DKIM signature for example.com matches the From domain in news@example.com exactly." So the apex SPF `-all` is not the record receivers consult and `p=reject` can rest on DKIM. Mailjet's own SPF check of the apex would then not show "OK"; whether that restricts anything is Not verified. Mailjet's DMARC advice: "Please exercise caution with the "p=reject" policy". Sources: Return-Path article above, https://documentation.mailjet.com/hc/en-us/articles/20531905163419-Understanding-DMARC
- **Data:** "Mailjet stores personal data in secure data centers located exclusively within the European Union. Specifically, your data is hosted on the Google Cloud Platform in Frankfurt (Germany) and Saint-Ghislain (Belgium)." The Sinch DPA "shall become part of the Agreement"; Standard Contractual Clauses and Data Privacy Framework for transfers; US group companies listed for support and billing. Sources: https://documentation.mailjet.com/hc/en-us/articles/360042712274-Where-is-my-personal-data-stored , https://www.mailjet.com/legal/terms/ , https://sinch.com/legal/data-protection-agreement-sub-processors/
- **Tests:** payload root property `"SandboxMode": true`: "you turn off delivery while checking the message payload for errors." Source: https://dev.mailjet.com/docs/email-api/send-api-v31/sandbox.mode.md
- **Hurdles:** accounts can be put in "Test Mode" with a "10 emails per hour limit" until details are reviewed ("respond within one business day"). Mail leaves from shared IPs ("one of our shared IPs"). Tracking follows an account default and can be set per message (`TrackOpens`, `TrackClicks`: `disabled`). "Hard bounces can harm your sender reputation and result in automatic blocking by Mailjet for 90 days." Sources: https://documentation.mailjet.com/hc/en-us/articles/360042624754-Blocked-or-Limited-Account-Reasons-and-How-to-Restore-Full-Functionality , https://dev.mailjet.com/openapi/openapi-mailjet/send-emails/postsendv31.md , https://documentation.mailjet.com/hc/en-us/articles/360042625414-Your-IP-has-been-blacklisted-Shared-IPs , https://documentation.mailjet.com/hc/en-us/articles/360048398994-Email-statuses-all-metrics-explained

## MailerSend

Added because it has a free tier and EU storage. The contracting entity is "MailerSend, Inc." in New York, not an EU company (source: https://www.mailersend.com/legal/terms-of-use).

- **Free tier:** before approval, "Sandbox mode": "100 emails a month", "You can send to any 2 recipients in Sandbox mode, until your account is approved". Free plan after approval: "up to 500 emails a month for free, with a daily limit of 100 emails", plus "1 domain", "1 API token" and "100 daily requests". **A card is required:** "Why do you need my credit card details for the Free plan? You won't be charged for anything on the Free plan; we just ask that you provide this information to prevent abuse". No overage on Free; sending pauses at the cap. Cheapest paid plan: Hobby, "$7.00 /month", "5,000 emails /month". Sources: https://www.mailersend.com/help/sandbox-mode-and-the-professional-trial , https://www.mailersend.com/help/plans-features-and-limits , https://www.mailersend.com/pricing
- **Worker call:** `POST https://api.mailersend.com/v1/email`, `Authorization: Bearer <token>`, JSON `from.email`, `to`, `subject`, `text`/`html`; answers "202 Accepted" with an `x-message-id` header. Limit "120 requests/minute". SDK `mailersend` 3.9.1 uses global `fetch` and imports Node `crypto` in one helper. Sources: https://developers.mailersend.com/api/v1/email.html , https://developers.mailersend.com/general.html , https://github.com/mailersend/mailersend-nodejs
- **DNS records** (API example for `testname.com`):

  | Type | Name | Value |
  |---|---|---|
  | TXT | `testname.com` (the sending domain itself) | `v=spf1 include:_spf.mailersend.net ... -all` |
  | CNAME ×2 | `ms1._domainkey.testname.com`, `ms2._domainkey.testname.com` | `ms1._domainkey.mailersend.net`, `ms2._domainkey.mailersend.net` |
  | TXT | `_mailersend.testname.com` | `mailersend-domain-verification=<token>` |
  | CNAME | `mta.testname.com` (Return-Path; label editable) | `mailersend.net` |

  Source: https://developers.mailersend.com/api/v1/domains.html
- **Fit:** with the apex as sending domain, MailerSend expects its include in the apex SPF record, so `v=spf1 -all` would have to change (it may still end in `-all`). The alternative it documents is a subdomain as the sending domain, but then "any email has to be sent with a FROM address matching the verified domain or an associated subdomain", so `From:` could not be an apex address. Whether a domain verifies with the SPF check failing is Not verified. Sources: https://www.mailersend.com/help/how-to-verify-and-authenticate-a-sending-domain , https://www.mailersend.com/help/how-to-start-sending-emails
- **Data:** "Our services are hosted by a trusted and certified data storage center located in Belgium" (Google Cloud). DPA "is effective from the date the Customer agrees to the terms"; "MailerSend may transfer and process Customer Data to and in the United States and anywhere else in the world" under Standard Contractual Clauses. Account approval is automated with third parties: "MailerSend uses OpenAI's technology and Google's Vertex AI platform to automate the customer approval process". Sources: https://www.mailersend.com/legal/how-mailersend-stays-gdpr-compliant , https://www.mailersend.com/legal/data-processing-addendum , https://www.mailersend.com/legal/privacy-policy
- **Tests:** a test domain per account ("send up to 100 emails to 2 unique recipients"); discard addresses such as `hard-bounce@bounce-test.mailersend.net`. No dry-run flag on the API. Sources: https://www.mailersend.com/help/getting-started , https://www.mailersend.com/help/how-to-test-email-sending-in-mailersend
- **Hurdles:** approval asks for "details about your company or organization and explaining how you plan to use MailerSend" and "can take up to 48 hours". The domains API example shows `"track_clicks": true, "track_opens": true` for a new domain; with click tracking "MailerSend automatically replaces all links in HTML and TEXT content"; it can be switched off per domain or per request (`settings.track_clicks`). "Hard bounces are automatically added to your suppression list". Sources: https://www.mailersend.com/help/getting-started , https://developers.mailersend.com/api/v1/domains.html , https://www.mailersend.com/help/domain-tracking-options , https://www.mailersend.com/help/bounced-emails

## Resend

Docs were read as raw Markdown (`<url>.md`).

### Free tier

- "Transactional emails: daily email quota of 100 emails/day and 3,000 emails/month. This quota includes both sent and received emails. Multiple `To`, `CC`, or `BCC` recipients in sent emails count as separate emails towards this quota. The daily quota is a UTC calendar day". "Domains: up to 3 verified domains." Source: https://resend.com/docs/knowledge-base/account-quotas-and-limits.md
- At the cap the send is refused, not billed: "the API returns a `429` error with `daily_quota_exceeded` or `monthly_quota_exceeded`. Resend doesn't queue or retry that email." Free has overage "Not available". Sources: same page, https://resend.com/docs/knowledge-base/what-is-resend-pricing.md
- No card, no expiry: "You are not required to provide billing information to use the Free Tier."; "we provide a free-forever plan." The terms also reserve the right to "modify the features, limits, or availability of the Free Tier" or "convert Free Tier accounts to paid Subscriptions if usage exceeds Free Tier limits." Sources: https://resend.com/legal/terms-of-service , https://resend.com/pricing
- Test mail counts: "Test emails count against your account's sending quota." Source: https://resend.com/docs/dashboard/emails/send-test-emails.md
- Cheapest paid plan: Pro, $20/mo, 50,000 emails, overage $0.90 per 1,000 and only if switched on; nothing between Free and Pro. Source: https://resend.com/docs/knowledge-base/what-is-resend-pricing.md

### How a Worker calls it

- `POST https://api.resend.com/emails`, `Authorization: Bearer <key>`, JSON `from`, `to`, `subject`, `html` and/or `text`; response `{ "id": "..." }`. Source: https://resend.com/docs/api-reference/emails/send-email.md
- **A bare `fetch` must set `User-Agent`:** "All API requests must include a `User-Agent` header. Requests without this header will be rejected with a `403` status code." ("error code `1010`"). Source: https://resend.com/docs/api-reference/introduction.md
- Both vendors have a Workers guide, and both use the SDK (`npm install resend`, `new Resend(env.RESEND_API_KEY)`), with the key stored by `npx wrangler secret put RESEND_API_KEY` and `.dev.vars` locally. Sources: https://resend.com/docs/send-with-cloudflare-workers.md , https://developers.cloudflare.com/workers/tutorials/send-emails-with-resend/
- SDK `resend` (6.51.0 on the default branch): `"engines": { "node": ">=20" }`, uses the global `fetch`, sets `User-Agent` itself. Past Workers breakages in its tracker (all closed): issue 279 "Crashes on Cloudflare Workers, because process is not defined" (2023), issue 817 "Adding mailparser in v6.9.0 requires nodejs_compat on Cloudflare workers" (2026-01), followed by PR 820 "support for Cloudflare Workers, and other non-Node environments" (merged 2026-02-10; only titles and states were read). Resend's own Workers example sets `compatibility_flags = ["nodejs_compat"]`. Sources: https://github.com/resend/resend-node , https://github.com/resend/resend-cloudflare-workers-example
- The `react` option (React Email templates) is documented as "Only available in the Node.js SDK." Source: send-email reference above.
- Rate limit: "The default maximum rate limit is **10 requests per second per team**." Idempotency: header `Idempotency-Key`, "kept in the system for **24 hours**"; a repeat returns the first response "without actually sending the email again." Sources: https://resend.com/docs/api-reference/rate-limit.md , https://resend.com/docs/dashboard/emails/idempotency-keys.md
- Keys can be send-only and bound to one domain: "A **Sending access** key ... can only send email." "You can also restrict a Sending access key to a single domain." Source: https://resend.com/docs/dashboard/api-keys/permissions.md

### DNS records

Two shapes are documented, and the docs do not say which one a domain added today gets: "For domains created after August 2026, Resend may generate CNAME records for sending instead of the MX and TXT pair ... Always add the exact records shown in your domain's **Records** tab". Source: https://resend.com/docs/knowledge-base/how-do-i-avoid-conflicting-with-my-mx-records.md

| Type | Name | Value pattern |
|---|---|---|
| TXT | `resend._domainkey.example.com` | `p=<public key>` (1024-bit; "Resend doesn't rotate or regenerate keys on request") |
| MX | `send.example.com` | `feedback-smtp.<region>.amazonses.com`, priority 10 (EU region: `feedback-smtp.eu-west-1.amazonses.com`) |
| TXT | `send.example.com` | `v=spf1 include:amazonses.com ~all` |
| or CNAME ×2 (newer shape, instead of the MX and TXT pair) | `send.example.com` and `rsend.example.com` | targets not documented; must be DNS-only at Cloudflare; no other record may share the name |
| TXT (optional, added by us) | `_dmarc.example.com` | Resend's suggested start is `v=DMARC1; p=none; rua=...` |

Sources: https://resend.com/docs/api-reference/domains/create-domain.md , https://resend.com/docs/guides/dns/cloudflare.md , https://resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying.md , https://resend.com/docs/dashboard/domains/custom-return-path.md , https://resend.com/docs/knowledge-base/do-i-need-2048-dkim.md , https://resend.com/docs/dashboard/domains/dmarc.md

- **Envelope sender is a subdomain of ours:** "Return-Path defaults to `send.example.com`, although you can provide a custom path." The label is chosen when the domain is added and "cannot be changed afterwards". Sources: https://resend.com/docs/add-a-domain.md , custom-return-path page above.
- **Nothing on the apex:** "Verify that the records are added at the correct location (the `send` subdomain, not the root domain)". "MX records only impact the subdomain they are associated to, so the Resend MX record will not affect your existing records on the root domain." Sources: not-verifying page and MX-conflict page above.
- **DMARC is not part of verification** ("After your domain is verified, implement ... DMARC"), and a strict policy is welcome: "It's a best practice to use `quarantine` or `reject`". "An email must pass either SPF or DKIM checks (but not necessarily both) to achieve DMARC compliance". Sources: https://resend.com/docs/add-a-domain.md , https://resend.com/docs/dashboard/domains/dmarc.md
- **Subdomain recommended, and it fixes the `From:` address:** "For deliverability best practices, send emails from a subdomain (e.g., `notifications.example.com`) instead of your root domain". "If you only verify a subdomain, you must send from an address at that subdomain, not your root domain." Source: https://resend.com/docs/add-a-domain.md
- **Fit:** sending from `login@example.com` means adding the apex as the Resend domain; all records still sit under `send` and `resend._domainkey`. The apex SPF `-all` is not consulted (SPF is checked on `send.example.com`); `p=reject` can stay. SPF aligns in relaxed mode only (return-path is a subdomain). The DKIM key sits under the added domain's `_domainkey`, but the docs do not state the signature's `d=` value (Not verified).
- **Automatic setup at Cloudflare:** "The fastest way to verify your domain on Cloudflare is using the **Sign in to Cloudflare** button on Resend. This uses Domain Connect to automatically configure your DNS records." Source: https://resend.com/docs/guides/dns/cloudflare.md
- Resend also documents "Forge", an opt-in newer sending infrastructure with one CNAME on a new subdomain; it "runs only in North Virginia (`us-east-1`)". Source: https://resend.com/docs/forge.md

### Data location and DPA

- Sending regions: "North Virginia (us-east-1)", "Ireland (eu-west-1)", "São Paulo (sa-east-1)", "Tokyo (ap-northeast-1)"; the API default is `us-east-1`; a domain's region is fixed. Sources: https://resend.com/docs/dashboard/domains/regions.md , create-domain reference above.
- **The EU region covers sending only:** "Region selection controls where your emails are **routed and sent from**. It doesn't control where customer data is stored." "Resend stores customer data in the United States, including message content, delivery logs, webhook payloads, and account records." "there is no setting today that moves stored data to the EU." Sources: regions page, https://resend.com/security/gdpr
- Retention: "Resend retains email data for **30 days** across all plans (Free, Pro, and Scale)", including "Email content and metadata". "There is no API endpoint or dashboard setting to delete an individual sent email". Turning content storage off "requires a $50/mo add-on" on Pro or Scale. Sources: quotas page above, https://resend.com/security/gdpr , https://resend.com/docs/knowledge-base/how-do-i-ensure-sensitive-data-isnt-stored-on-resend.md
- DPA: "Resend's standard DPA applies to every account on any plan and includes the EU Standard Contractual Clauses for cross-border transfers." It also cites the EU-U.S. Data Privacy Framework. Every listed sub-processor is marked "(USA)" (Amazon Web Services for hosting and sending, among about twenty). "TypeSafe processes a sample of the emails you send, to detect spam and phishing." Sources: https://resend.com/docs/knowledge-base/downloading-documents.md , https://resend.com/legal/dpa , https://resend.com/legal/subprocessors , https://resend.com/security/gdpr

### Local development and tests

- No sandbox: "Free accounts on Resend have full production access immediately. There is no sandbox mode, no approval process, and no waiting period." Source: https://resend.com/docs/knowledge-base/does-resend-require-production-approval.md
- Test recipients: `delivered@resend.dev`, `bounced@resend.dev`, `complained@resend.dev`, `suppressed@resend.dev` (labels with `+` allowed). Sending to made-up domains such as `@example.com` returns `422`. Source: https://resend.com/docs/knowledge-base/what-email-addresses-to-use-for-testing.md
- Before a domain is verified, the shared sender `onboarding@resend.dev` "can only send emails to the email address associated with your Resend account." Source: https://resend.com/docs/knowledge-base/403-error-resend-dev-domain.md
- Nothing catches mail locally; a test either calls the real API (counts against the quota) or mocks the response. Source: https://resend.com/docs/knowledge-base/end-to-end-testing-with-playwright.md

### Deliverability and hurdles

- **No approval:** "All accounts, including free accounts, have immediate production access from the moment you sign up." The use-case page's table answers "Can I send sign-in links or verification codes?" with "Yes. These are transactional emails." Sources: production-approval page above, https://resend.com/docs/knowledge-base/does-resend-approve-use-cases.md
- Thresholds: "All accounts must maintain a bounce rate of under **4%**." "All accounts must have a spam rate of under **0.08%**." Source: quotas page above.
- Shared IPs by default; a dedicated IP needs the Scale plan and more than 3,000 mails a day. Source: https://resend.com/docs/knowledge-base/how-do-dedicated-ips-work.md
- Tracking is off: "Open and click tracking is disabled by default for all domains." Resend's advice for auth mail: "Link and open tracking can be great for marketing emails but not for transactional emails. This kind of **tracking can actually hurt your deliverability**." Sources: https://resend.com/docs/dashboard/domains/tracking.md , https://resend.com/docs/knowledge-base/how-do-i-maximize-deliverability-for-supabase-auth-emails.md
- **Suppression:** "When sending to an email address results in a hard bounce or spam complaint, Resend places this address on the Suppression List. Future emails to addresses on the list will be marked as `suppressed` and won't be delivered until the address is removed." It applies to the whole team; removal is by dashboard or `DELETE /suppressions/<email>`, which a send-only key cannot call. Sources: https://resend.com/docs/knowledge-base/why-are-my-emails-landing-on-the-suppression-list.md , https://resend.com/docs/api-reference/suppressions/remove-suppression.md
- Resend has a Better Auth guide that wires `sendVerificationOTP` to `resend.emails.send`. Source: https://resend.com/docs/send-with-better-auth.md

## Scaleway Transactional Email (TEM)

Added because it is an EU provider with a standing free allowance. Docs were read from the source files in Scaleway's public docs repository; the published URLs are cited.

- **Free tier:** plan "Essential": "300 per organization (Free tier)", "Pay As You Go (no subscription)", then "€0.25" per additional 1,000 emails, "Prices before tax". No hard stop at 300: "if you use the free tier of 300 emails per month, and you end up sending 305 emails, you will only be billed for five emails". "Billing is based on the recipient." A payment method is part of account creation ("Scaleway charges an authorization amount of €1 and automatically reimburses it within 2 days."). Quota with a validated payment method: 10,000 emails a month. Sources: https://www.scaleway.com/en/pricing/managed-services/ , https://www.scaleway.com/en/docs/transactional-email/faq/ , https://www.scaleway.com/en/transactional-email-tem/ , https://www.scaleway.com/en/docs/account/setup-lifecycle/create-an-account/ , https://www.scaleway.com/en/docs/organizations-and-projects/organization/organization-quotas/
- **Worker call:** `POST https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails`, header `X-Auth-Token: <IAM secret key>`, JSON `from{name,email}`, `to[{name,email}]`, `subject`, `project_id`, `text`, `html`. The docs example notes "Subjects must have at least 10 characters". An IAM permission set limited to creating emails exists: "`TransactionalEmailEmailApiCreate`: Grants the ability to create emails via the API." No numeric API rate limit is published. No Workers guide or JavaScript-on-Workers statement was found. Sources: https://www.scaleway.com/en/docs/transactional-email/api-cli/send-emails-with-api/ , https://www.scaleway.com/en/developers/api/transactional-email/ , https://github.com/scaleway/docs-content/blob/main/changelog/february2025/2025-02-21-transactional-email-added-new-permissions-for-email-cre.mdx
- **DNS records** (names as the API returns them for a registered sending domain; recorded response in Scaleway's Terraform provider tests):

  | Type | Name | Value |
  |---|---|---|
  | TXT | the sending domain itself | `v=spf1 include:_spf.tem.scaleway.com -all` (with an existing SPF record: add `include:_spf.tem.scaleway.com`) |
  | TXT | `<uuid>._domainkey.<sending domain>` | `v=DKIM1; h=sha256; k=rsa; p=...` |
  | MX | the sending domain itself | `10 blackhole.tem.scaleway.com.` — "This record is optional to validate a domain, but highly recommended." |
  | TXT | `_dmarc.<sending domain>` | Scaleway's default `v=DMARC1; p=none`; `p=reject` is a documented policy |

  Sources: https://www.scaleway.com/en/docs/transactional-email/how-to/authenticate-domain/ , https://github.com/scaleway/terraform-provider-scaleway/blob/master/internal/services/tem/testdata/domain-basic.cassette.yaml , https://github.com/scaleway/scaleway-sdk-go/blob/master/api/tem/v1alpha1/tem_sdk.go , https://www.scaleway.com/en/docs/transactional-email/reference-content/dmarc-configuration/
- **Fit:** the `From:` domain must be the registered domain exactly ("does not **exactly** match the domain in use"; "add the first domain `mysite.com` for emails sent from `noreply@mysite.com`. Then add the second domain `newsletter.mysite.com`"). The example API response shows `mail_from` equal to the `From:` address, so SPF is checked on the registered domain. Sending from an apex address therefore means the apex SPF record becomes `v=spf1 include:_spf.tem.scaleway.com -all` (it keeps `-all`, but is no longer "sends no mail") and an MX on the apex is recommended. To leave the apex untouched, a subdomain is registered and `From:` is on that subdomain, which then inherits `p=reject`. The docs disagree on which records are mandatory ("You need to add SPF and DKIM records to be able to send emails." against "You need to configure your SPF, DKIM, MX, and DMARC records to verify your external domain"). Sources: https://www.scaleway.com/en/docs/transactional-email/troubleshooting/fix-common-issues/ , https://www.scaleway.com/en/docs/transactional-email/faq/ , https://www.scaleway.com/en/docs/transactional-email/quickstart/
- **Data:** "Transactional Email is only available in the following region: Paris, France (fr-par). Email content, metadata, logs, webhook data, and backups are stored and processed in France." "No Transactional Email data is replicated, cached, or backed up outside the European Union." "Transactional Email does not use any dedicated subprocessor to process the content or metadata of your emails." Scaleway S.A.S., Paris. The DPA (version of 2024-06-01) "forms an integral part of the contract". Mail content is deleted on acceptance by the receiving server, on first hard bounce, or after 36 hours of failed attempts. Sources: https://www.scaleway.com/en/docs/transactional-email/reference-content/data-privacy/ , https://www.scaleway.com/en/contracts/
- **Tests:** no sandbox or test mode was found in the TEM docs; they warn "Do not send emails to example.com." Source: https://www.scaleway.com/en/docs/transactional-email/troubleshooting/blocked-domain/
- **Hurdles:** transactional only ("You cannot use Transactional Email to send marketing emails."); shared IPs on Essential (pricing row "Dedicated IP: No"); "Transactional Email does not add tracking pixels, rewrite links, track clicks, or measure recipient engagement." A hard bounce blocklists the address: "the blocklist duration is of 1 week. If it is the second time, duration is of 1 month, and if it is the third time or higher, the duration is unlimited."; "You can unblock up to five addresses every 24 hours." "The verification of your domain might take up to 48 hours." "New users may face stricter initial limits". Sources: FAQ, pricing page, authenticate-domain page and data-privacy page above, https://www.scaleway.com/en/docs/transactional-email/how-to/manage-blocklists/ , https://www.scaleway.com/en/docs/transactional-email/reference-content/tem-capabilities-and-limits/

## SMTP2GO

Added because it has a standing free tier and an EU data centre. Help articles were read through the help centre's public JSON API.

- **Free tier:** "SMTP2GO offers a free plan, with a sending limit of 1,000 emails per month, and 200 emails per day." "There's no time limit with the free plan". "No credit card required". At the monthly cap "sending will stop and any further attempts to send will be rejected"; above the daily rate mail is queued. Free-plan reporting covers 5 days. Cheapest paid plan: Starter, 10,000 emails a month; the pricing page shows both $15 and $10 a month for it (Not verified). Sources: https://support.smtp2go.com/hc/en-gb/articles/223087947-Free-Plan , https://www.smtp2go.com/pricing/
- **Worker call:** `POST https://api.smtp2go.com/v3/email/send` (EU bases: `https://eu-api.smtp2go.com/v3/`, and `https://eu2-api.smtp2go.com/v3/` for "EEA-hosted servers only"), header `X-Smtp2go-Api-Key`, JSON `sender`, `to` (array), `subject`, `text_body` / `html_body`. No per-second limit is published for the send endpoint. Sources: https://developers.smtp2go.com/docs/endpoints , https://developers.smtp2go.com/docs/getting-started , https://developers.smtp2go.com/reference/send-standard-email
- **DNS records** (three CNAMEs; the numbers are per account):

  | Type | Name | Value |
  |---|---|---|
  | CNAME | `em<id>.example.com` (return-path; label can be customised) | `return.smtp2go.net`, or `return-alt.smtp2go.net` for an SPF record ending in `-all` |
  | CNAME | `s<id>._domainkey.example.com` | `dkim.smtp2go.net` |
  | CNAME | `link.example.com` (tracking; label can be customised) | `track.smtp2go.net` |

  "There is no need to update your SPF record, and you do not need to add any additional MX records beyond your existing records to use our service." At Cloudflare the records must be DNS-only and CNAME flattening off. Sources: https://support.smtp2go.com/hc/en-gb/articles/115004408567-Verified-Senders , https://developers.smtp2go.com/reference/add-sender-domain , https://support.smtp2go.com/hc/en-gb/articles/360022578154-DNS-Setup-for-Cloudflare
- **Fit:** "SMTP2GO now sends mail with a return-path email address at a subdomain of your sender domain name"; "You do not need to update your domain's existing SPF record." Nothing sits on the apex, so SPF `-all` and `p=reject` can stay (SPF aligns in relaxed mode only). **The missing MX matters here:** "If you have Bounce Notifications disabled, MX records for the sending domain are not required."; with notifications set to the original sender "MX records are required for the sending domain", otherwise "550 unable to verify sender address". API-created keys default to `bounce_notifications: from`. Sources: https://support.smtp2go.com/hc/en-gb/articles/900000039763-VERP-Variable-Envelope-Return-Path , https://support.smtp2go.com/hc/en-gb/articles/28543815517209-SPF-DKIM-and-DMARC-Overview , https://support.smtp2go.com/hc/en-gb/articles/360023602974-Bounce-Notifications , https://developers.smtp2go.com/reference/add-api-key
- **Data:** company in Christchurch, New Zealand (terms under New Zealand law). "EU-based data center located in Amsterdam with additional inbound servers in London and Frankfurt."; "If you sign up from EU or UK, you will automatically be assigned to the EU data center." "Personal data for Users located within the EEA will only be stored by us within the EEA." The DPA is in the account dashboard ("Compliance Documents") and was not readable; no transfer mechanism is named on the public pages. The sub-processor list includes US business tools. Sources: https://support.smtp2go.com/hc/en-gb/articles/12974008254873-EU-Data-Center , https://www.smtp2go.com/privacy/ , https://www.smtp2go.com/terms/ , https://support.smtp2go.com/hc/en-gb/articles/360018225773-Sub-Processor-List
- **Tests:** an API key can be set to "Sandboxed": "safely test sending without emails being delivered to recipients"; such sends "still count towards your plan's monthly sending quota". Source: https://support.smtp2go.com/hc/en-gb/articles/29736421853337-Sandbox-Mode
- **Hurdles:** sign-up needs "a work email address or an address at a domain of your own" ("we don't allow email addresses at public domains such as Gmail and Yahoo"). "All new accounts are subject to a review process by our review team." A verified sender is mandatory; without a verified domain "a 25-per-hour limitation" applies. Shared IPs. Tracking is per API key and defaults to off for keys created through the API. Hard-bounced addresses are blocked "for a period of 7 days". Sources: https://support.smtp2go.com/hc/en-gb/articles/12747932085145-Quick-Start-Guide , https://www.smtp2go.com/about/ , https://support.smtp2go.com/hc/en-gb/articles/223087427-New-Account-Limits-and-the-Review-Process , Free Plan, Verified Senders and add-api-key pages above, https://support.smtp2go.com/hc/en-gb/articles/223087827-When-To-Use-A-Dedicated-IP-Address , https://support.smtp2go.com/hc/en-gb/articles/223087687-Bounces-and-Rejections

## Zoho ZeptoMail (now "Zoho CPaaS")

Looked at because it is often named as cheap; **it has no standing free tier.** "Zoho CPaaS ( formerly Zoho ZeptoMail )"; the old `zeptomail` URLs redirect to `/cpaas/`. Source: https://www.zoho.com/cpaas/help/introduction.html

- **Price:** one free credit at sign-up: "You will be allocated 1 free credit with 1 month validity, as soon as you create your account. This credit allows you to send 10,000 emails with a cap of 100 emails per day. To continue sending emails and to purchase further credits, you should get your account reviewed." After that prepaid: "$2.5 for 10000 transactional emails", "Each credit is valid for 6 months from purchase". At a few hundred mails a month that is one credit (USD 2.50) every six months. Payment details are entered when buying: "You can enter your payment details directly on the Subscription screen when purchasing credits." Sources: https://help.zoho.com/portal/en/kb/zoho-cpaas/faqs/getting-started/articles/can-i-immediately-start-sending-out-emails-once-i-create-my-account , https://www.zoho.com/cpaas/transactional-email.html , https://www.zoho.com/cpaas/pricing.html
- **Worker call:** `POST https://cpaas.zoho.com/v1.1/email` (EU accounts: host `cpaas.zoho.eu`, from the API description's server template), header `Authorization: Zoho-enczapikey <key>`, JSON `from.address`, `to[{email_address:{address}}]`, `subject`, `htmlbody` / `textbody`. Sources: https://www.zoho.com/cpaas/help/api/email-sending.html , https://www.zoho.com/cpaas/help/api/api-authentication.html
- **DNS records:** "To verify a domain, you should add the DKIM(TXT) and CNAME records to your domain's DNS settings." "An SPF record is not required." DKIM: TXT at `<selector>._domainkey`; CNAME at a bounce subdomain (for example `bounce`), target shown only in the account; DNS-only at Cloudflare. An older help page still says SPF on the domain is mandatory. Sources: https://www.zoho.com/cpaas/help/domains.html , https://www.zoho.com/cpaas/help/dns/cloudflare.html , https://www.zoho.com/cpaas/help/spf-dkim-verification.html
- **Fit:** "your return-path (bounce) address domain will be a sub-domain"; with `aspf=s` SPF alignment fails, "However, these emails will be Aligned with DKIM. So all emails sent via Zoho CPaaS will pass the DMARC authentication."; Zoho's own example record uses `p=reject`. Per the current domains page nothing is needed on the apex. Source: https://www.zoho.com/cpaas/help/dmarc-policy.html
- **Data:** the region follows the sign-up domain ("cpaas.zoho.eu | EU (European Union)"; data centres Amsterdam and Dublin). Contracting entity for Germany: "Zoho Corporation GmbH", German law. The DPA is not automatic: it is requested and signed. Logs are kept 60 days, content only if opted in. Sources: https://www.zoho.com/cpaas/gdpr.html , https://www.zoho.com/know-your-datacenter.html , https://www.zoho.com/legal/zoho-contracting-entities.html , https://www.zoho.com/gdpr.html , https://help.zoho.com/portal/en/kb/zoho-cpaas/faqs/limits/articles/for-how-many-days-will-my-email-logs-be-stored-in-zoho-cpaas-servers
- **Tests:** a "sandbox Agent" accepts mail "without having them delivered to the recipient" (2 per account, logs kept three days). Source: https://www.zoho.com/cpaas/help/agent-sandbox.html
- **Hurdles:** mobile-number verification at sign-up; "Every new account in CPaaS is reviewed by our team"; "We generally take 2 business days"; "If your account has not yet been reviewed, the Buy credits button will be disabled." The terms require an "about us" section with sender name and address in every mail. Tracking is opt-in. Sources: https://www.zoho.com/cpaas/help/getting-started.html , https://help.zoho.com/portal/en/kb/zoho-cpaas/faqs/sending-emails/articles/why-is-my-zoho-cpaas-account-still-not-reviewed , https://www.zoho.com/cpaas/help/subscription.html , https://www.zoho.com/cpaas/terms.html , https://www.zoho.com/cpaas/help/email-tracking.html


## Better Auth: how the code reaches the app

Checked against the docs for v1.7 ("Latest") and the source at tag `v1.7.31` (published 2026-12-18).

- The email OTP plugin takes a callback; Better Auth generates and stores the code and the app only sends it:
  ```ts
  emailOTP({
      async sendVerificationOTP({ email, otp, type }) {
          if (type === "sign-in") {
              // Send the OTP for sign in
          } else if (type === "email-verification") {
              // Send the OTP for email verification
          } else {
              // Send the OTP for password reset
          }
      },
  })
  ```
  Source: https://www.better-auth.com/docs/plugins/email-otp
- Signature in the source:
  ```ts
  sendVerificationOTP: (
  	data: {
  		email: string;
  		otp: string;
  		type: "sign-in" | "email-verification" | "forget-password" | "change-email";
  	},
  	ctx?: GenericEndpointContext | undefined,
  ) => Promise<void>;
  ```
  Source: https://github.com/better-auth/better-auth/blob/v1.7.31/packages/better-auth/src/plugins/email-otp/types.ts
- Defaults: `otpLength` "Defaults to `6`"; `expiresIn` "Defaults to `300` seconds"; `allowedAttempts` "Defaults to `3`"; `storeOTP` "Default is `plain` text" (can be `encrypted` or `hashed`). Source: https://www.better-auth.com/docs/plugins/email-otp
- **Awaiting:** the docs and the type's comment both say: "It is recommended to not await the email sending to avoid timing attacks. On serverless platforms, use `waitUntil` or similar to ensure the email is sent." Sources: same docs page; `types.ts` above.
- **What the plugin itself does with the returned promise:** every call site is `await ctx.context.runInBackgroundOrAwait(opts.sendVerificationOTP({...}, ctx))`. That helper hands the promise to `advanced.backgroundTasks.handler` when one is configured and otherwise awaits it; in both cases a rejection is caught and logged ("Failed to run background task:"), and the endpoint still answers `{ success: true }`. A failed send is therefore not reported to the client. Sources: https://github.com/better-auth/better-auth/blob/v1.7.31/packages/better-auth/src/plugins/email-otp/routes.ts , https://github.com/better-auth/better-auth/blob/v1.7.31/packages/better-auth/src/context/create-context.ts
- **The documented Workers setup** for that handler:
  ```ts
  import { betterAuth } from "better-auth";
  import { waitUntil } from "cloudflare:workers";

  export const auth = betterAuth({
    advanced: {
      backgroundTasks: {
        handler: waitUntil,
      },
    },
  });
  ```
  "Background tasks allow non-critical operations (like cleanup, analytics, timing-attack mitigation, or rate limit counter updates) to run after the response is sent." Warning on the same page: "Enabling this introduces eventual consistency where the response returns optimistic data before the database is updated." The option is global, not per plugin. Source: https://www.better-auth.com/docs/reference/options
- **Cloudflare's side:** "An async call that is neither awaited nor passed to `ctx.waitUntil()` can be canceled when the invocation ends — dropping logs, leaving writes unfinished, or failing silently." "`ctx.waitUntil()` can extend execution for up to 30 seconds after the response is sent or the client disconnects." Source: https://developers.cloudflare.com/workers/runtime-apis/context/ . `waitUntil` can be imported without the handler's `ctx`: "You can now import `waitUntil` from `cloudflare:workers` to extend your Worker's execution beyond the request lifecycle from anywhere in your code." Source: https://developers.cloudflare.com/changelog/post/2025-08-08-add-waituntil-cloudflare-workers/
- So, as documented, there are three ways the send can run on Workers: awaited inside the callback (the response waits for the mail API; Better Auth advises against it); the callback returns at once and passes its own promise to `waitUntil`; or `backgroundTasks.handler: waitUntil` is set and the plugin defers the returned promise itself. A bare un-awaited promise with neither is what Cloudflare says can be cancelled.
- The magic-link plugin has the same shape: "The `sendMagicLink` function is called to send the magic link to the user's email". Source: https://www.better-auth.com/docs/plugins/magic-link

## Not verified

Looked for and not confirmed on a fetched page. None of this is stated as fact above.

**General**

- The existing DMARC record's `adkim`, `aspf` and `sp` tags, and the exact content of the `*._domainkey` record. No DNS query was made for the domain. Strict `aspf=s` would make SPF alignment fail for every service whose return-path is a subdomain; DKIM alignment on the exact `From:` domain is unaffected.
- Every per-account value: DKIM public keys, selectors and CNAME targets that a vendor generates after sign-up.
- Actual inbox placement or delivery speed of one-time-code mail for any vendor. Nothing was sent.

**Cloudflare Email Service**

- The starting daily sending quota of a new account (the limits page gives no number) and the per-zone rate and burst limits.
- Where Email Sending processes and stores message content and logs, and whether an EU-only option exists. The docs read name no region.
- A date for general availability.

**Brevo**

- Whether the "Sent with Brevo" sticker is added to raw-HTML or plain-text mail sent through `POST /v3/smtp/email` on the Free plan.
- Any way to turn off click tracking (link rewriting) for transactional mail; whether links in a `textContent`-only mail are rewritten.
- The real CNAME targets of `brevo1._domainkey` / `brevo2._domainkey`, the real "Brevo code" format (docs show both `brevo-code:` and `brevo-code=`), and whether a new account gets the classic or the new domain flow.
- Whether a DMARC record without `rua=mailto:rua@dmarc.brevo.com` blocks the "authenticated" status or only raises a recommendation.
- How long account approval and the transactional activation ticket take; whether sign-up needs a phone number.
- The default for storing email previews (the retention article contradicts itself).
- Price of prepaid email credits.
- Whether the SDK really runs on Workers (README claim only).

**Mailgun**

- Whether a Free account with no card can send from its one custom domain to arbitrary recipients (official pages conflict), and whether a Free account can create that domain in the EU region.
- Whether the Free plan expires or is closed for inactivity; the API's response at the 100/day cap.
- Whether `/messages` accepts `application/x-www-form-urlencoded` (docs name only `multipart/form-data`).
- The record set shown in the control panel for an EU-region domain (docs examples use US values), and the DKIM selector and key length a new domain gets.
- A verbatim statement that the DKIM `d=` tag equals the sending domain or DKIM authority.
- Any EU infrastructure in Germany (the sub-processor list names Ireland and Belgium), and whether support staff outside the EU can access EU-region message data.
- Whether `o:testmode` messages count against the 100/day cap.
- Whether `mailgun.js` bundles for Workers without `nodejs_compat` (one collaborator comment only).

**Amazon SES**

- Whether an account on the AWS Free plan can get SES production access or must upgrade to the Paid plan first; whether SES is usable on the Free plan of the classic sign-up.
- Which of AWS's two statements on credit expiry applies (6 or 12 months).
- A Developer Guide sentence saying Easy DKIM signs with `d=<customer domain>` (the claim rests on the DKIM and DMARC pages and AWS's own blog).
- Any official example that calls SES from a Worker (`aws4fetch`, `@aws-sdk/client-sesv2`, or the federated-credentials binding); that `@aws-sdk/client-sesv2` runs on Workers.
- Whether Workers can reach SES SMTP on ports 587 or 465 in practice.
- The default state of open and click tracking in SES (no page was fetched for it).
- Whether SES uses third-party sub-processors for outbound sending; typical approval time or refusal rate for production access.
- VAT on SES charges for a German customer.

**Postmark**

- What happens to mail number 101 on the free plan (rejected, queued, error code).
- Whether the sign-up address must be on the sending domain, and whether the form still rejects free-mail addresses (the quoted rule is from a 2022 post and an API error code).
- Which pre-approval rule is enforced ("domains you've added and verified" or "same domain as the From address"); the approval form's questions.
- Whether `POSTMARK_API_TEST` calls count against the monthly quota.
- The exact DKIM selector format and whether the TXT value starts with `v=DKIM1;` (docs show several spellings).
- Whether the `postmark` npm package runs on Workers (Cloudflare and Postmark contradict each other; not tested).
- The figures shown on the Time to Inbox page (script-rendered; not read).
- Which region serves `api.postmarkapp.com`.

**Mailjet**

- Whether a failing SPF status on the apex (because `v=spf1 -all` stays) restricts sending or validation.
- Whether the 1,000-contact hold on Free also stops transactional API mail; what happens past 6,000 a month.
- Whether every new account starts in "Test Mode" (10 mails an hour) and what the review asks for.
- The out-of-the-box account default for open and click tracking.
- Whether `node-mailjet` runs on Workers.

**MailerSend**

- Whether a domain verifies, or can send, while its SPF check is false; an explicit statement of the DKIM `d=` value.
- Whether the "MailerSend logo" is added to API-sent mail on Free.
- Whether the Free plan's "daily limit of 100 emails" is separate from the 100 daily API requests.
- A prose statement that open and click tracking are on by default (only an API example shows `true`).
- Whether the `mailersend` package runs on Workers.

**Resend**

- Which DNS record shape (MX and TXT, or two CNAMEs) a domain added today receives, and the CNAME targets of `send` / `rsend`.
- The DKIM signature's `d=` value, and whether a second signature with Resend's or Amazon's domain is added.
- Whether an `eu-west-1` domain on the CNAME shape still sends from Ireland (the related "Forge" infrastructure runs only in `us-east-1`).
- Whether the "Sign in to Cloudflare" flow writes anything at the apex or adds a DMARC record.
- Whether the current SDK runs on Workers without `nodejs_compat`; whether a Worker's `fetch` sends a default `User-Agent`.
- Any inactivity rule for free accounts; whether the terms' right to convert an over-quota free account to paid is ever used.
- Whether `onboarding@resend.dev` can send to `delivered@resend.dev` before a domain is verified.
- Automatic expiry of suppression entries.
- Resend's listing on the Data Privacy Framework list (only its own statement was read).

**Scaleway TEM**

- A literal statement of the envelope-sender domain and of the DKIM `d=` value.
- Whether a domain validates while the apex SPF lacks the include, or with MX or DMARC missing (the docs conflict); whether an existing `p=reject` record passes Scaleway's domain check.
- Whether the free 300 are per Organization or per Project; whether overage is billed per mail or per started 1,000.
- Whether TEM can be used without a validated payment method.
- The numeric API rate limit; whether the API runs into any Workers-specific problem (no guide found, not tested).

**SMTP2GO**

- The DPA's text, whether it applies without signing, and the transfer mechanism.
- A literal statement of the DKIM `d=` value and the exact DKIM host name.
- Whether a domain verifies without the tracking CNAME.
- The bounce-notification and tracking defaults of a key created in the dashboard.
- The Starter price ($15 or $10); whether free accounts are reviewed too.
- Which of `eu-api` and `eu2-api` an EU account must call.

**Zoho ZeptoMail / CPaaS**

- Whether the free credit lapses after one month (help article) or six (pricing page wording); what the API returns once credits are used up.
- Whether SPF on the apex is still checked (two help pages conflict); the CNAME target; the DKIM `d=` value.
- The DPA's text; whether a card is needed before the first purchase; the price in EUR.
- Whether sandbox mail uses up credits; the default state of suppression after a hard bounce.
