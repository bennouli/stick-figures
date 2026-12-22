# Payment providers and VAT

Research note. All sources were fetched on **2026-12-22**; every claim below was checked on that date against the URL next to it.

**This is not tax advice.** It collects what vendors and authorities publish. The statutory passages were read in summary, not in full, and nothing here decides how the rules apply to a particular business. A Steuerberater has to confirm anything a decision rests on.

No recommendation is made. The reader's standing constraints are: near-zero cost until there is revenue, and leaving a vendor must stay possible.

## The question

How can a one-person business in Germany take payment for a web app from customers in the EU and beyond, and who handles the VAT?

## The two models

| | Payment processor | Merchant of record (MoR) |
| --- | --- | --- |
| Who sells to the customer | The seller | The MoR, as reseller |
| Who owes the VAT on the customer sale | The seller | The MoR |
| Who issues the customer invoice | The seller (the processor can generate it) | The MoR |
| What the seller sells | The app, to each customer | The app, to the MoR as reseller (stated by Paddle and Polar; not described in the Stripe Managed Payments pages read) |
| Examples checked | Stripe, with or without Stripe Tax | Stripe Managed Payments, Paddle, Polar, Creem, Dodo Payments, FastSpring |

Lemon Squeezy is no longer an option for a new seller: sign-ups closed on 2026-11-16 and it stops processing payments on 2027-03-31 ([goodbye post](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy), [pricing page banner](https://www.lemonsqueezy.com/pricing)).

## VAT background for a German seller of an electronically supplied service

These are the rules the "seller stays responsible" model leaves with the seller.

- **B2C in another EU country is taxed where the customer lives.** § 3a Abs. 5 UStG places electronically supplied services to non-business recipients at the recipient's residence ([§ 3a UStG](https://www.gesetze-im-internet.de/ustg_1980/__3a.html)). The EU's own summary: such services are "always taxed in the customer's country" ([Your Europe, last checked by the EU 2026-07-13](https://europa.eu/youreurope/business/taxation/vat/cross-border-vat/index_en.htm)).
- **€10,000 threshold.** The customer-country rule does not apply while the seller is established in only one member state and its total of these cross-border B2C services plus intra-EU distance sales stayed within €10,000 in the previous calendar year and stays within it in the current one. The seller can waive the threshold; the waiver binds for at least two calendar years ([§ 3a Abs. 5 UStG](https://www.gesetze-im-internet.de/ustg_1980/__3a.html)). Below the threshold the seller's own country's VAT applies ([Your Europe](https://europa.eu/youreurope/business/taxation/vat/cross-border-vat/index_en.htm)).
- **One-Stop-Shop (OSS, EU scheme).** Above the threshold, the alternative to registering in each customer country is OSS registration in Germany with the Bundeszentralamt für Steuern (BZSt): applied for with the USt-IdNr through the BZStOnline portal, effective from the first day of the quarter after the application, one registration for all member states. Returns are quarterly, due at the end of the month after the quarter (30 April, 31 July, 31 October, 31 January), nil returns included. Payment is by transfer by the same date; direct debit is not possible. Records must be kept ten years. The page lists no fee ([BZSt, OSS EU-Regelung](https://www.bzst.de/DE/Unternehmen/Umsatzsteuer/One-Stop-Shop_EU/one_stop_shop_eu_node.html)).
- **B2B in another EU country.** The place of supply is where the business customer is established ([§ 3a Abs. 2 UStG](https://www.gesetze-im-internet.de/ustg_1980/__3a.html)); the customer accounts for the VAT by reverse charge ([Your Europe](https://europa.eu/youreurope/business/taxation/vat/cross-border-vat/index_en.htm)).
- **Kleinunternehmer (§ 19 UStG).** The exemption applies when total turnover did not exceed €25,000 in the previous calendar year and does not exceed €100,000 in the current one ([§ 19 UStG](https://www.gesetze-im-internet.de/ustg_1980/__19.html)). How § 19 interacts with § 3a Abs. 5, the €10,000 threshold and OSS was **not verified**.
- **Fees bought from providers abroad.** § 13b UStG shifts the tax liability to the recipient in the cases it lists: "schuldet der Leistungsempfänger die Steuer, wenn er ein Unternehmer oder eine juristische Person ist" (Abs. 5 Satz 1, [§ 13b UStG](https://www.gesetze-im-internet.de/ustg_1980/__13b.html)). Which cases cover a given provider's fees, and what follows for a Kleinunternehmer, was **not verified**.
- **Outside the EU.** Each country has its own rules and thresholds. Stripe Tax monitors thresholds per country ([Stripe Tax, EU](https://docs.stripe.com/tax/supported-countries/european-union)); Stripe Managed Payments lists the countries where it takes the liability ([tax compliance](https://docs.stripe.com/payments/managed-payments/tax-compliance)). No tax-authority source outside the EU was checked.

## Summary table

Fees are list prices for a new account. "Fixed cost" means anything owed before the first sale.

| | Stripe (seller of record) | Stripe Managed Payments | Paddle | Polar | Creem | Dodo Payments | FastSpring |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Model | Processor | MoR | MoR | MoR | MoR | MoR | MoR |
| Base fee | 1.5% + €0.25 (standard EEA card) | Card fee + 3.5% | 5% + 50¢ | 5% + 50¢ (Starter) | 3.9% + 40¢ | 4% + 40¢ (US domestic) | Not published |
| Common surcharges | +0.7% Billing (subscriptions), +0.5% Tax Basic, 2.8% premium EEA, 2.5% UK, 3.15% non-EEA cards, +2% conversion | Card rates as in the Stripe column; 3.5% is on the tax-inclusive total; +0.7% Billing (subscriptions) | Products under $10 need bespoke pricing | +1.5% for cards issued outside the US | "No international card fees" | +1.5% outside the US, +0.5% subscriptions | — |
| Fixed cost | None | None | None | None on Starter | None | None | Not stated |
| VAT on customer sales | Seller | Stripe, in 80+ countries | Paddle | Polar | Creem | Dodo | FastSpring |
| Subscriptions / one-time | Both | Both | Both | Both | Subscriptions listed; one-time not checked | Both | Subscriptions listed; one-time not checked |
| Seller in Germany | Yes | Listed; access by eligibility review | Not on the unsupported list | Payouts to Germany listed | Listed | Not checked | Not checked |
| Leaving | PAN export to a PCI DSS Level 1 processor; Link credentials excluded | Same Stripe account and export | Vault transfer on request, "within 2 weeks" | Support-assisted; payouts paused 120+ days | Not checked | Not checked | Not checked |

### Arithmetic on the list prices

Fee on a 10.00 sale (tax-inclusive total, EU consumer, standard EEA card, subscription), computed from the rates above. Fixed parts are in the vendor's currency (€ for Stripe, US¢ for the others) and are added without conversion, so the figures show proportions only.

| Provider | Calculation | Fee |
| --- | --- | --- |
| Stripe + Billing | 1.5% + 0.25 + 0.7% | 0.47 |
| Stripe + Billing + Tax Basic (where registered) | above + 0.5% | 0.52 |
| Stripe Managed Payments | 1.5% + 0.25 + 3.5% + 0.7% | 0.82 |
| Creem | 3.9% + 0.40 | 0.79 |
| Paddle | 5% + 0.50 (standard pricing does not cover products under $10) | 1.00 |
| Dodo Payments | 4% + 0.40 + 1.5% + 0.5% (stacking not confirmed by the page) | 1.00 |
| Polar Starter | 5% + 0.50 + 1.5% | 1.15 |

## Stripe as processor (seller stays responsible)

### Fees and fixed costs

- No setup fee, no monthly fee for Payments ([pricing](https://stripe.com/de/pricing)).
- Cards, German account: 1.5% + €0.25 standard EEA; 2.8% + €0.25 premium EEA; 2.5% + €0.25 UK; 3.15% + €0.25 "ausländische Karten"; +2% when currency conversion is needed ([payments pricing](https://stripe.com/de/payments/pricing)). The Managed Payments help page uses 3.25% + €0.25 for international cards in an example ([support](https://support.stripe.com/questions/managed-payments-pricing)); the pricing page figure is 3.15%.
- SEPA Direct Debit €0.35 per payment, €3.50 for a failed payment, €15 for a disputed one. PayPal 0.2% + €0.10 plus PayPal's own fees ([local payment methods](https://stripe.com/de/pricing/local-payment-methods)).
- Disputes: €20 per dispute received ([payments pricing](https://stripe.com/de/payments/pricing)).
- Billing (subscriptions): 0.7% of billing volume, pay as you go, no recurring fee. Includes the customer portal, recurring invoices, Smart Retries and reminder emails ([billing pricing](https://stripe.com/de/billing/pricing)).
- Stripe Tax Basic: 0.5% per transaction with the no-code integrations (Billing, Checkout, Invoicing, Payment Links), or €0.45 per transaction through the API; no recurring fee; no registration or filing included ([tax pricing](https://stripe.com/de/tax/pricing)). The fee is charged only "for transactions in jurisdictions where you have tax liability and an active tax registration" ([support](https://support.stripe.com/questions/understanding-stripe-tax-pricing)).
- Stripe Tax Complete: from €80 per month on an annual contract (2 registrations, 200 transactions a month, 4 returns a year) ([tax pricing](https://stripe.com/de/tax/pricing)).

### What the seller still does for VAT

- **Without Stripe Tax:** tax calculation and collection are a separate product ("Verfügbar mit Tax"), so nothing is calculated or collected for the seller; the seller is the merchant of record ("Ihr Unternehmen") ([comparison table](https://docs.stripe.com/payments/managed-payments)).
- **With Stripe Tax:** Stripe calculates and collects tax, but only where the seller has added a registration: "Ohne eine Registrierung am Standort des Kunden/der Kundin ergibt die Berechnung eine Steuer von null." The seller must register with the authority first ([set up](https://docs.stripe.com/tax/set-up)).
- Stripe Tax has a small-seller option that applies the home-country rate and tracks total EU sales against the €10,000 threshold, then notifies the seller. After that the seller registers per country or for OSS in the home country and enters the registration in Stripe ([EU guide](https://docs.stripe.com/tax/supported-countries/european-union)).
- **Returns:** the seller files. Stripe provides per-country exports, including for countries covered by an OSS registration. Stripe's own automated filing covers the non-Union OSS via Ireland (for non-EU businesses), Canada and the US; other filings go through partners such as Taxually ([EU guide](https://docs.stripe.com/tax/supported-countries/european-union), [set up](https://docs.stripe.com/tax/set-up)).
- **B2B:** when a customer in another EU country supplies a VAT ID, Stripe treats the sale as reverse charge and charges no tax; the invoice must carry the reverse-charge note ([EU guide](https://docs.stripe.com/tax/supported-countries/european-union)).
- **Invoices:** issued in the seller's name; Billing generates recurring invoices ([billing pricing](https://stripe.com/de/billing/pricing)).

### How the app learns about payment

- One-time: `checkout.session.completed`, plus `checkout.session.async_payment_succeeded` / `async_payment_failed` for delayed methods such as bank debits. Stripe states webhooks are required for fulfilment, because the customer may never reach the success page ([fulfilment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page)).
- Subscriptions: `invoice.paid` (grant or extend access when the subscription is `active`), `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`. Statuses include `active`, `past_due`, `unpaid`, `canceled`; Stripe says to revoke access on `canceled` or `unpaid`. `entitlements.active_entitlement_summary.updated` reports feature access directly. Failed deliveries are retried for up to 3 days in live mode ([subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)).
- Customer portal: Stripe-hosted; customers update payment methods and billing details, change, pause or cancel subscriptions and download invoices. It cannot be shown in an iframe; a portal session expires after 5 minutes if unused ([customer portal](https://docs.stripe.com/customer-management)).

### Leaving

- Stripe transfers card data to a new processor that is PCI DSS Level 1 compliant, as an encrypted file containing card numbers, customer emails and metadata. The request goes through Stripe support.
- "Sie können die mit Link gespeicherten Zahlungsanmeldedaten nicht zwischen Zahlungsabwicklern übertragen." Link-saved credentials are left out of exports.
- Payment history, subscriptions and other objects are not exported; they are read through the API or Dashboard, which stay available until the account is closed ([PAN export](https://docs.stripe.com/get-started/data-migrations/pan-export)).
- SEPA mandates and wallet tokens are not mentioned on that page: **not verified**.

## Stripe Managed Payments (Stripe as MoR)

### Fees and fixed costs

- 3.5% per successful transaction on top of the standard processing fee; no setup fee or monthly minimum ([product page](https://stripe.com/de/managed-payments)).
- The 3.5% is "calculated on the full amount, including indirect taxes such as VAT or sales tax". Total fee = processing fee + Managed Payments fee + international fee (if any) + conversion fee (if any). Subscriptions add the Billing fee of 0.7%. No conversion fee with Adaptive Pricing, which is always on ([support](https://support.stripe.com/questions/managed-payments-pricing)).
- Disputes: the dispute fee still applies; Stripe covers the evidence-submission fee when it contests ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).

### Availability and limits

- Business locations include DE. Access is decided by an eligibility review "die Faktoren wie Unternehmenstyp und Region berücksichtigt". Only digital products with an approved tax code; SaaS for personal use (`txcd_10103000`) is on the list. Fully automated products only ([eligibility](https://docs.stripe.com/payments/managed-payments/eligibility)).
- Works only with Stripe Checkout and Payment Links; not with Elements or the Payment Intents API. Subscriptions can only be created through Checkout or Payment Links. Custom domains on the checkout are not supported ([overview](https://docs.stripe.com/payments/managed-payments), [how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).
- Cards, Apple Pay, Google Pay and Link are supported globally. SEPA Direct Debit is in private preview; Klarna is US-only and off by default ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).
- The customer sees Link as merchant of record ("Über Link verkauft"); the card statement reads `LINK.COM* [descriptor]`; receipts and invoices are sent by Link. Stripe may refund within 60 days, and may refund without consent if the seller does not answer a support escalation within 48 hours ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).
- Whether the product is generally available or in preview is not stated on the pages read.

### What the seller still does for VAT

- In the covered countries (all 27 EU states, UK, CH, NO, US, CA and others, 80+ in total) Stripe calculates, collects, registers, files, remits and issues the tax invoices: "Sie müssen nichts tun". Domestic sales in Germany are covered.
- In countries not covered, the seller remains responsible for registration, collection and filing; Stripe Tax calculation is then available at no extra fee, and invoices for those sales carry the seller's name and tax details ([tax compliance](https://docs.stripe.com/payments/managed-payments/tax-compliance)).
- How the seller books and invoices its own supply to Stripe/Link is not described in the pages read: **not verified**.

### Payment status and leaving

- Same Stripe account, objects and webhooks as above. Customers manage orders, cancel or update subscriptions and update payment methods on link.com; the Stripe customer portal can be offered as well ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works), [customer portal](https://docs.stripe.com/customer-management)).
- Leaving uses the same PAN export, with the same exclusion of Link-saved credentials ([PAN export](https://docs.stripe.com/get-started/data-migrations/pan-export)). Managed Payments checkouts use Link for the transaction ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)). What share of customers' cards that exclusion covers is **not verified**.

## Paddle

### Fees and fixed costs

- 5% + 50¢ per checkout transaction. "No monthly fees, migration fees, or hidden extras." Products under $10 are not covered by the standard rate: "you can contact us for bespoke pricing" ([pricing](https://www.paddle.com/pricing)).
- Payouts are monthly: the balance becomes a payout on the 1st and is sent by the 15th; no withdrawal on demand. Minimum $100 / €100 / £100, below which the balance rolls over ([when and how do I get paid](https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid)).
- Payout fees: usually none when the payout currency matches the bank's country; $/€/£15 for international SWIFT transfers; up to 1.5% conversion margin when the payout currency differs from the balance currency ([payout fees](https://www.paddle.com/help/manage/get-paid/is-there-a-fee-taken-for-payouts)).
- Germany is not on Paddle's list of unsupported countries; Paddle "works with software businesses anywhere in the world" except those ([supported countries](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle)).

### What the seller still does for VAT

- "Paddle acts as a reseller of your product, and is, therefore, the 'seller on record'"; it collects and pays the sales tax and VAT ([how Paddle takes on VAT](https://www.paddle.com/help/start/intro-to-paddle/how-paddle-is-able-to-take-on-your-vat-and-tax-responsibilities), [pricing](https://www.paddle.com/pricing)).
- The seller's own sale is to Paddle. Paddle says the seller does not charge it VAT: the sale is "a cross-border transaction between two businesses (B2B)" and "subject to reverse charge in the country of the buyer's tax residency (i.e. UK for Paddle)" ([help](https://www.paddle.com/help/manage/get-paid/should-i-charge-paddle-vattax-for-payouts)).
- The seller does not have to invoice Paddle: Paddle generates a "Reverse Invoice" for each payout ([help](https://www.paddle.com/help/manage/get-paid/do-i-need-to-invoice-paddle-for-my-payout)). The terms add that the seller stays "solely responsible for accounting for and complying with its own legal and regulatory obligations" and must tell Paddle of changes to its VAT registration status ([terms, cl. 7.3–7.4](https://www.paddle.com/legal/terms)).
- Contracting entity: Paddle.com Inc. for US buyers, otherwise Paddle.com Market Limited (England and Wales) per the terms as read. A search result also named an Irish entity, Paddle Payments Ltd., "depending on where you're based"; that wording was not found on the pages fetched. Which entity buys from a German seller, and the German reporting that follows from it, is **not verified**.

### Payment status and leaving

- Webhooks: `transaction.completed` confirms a purchase; `subscription.created` is where Paddle suggests granting access; `subscription.updated` covers renewals, plan changes, pauses and cancellations; also `subscription.activated`, `subscription.past_due`, `subscription.canceled`, `subscription.paused`, `transaction.payment_failed` ([webhooks overview](https://developer.paddle.com/webhooks/overview)).
- Delivery: the endpoint must answer `200` within five seconds; live accounts get up to 60 attempts over about two days; failed notifications can be replayed through the API ([respond to webhooks](https://developer.paddle.com/webhooks/respond-to-webhooks)).
- Customer portal: "a secure, Paddle-hosted app", included by default; customers cancel, update payment methods and download invoices ([customer portal](https://developer.paddle.com/concepts/customer-portal)).
- Leaving: the seller asks Paddle to move payment details to the new provider's PCI-compliant vault; after security checks Paddle transfers them "within 2 weeks", server to server by SFTP. Subscriber data is exported from the dashboard. No cost is mentioned ([migration guide](https://www.paddle.com/seller-guides/subscription-migration)). Either side can terminate on 30 days' written notice ([terms, cl. 16.1](https://www.paddle.com/legal/terms)).

## Polar

### Fees and fixed costs

- Starter: free, 5% + 50¢. Pro $20/month, 3.8% + 40¢. Growth $100/month, 3.6% + 35¢. Scale $400/month, 3.4% + 30¢. The older 4% + 40¢ rate applies only to organisations created before 2026-05-27.
- +1.5% for cards issued outside the US. Fees are calculated on the total the customer pays, tax included. Fees are not returned on refunds. Disputes cost $15 each, whatever the outcome ([fees](https://polar.sh/docs/merchant-of-record/fees)).
- Payouts are manual, at most one request every 24 hours. Stripe's payout fees are passed on: 0.25% + $0.25 per payout; cross-border transfer fee of 0.25% for euro countries; $2 per payout when there was no other payout in the previous 30 days. Minimum balance for a EUR payout: $13. Organisations created on or after 2026-05-12 have a 7-day settlement hold ([payouts](https://polar.sh/docs/features/finance/payouts)).
- Germany is on the list of countries Polar pays out to (through Stripe Connect Express). Individuals are accepted "if Stripe Connect Express supports individuals in your country"; the page points to a Stripe lookup and does not answer for Germany ([supported countries](https://polar.sh/docs/merchant-of-record/supported-countries)): **not verified**.

### What the seller still does for VAT

- "Polar is liable for registering, collecting, filing and paying sales tax worldwide." The seller remains "responsible for income tax on your earnings in your own country". EU business customers with a VAT number are billed with reverse charge by Polar ([MoR introduction](https://polar.sh/docs/merchant-of-record/introduction)).
- For each payout the seller can generate a reverse invoice that "lists the sales Polar made on your behalf, minus its fees", with the seller's billing details and VAT number ([payouts](https://polar.sh/docs/features/finance/payouts)).
- The selling entity is not named on the pages read. The migration guide says Polar's Stripe account is in the US ([migrate away](https://polar.sh/docs/migrate-away)). The VAT treatment of the seller's supply to Polar is **not verified**.

### Payment status and leaving

- Webhooks: `order.paid` ("Use it to fulfill purchases"), `order.refunded`, `subscription.active`, `subscription.past_due`, `subscription.canceled` (access may continue to period end), `subscription.revoked` (customer loses access), `subscription.uncanceled`, and `customer.state_changed`, which carries active subscriptions and granted benefits ([webhook events](https://polar.sh/docs/integrate/webhooks/events)).
- Customer portal: hosted at `polar.sh/<org-slug>/portal`, cannot be turned off or branded; customers cancel, change payment methods, retry failed orders and download invoices. A pre-authenticated link is created through the API ([customer portal](https://polar.sh/docs/features/customer-portal)).
- Leaving: "Migrations are not self-serve today"; the seller emails support. Customers and saved cards move; Link and some other methods do not. Order history and invoices stay in Polar. Active subscriptions are recreated on the new provider and cancelled on Polar. No migration fee. A move to the seller's own Stripe account takes "a few business days"; other providers "usually take several weeks" and must be PCI DSS Level 1 compliant. Payouts are paused "for at least 120 days". Renewals on European or UK cards may be declined until the customer re-authenticates ([migrate away](https://polar.sh/docs/migrate-away)).

## Other merchants of record

Only the pages cited were read. Webhooks, customer portal, VAT paperwork for the seller and export paths were **not checked** for these three.

- **Creem.** 3.9% + 40¢ per successful transaction, $0 monthly, $0 setup, "No international card fees"; payouts on the 1st and 15th; describes itself as merchant of record handling taxes and chargebacks ([pricing](https://www.creem.io/pricing)). Germany is on the list of supported merchant countries ([supported countries](https://docs.creem.io/merchant-of-record/supported-countries)).
- **Dodo Payments.** 4% + 40¢ for domestic US transactions; +1.5% for cards and methods outside the US; +0.5% for subscriptions; $1 per refund; $30 per dispute; no setup or monthly fee. The page's table lists standard payouts as free while its FAQ states a $5 fee for payouts under $1,000 ([pricing](https://dodopayments.com/pricing)). Whether sellers in Germany are onboarded was not found ([countries page covers customers only](https://docs.dodopayments.com/miscellaneous/list-of-countries-we-accept-payments-from)).
- **FastSpring.** Merchant of record; pricing is by quote, no rates published ([pricing](https://fastspring.com/pricing/)).
- **Lemon Squeezy.** Closed to new sign-ups since 2026-11-16; stops processing on 2027-03-31; existing sellers in supported countries are pointed to Stripe Managed Payments ([goodbye post](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy)).

## Not verified

- How the Kleinunternehmer rule (§ 19 UStG) interacts with § 3a Abs. 5, the €10,000 threshold and OSS.
- The VAT treatment and reporting of the seller's own supply to each MoR (entity and country of the buyer for a German seller at Paddle, Polar and Stripe Managed Payments), and of provider fees under § 13b UStG.
- Whether a German sole proprietor passes onboarding at Paddle, Polar and the Stripe Managed Payments eligibility review.
- Whether Stripe Managed Payments is generally available.
- What share of saved payment methods would be excluded from a Stripe export because they are held by Link; whether SEPA mandates can be moved.
- Paddle's rate for products under $10.
- How Dodo Payments' surcharges combine, and its payout fee.
- Webhooks, portal, seller paperwork and exit path for Creem, Dodo Payments and FastSpring.
- Tax obligations outside the EU when selling as seller of record.
- The statute texts were read through an automated summary; quoted fragments are as returned by it.
