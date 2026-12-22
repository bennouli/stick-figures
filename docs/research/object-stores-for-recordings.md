# Object stores for recordings

Research note. Facts only, no recommendation.
All sources were fetched on **2026-12-22**; every figure below is what the cited page said on that date.
Prices are in USD and exclude tax.

Question: how do Vercel Blob and Cloudflare R2 compare for keeping users' personal audio recordings, and is any other store worth naming?

Standing constraints the reader will judge against (not judged here): near-zero cost until there is revenue; prefer what Vercel offers, but leaving must stay possible.

## Summary table

| | Vercel Blob | Cloudflare R2 (Standard) |
| --- | --- | --- |
| Free allowance | Hobby plan: 1 GB storage, 10,000 simple operations, 2,000 advanced operations, 10 GB Blob Data Transfer per month [V1] | 10 GB-month storage, 1 million Class A, 10 million Class B per month; egress free [C1] |
| What happens past the free allowance | Blob access is lost for 30 days; no overage is charged [V1] | Usage is billed at the paid rates [C1] |
| Terms on the free plan | Hobby is for "personal or non-commercial use" only [V9] | Not checked |
| Paid entry point | Pro: $20/month platform fee, which includes $20 of monthly usage credit [V8] | Pay as you go, no platform fee stated on the pricing page [C1] |
| Storage price | $0.023/GB-month in `iad1`, $0.025 in `fra1`; range $0.023 to $0.041 by region [V2][V3][V4] | $0.015/GB-month now; $0.0185 from 2027-01-01 for new subscriptions and from 2027-03-15 for existing ones [C1][C2] |
| Download price | Blob Data Transfer $0.05/GB (`iad1`, `fra1`; up to $0.117 elsewhere), plus Fast Origin Transfer $0.06/GB on a cache miss, plus CDN Requests [V1][V2][V3][V4] | Free [C1] |
| Operation price | Simple $0.40 per million, advanced $5.00 per million (`iad1`); $0.43 and $5.40 in `fra1` [V3][V4] | Class A $4.50 per million, Class B $0.36 per million; deletes free [C1] |
| Private files | Yes: a store is created private or public and cannot be switched [V5] | Yes: buckets are private unless public access is switched on [C7] |
| Expiring link for the owner | Signed URL, default 1 hour, maximum 7 days [V7] | Presigned URL, 1 second to 7 days [C3] |
| Browser uploads straight to the store | Yes: client token (`upload()`) or presigned `PUT` (`uploadPresigned()`) [V6][V7] | Yes: presigned `PUT` URL; the bucket needs a CORS policy [C3][C8] |
| Resume an interrupted upload | Failed parts are retried within one multipart upload; nothing resumes after a page reload [V5][V11] | Multipart uploads are resumable at the part level; the client keeps the upload ID and part ETags [C4] |
| Largest file | 5 TB [V1] | 5 TiB; 5 GiB in a single request [C5] |
| Regions | 19, one per store, fixed at creation [V5] | Location hints (6, best effort) and jurisdictions (`eu`, `fedramp`) [C6] |
| S3 API | No [V10] | Yes [C9] |

## Vercel Blob

### Free tier and plans

- The Hobby plan includes 1 GB of storage per month, the first 10,000 simple operations, the first 2,000 advanced operations and the first 10 GB of Blob Data Transfer. [V1]
- "The included resource usage for the Hobby plan is shared across all Vercel services in your project." [V1]
- Hobby also includes the first 100 GB of Fast Data Transfer, the first 10 GB of Fast Origin Transfer and the first 1,000,000 CDN Requests. [V12]
- "If you exceed a limit, you lose access to Blob and must wait 30 days to use it again on Hobby. You won't incur overage charges." [V1]
- Vercel's terms say: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." [V9]
- Pro costs $20/month as a platform fee and that fee includes $20 of monthly usage credit. The credit applies to all managed infrastructure resources from the first unit used, and unused credit expires at the end of the month. [V8]
- On Pro, Blob storage and operations are "Usage-based" with no separate included amount; Blob Data Transfer is listed as "Flat Rate CDN". [V1]
- Flat Rate CDN is a Pro feature that must be switched on. Its lowest tier is included with Pro and has a capacity of 1 million CDN requests and 1 TB of data transfer a month. While it is on, CDN Requests, Fast Data Transfer and Blob Data Transfer are covered by the tier and not billed per unit. Fast Origin Transfer is not in the covered list. [V13]
- Flat Rate CDN is "not eligible for", among others, "Large-scale delivery of media or files where such delivery constitutes a majority of bandwidth usage" and "Use of the CDN as a storage or file hosting system". If usage falls in those categories "as determined by Vercel", Vercel may move projects to its Flex CDN tier, require migration to another plan or product, or limit service. [V13]

### Prices

Blob prices depend on the store's region. [V2]

| Resource | `iad1` (Washington, D.C.) [V3] | `fra1` (Frankfurt) [V4] | Range over all regions [V2] |
| --- | --- | --- | --- |
| Blob Storage Size, per GB-month | $0.023 | $0.025 | $0.023 to $0.041 |
| Blob Simple Operations, per million | $0.40 | $0.43 | $0.35 to $0.56 |
| Blob Advanced Operations, per million | $5.00 | $5.40 | $4.50 to $7.00 |
| Blob Data Transfer, per GB | $0.05 | $0.05 | $0.05 to $0.117 |
| Fast Origin Transfer, per GB | $0.06 | $0.06 | $0.06 to $0.43 |
| Fast Data Transfer, per GB | $0.15 | $0.15 | $0.15 to $0.35 |
| CDN Requests, per million | $2.00 | $2.60 | $2.00 to $3.20 |

What each meter counts: [V1][V5]

- Storage: the store size is sampled every 15 minutes and averaged over the billing period.
- Simple operation: a metadata request, or a read by URL that misses the cache. Cache hits are not counted.
- Advanced operation: creating a store, uploading, copying, listing, setting a TTL. A multipart upload costs one to start, one per part and one to complete. Deletes are free. Browsing the store in the dashboard counts too.
- Blob Data Transfer: "applies when a browser downloads a public blob or a Vercel Function fetches a private blob". Uploads do not incur it.
- Fast Origin Transfer: "Data the CDN fetches from the store on a cache miss."
- CDN Requests: every request to a blob URL, cache hits included.
- Blobs larger than 512 MB are never cached, so every read of one pays Fast Origin Transfer and a simple operation.

Private delivery has two documented paths, and they cost differently: [V1][V14]

1. A Vercel Function fetches the blob and streams it to the browser. Charged: Blob Data Transfer plus Fast Origin Transfer on a cache miss for the fetch, then Fast Data Transfer plus Fast Origin Transfer for the response to the browser. The docs add: "Avoid streaming files larger than 100 MB through a function unless traffic is low."
2. The server issues a signed URL and the browser downloads from the store. The signed URL page states no price. See "Not verified".

Client uploads have no data transfer charge. Server uploads pay Fast Data Transfer when the app receives the file. [V1]

### Private files and expiring links

- A store is private or public. "You can't change the mode later." [V5]
- "Private Vercel Blob stores require authentication for reads and writes. Unlike a public blob URL, a private blob URL alone doesn't grant access. Your application decides who can read each file." [V14]
- Private storage needs `@vercel/blob` 2.3 or later. [V14]
- Signed URLs: the server calls `issueSignedToken()` with a `pathname` (one blob, or the whole store if omitted), a list of operations (`get`, `head`, `put`, `delete`) and `validUntil`, which is "Maximum 7 days from now. Defaults to 1 hour from now." `presignUrl()` then signs a URL for one operation on one pathname and can shorten the lifetime further. [V7]
- The app does the ownership check itself, before issuing the token. The store has no notion of a user. [V7][V14]

### Browser uploads and resuming

- "With a client upload, the browser sends the file directly to Vercel Blob. Your server must authenticate the user and authorize the upload before it issues a token. The file never passes through your server." [V6]
- Two mechanisms: `upload()` with a server route running `handleUpload()` (needs the long-lived `BLOB_READ_WRITE_TOKEN`), or `uploadPresigned()` with `handleUploadPresigned()` (works with OIDC, no long-lived token). [V5][V7]
- The server can restrict `allowedContentTypes` and `maximumSizeInBytes` per token. [V5][V7]
- When the upload finishes, Vercel Blob calls the app's route (`onUploadCompleted`). It retries up to 5 times on a 429, 500, 502, 503 or 504 response and not on a 400. It cannot reach `localhost`. [V5][V6]
- Server uploads through a Vercel Function are limited by the 4.5 MB default request body limit. [V6]
- Multipart: "Use multipart uploads for files larger than 100 MB. The SDK splits the file into parts, uploads them in parallel, and reports progress. If a transfer fails, the SDK can retry the affected part." Parts must be at least 5 MB except the last. [V5][V15]
- Resuming after a reload is not offered by the high-level call. Vercel's own guide says: "Vercel Blob has no TUS endpoint", and `multipart: true` "starts a new upload each time; it doesn't resume from a saved TUS URL after a page reload." [V11]
- A manual API exists (`createMultipartUpload()`, `uploadPart()`, `completeMultipartUpload()`, keyed by `key` and `uploadId`). Whether it can be driven from the browser with a client token to resume across reloads was not confirmed. See "Not verified". [V15]

### Size limits and rate limits

- Maximum file size 5 TB. Maximum cached blob size 512 MB. [V1]
- Operation rate limits: Hobby 1,200 simple and 1,500 advanced per minute; Pro 7,200 and 4,500. [V1]

### Regions

- "You can create Blob stores in any of the 19 regions." "You cannot change the region once the store is created." [V5]
- Storage is on Amazon S3 underneath. [V5]

### Moving the files elsewhere

- "Vercel Blob has no S3-compatible API." [V10]
- Access is through the `@vercel/blob` SDK (JavaScript, Python), plain HTTPS `GET` with a bearer token, and the `vercel blob` CLI (`list`, `get`, `put`, `copy`, `delete`). [V14][V16]
- `list()` returns up to 1,000 blobs per page with a cursor. [V15]
- `put()` has no option for custom metadata; such fields live in the app's database. [V17]
- The docs describe migrating into Vercel Blob from other providers. No export tool or outbound migration guide was found on the pages read. An exit is a script that lists and downloads each blob; the listing is billed as advanced operations and the downloads as Blob Data Transfer. [V1][V17]
- "Your backend can read and write blobs from any host with a read-write token." [V17]

## Cloudflare R2

### Free tier

- 10 GB-month of storage, 1 million Class A operations and 10 million Class B operations per month. Egress is free. [C1]
- "The free tier only applies to Standard storage, and does not apply to Infrequent Access storage." [C1]

### Prices

| | Standard | Infrequent Access |
| --- | --- | --- |
| Storage, per GB-month | $0.015, changing to $0.0185 | $0.01 |
| Class A operations, per million | $4.50 | $9.00 |
| Class B operations, per million | $0.36 | $0.90 |
| Data retrieval, per GB | None | $0.01 |
| Egress | Free | Free |

Source: [C1]

- The storage price change, announced 2026-12-08: new pay-as-you-go subscriptions from 2027-01-01 pay $0.0185; subscriptions started before that keep $0.015 until 2027-03-15. "All other R2 rates stay the same, and egress remains free." [C1][C2]
- Class A covers writes and lists, including `PutObject`, `CreateMultipartUpload`, `UploadPart`, `CompleteMultipartUpload`, `ListObjects`. Class B covers reads, including `GetObject` and `HeadObject`. `DeleteObject` and `AbortMultipartUpload` are free. [C1]
- "Cloudflare rounds up your usage to the next billing unit": 1.1 GB-month is billed as 2 GB-month, and one million and one operations as two million. [C1]
- A GB-month is the average of the daily peak storage over 30 days. [C1]
- Infrequent Access has a 30-day minimum storage duration. Standard has none. [C1]
- Free egress covers the S3 API, the Workers API and `r2.dev` domains. "If you connect other metered services to an R2 bucket, you may be charged by those services." [C1]

### Private files and expiring links

- "By default, buckets are never publicly accessible and will always require explicit user permission to enable." [C7]
- A presigned URL authorises "a specific operation (like `GetObject` or `PutObject`) on a specific object until the URL expires". Expiry: "from 1 second to 7 days (604,800 seconds)". Supported methods: `GET`, `HEAD`, `PUT`, `DELETE`. `POST` form uploads are not supported. [C3]
- "The same presigned URL can be reused multiple times until it expires." [C3]
- Presigned URLs work only on the S3 API domain (`<ACCOUNT_ID>.r2.cloudflarestorage.com`) and "cannot be used with custom domains". [C3]
- They are signed with an S3 client and R2 access keys; the R2 Workers binding cannot generate them. [C3]
- As with Vercel Blob, the app checks ownership before it signs. [C3]

### Browser uploads and resuming

- "For client-side uploads where users upload directly to R2 without going through your server, generate a presigned PUT URL. Your server creates the URL and the client uploads to it." [C4]
- The bucket needs a CORS policy, or browser requests to presigned URLs fail. Expired presigned URLs return a 403 without CORS headers, so browser code cannot read the error. [C8]
- A single-request upload is not resumable: "No — must restart the entire upload". A multipart upload is: "Yes — only failed parts need to be retried". [C4]
- Multipart rules: parts of 5 MiB to 5 GiB, at most 10,000 parts, all parts except the last the same size. "In most cases, the multipart state (the uploadId and uploaded part ETags) is tracked by the client". [C4][C5]
- "Incomplete multipart uploads are automatically aborted after 7 days by default." This can be changed with a lifecycle policy. [C4]
- The docs show multipart through a Worker and through an S3 SDK. A browser sending each part to its own presigned `UploadPart` URL is not shown on the pages read. See "Not verified".

### Size limits

- Object size 5 TiB. Maximum upload 5 GiB single-part, 4.995 TiB multipart. Object key 1,024 bytes. Custom metadata 8,192 bytes. [C5]
- One write per second to the same key. [C5]

### Regions

- Location hints: `wnam`, `enam`, `weur`, `eeur`, `apac`, `oc`. They are "a best effort and not a guarantee". [C6]
- Jurisdictional restrictions "guarantee objects in a bucket are stored within a specific jurisdiction": `eu` (European Union) and `fedramp`. [C6]

### Moving the files elsewhere

- R2 implements the S3 API, including `ListObjectsV2`, `GetObject`, `PutObject` and the multipart calls. Not implemented: object versioning and the older `PutBucketLifecycle` call, among others. [C9]
- Any S3 tool can therefore copy a bucket out (the R2 docs themselves list rclone as an upload method). [C4]
- Copying out costs Class B operations only; egress is free. [C1]
- Super Slurper and Sippy migrate data into R2, not out of it. [C1]

## Other stores

Only stores with a clear lead on one of the listed criteria are named. Neither was examined as deeply as the two above.

### Backblaze B2: lower storage price

- Storage "Starts at $6.95 / TB / mo", which is $0.00695 per GB. "First 10GB storage is always free." [B1]
- Egress is free up to 3 times the average monthly storage, then $0.01/GB. [B1]
- "Class A, B, and C API calls are free for pay-as-you-go customers." [B1]
- No minimum file size or storage duration fees. [B1]
- S3-compatible API with "pre-signed URLs for downloading and uploading". Not supported: ACLs, IAM roles, object tagging, browser `POST` uploads to presigned URLs. [B2]
- Not checked: regions, multipart limits, CORS set-up, private-bucket details.

### Supabase Storage: resumable uploads as a built-in feature

- "Supabase Storage implements the TUS protocol" for resumable uploads from the browser. Chunks must be 6 MB. "Each upload URL is valid for up to 24 hours." [S1]
- Free plan: 1 GB file storage, 5 GB egress, maximum file upload size 50 MB. "Free projects are paused after 1 week of inactivity." [S2]
- Pro plan: from $25/month, 100 GB file storage included then $0.0213 per GB, 250 GB egress included then $0.09 per GB, maximum file upload size 500 GB. [S2]
- It also has an S3 endpoint, according to Vercel's migration guide. [V11]
- A one-hour recording at 128 kbit/s is 57.6 MB (see below), which is over the free plan's 50 MB file limit.

Tigris was considered; its pricing page could not be fetched (HTTP 404 at the URL tried), so nothing is stated about it.

## Worked figure

### Assumptions

- **Compressed:** 128 kbit/s constant bitrate (a common setting for AAC, MP3 or Opus stereo).
- **Uncompressed WAV:** 44.1 kHz, 16-bit, 2 channels (CD quality), header ignored.
- 1 GB = 1,000,000,000 bytes.
- The recordings sit in the store for the whole month.
- **Downloads:** each recording is downloaded once in full during the month, so the download volume equals the stored volume. Costs scale linearly with the number of plays.
- Every download is a cache miss on Vercel (a private file played once by one person).
- Figures are **marginal** cost at paid rates, with no free allowance subtracted. Free allowances belong to the account, not to each user; see "How many users fit in the free allowance".

### Sizes

| Format | Bytes per second | Per hour | 10 hours |
| --- | --- | --- | --- |
| 128 kbit/s | 128,000 / 8 = 16,000 | 16,000 x 3,600 = 57,600,000 B = 0.0576 GB | 0.576 GB |
| WAV 44.1 kHz, 16-bit, stereo | 44,100 x 2 bytes x 2 channels = 176,400 | 176,400 x 3,600 = 635,040,000 B = 0.63504 GB | 6.3504 GB |

The WAV is 176,400 / 16,000 = 11.025 times larger. Mono WAV is half the stereo size. 48 kHz, 24-bit stereo is 288,000 bytes per second, 1.63 times the figure used here.

### Rates per GB used

| | Storage per GB-month | Download per GB |
| --- | --- | --- |
| Vercel Blob `iad1`, signed URL | $0.023 | $0.05 Blob Data Transfer + $0.06 Fast Origin Transfer = $0.11 (assumed, see "Not verified") |
| Vercel Blob `iad1`, streamed through a Function | $0.023 | $0.05 + $0.06 to fetch, + $0.15 Fast Data Transfer + $0.06 Fast Origin Transfer to respond = $0.32 [V1] |
| R2, rate until the 2027 change | $0.015 | $0 |
| R2, rate after the 2027 change | $0.0185 | $0 |
| Backblaze B2 | $0.00695 | $0 (download volume is 1x storage, inside the 3x free allowance) |

For `fra1`, storage is $0.025 and the download rates are the same as `iad1`.
Function compute time and CDN Requests are left out of the Vercel figures.

### Cost per user per month

Each cell is size x rate. Example: 10 hours compressed on Vercel Blob with a signed URL is 0.576 x $0.023 = $0.0132 storage plus 0.576 x $0.11 = $0.0634 download.

| Case (size) | | Vercel Blob, signed URL | Vercel Blob, via Function | R2 at $0.015 | R2 at $0.0185 | B2 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 h compressed (0.0576 GB) | Storage | $0.0013 | $0.0013 | $0.0009 | $0.0011 | $0.0004 |
| | Download | $0.0063 | $0.0184 | $0 | $0 | $0 |
| | **Total** | **$0.0077** | **$0.0198** | **$0.0009** | **$0.0011** | **$0.0004** |
| 10 h compressed (0.576 GB) | Storage | $0.0132 | $0.0132 | $0.0086 | $0.0107 | $0.0040 |
| | Download | $0.0634 | $0.1843 | $0 | $0 | $0 |
| | **Total** | **$0.0766** | **$0.1976** | **$0.0086** | **$0.0107** | **$0.0040** |
| 1 h WAV (0.63504 GB) | Storage | $0.0146 | $0.0146 | $0.0095 | $0.0117 | $0.0044 |
| | Download | $0.0699 | $0.2032 | $0 | $0 | $0 |
| | **Total** | **$0.0845** | **$0.2178** | **$0.0095** | **$0.0117** | **$0.0044** |
| 10 h WAV (6.3504 GB) | Storage | $0.1461 | $0.1461 | $0.0953 | $0.1175 | $0.0441 |
| | Download | $0.6985 | $2.0321 | $0 | $0 | $0 |
| | **Total** | **$0.8446** | **$2.1782** | **$0.0953** | **$0.1175** | **$0.0441** |

With `fra1` storage ($0.025) the Vercel storage rows become $0.0014, $0.0144, $0.0159 and $0.1588.

On Vercel Pro with Flat Rate CDN switched on, Blob Data Transfer and Fast Data Transfer are covered by the tier (1 TB a month on the included tier) [V13], which leaves Fast Origin Transfer: $0.06/GB on the signed URL path, $0.12/GB through a Function. This holds only while the usage is eligible: media delivery that makes up the majority of bandwidth is listed as out of scope for Flat Rate CDN. [V13]

### Operations

Operations are small beside storage and transfer. Example: 10 hours stored as 20 recordings of 30 minutes, each uploaded once and played once.

- Vercel Blob `iad1`: 20 uploads x $5.00 / 1,000,000 = $0.0001; 20 cache-miss reads x $0.40 / 1,000,000 = $0.000008. [V3]
- R2: 20 Class A x $4.50 / 1,000,000 = $0.00009; 20 Class B x $0.36 / 1,000,000 = $0.000007. [C1]
- Multipart uploads multiply the write count (parts + 2 on both stores). [V1][C1]

### How many users fit in the free allowance

Storage only, whole users, nothing else in the account.

| Per user | Size | Vercel Hobby, 1 GB [V1] | R2, 10 GB [C1] |
| --- | --- | --- | --- |
| 1 h compressed | 0.0576 GB | 1 / 0.0576 = 17 | 10 / 0.0576 = 173 |
| 10 h compressed | 0.576 GB | 1 / 0.576 = 1 | 10 / 0.576 = 17 |
| 1 h WAV | 0.63504 GB | 1 / 0.63504 = 1 | 10 / 0.63504 = 15 |
| 10 h WAV | 6.3504 GB | 0 | 10 / 6.3504 = 1 |

- Vercel Hobby also caps downloads at 10 GB of Blob Data Transfer and 10 GB of Fast Origin Transfer a month, shared across the project's Vercel services. Under the download assumption above, storage runs out first. [V1][V12]
- On Vercel Pro the $20 monthly credit is shared with every other metered Vercel resource. If all of it went to Blob storage in `iad1` it would pay for 20 / 0.023 = 869 GB-months. [V3][V8]
- Past the free 10 GB, R2 bills whole GB-months, rounded up. [C1]

### Size thresholds a single file crosses

- A one-hour WAV in one file is 635 MB. That is over Vercel Blob's 512 MB cache limit, so every read pays Fast Origin Transfer. [V1]
- It is also over the 100 MB mark above which both vendors point to multipart uploads. [V5][C4]
- A one-hour 128 kbit/s file is 57.6 MB: under 100 MB, over Vercel Functions' 4.5 MB body limit (so it must be a client upload), under R2's 5 GiB single `PUT` limit. [V6][C5]

## Not verified

- **How Vercel bills a browser download through a signed URL on a private store.** The signed URL page gives no price. The $0.11/GB used above assumes it is billed like a direct public download (Blob Data Transfer plus Fast Origin Transfer on a miss). The Function path ($0.32/GB) is documented.
- **Whether Vercel's manual multipart API can run in the browser with a client token**, which is what resuming after a reload would need. The docs only state that the high-level call does not resume.
- **Whether R2 accepts a presigned `UploadPart` from a browser.** `PUT` is a supported presigned method and multipart is documented as resumable, but the two are not shown combined.
- **Whether the Hobby "non-commercial" clause is breached by an app with no revenue yet.** Only the wording of the terms was read.
- **Whether Cloudflare requires a payment card to enable the R2 free tier**, and whether its terms restrict commercial use. Not checked.
- **Backblaze B2 and Supabase Storage** beyond the figures quoted; Tigris not at all.
- **Whether an app whose bandwidth is mostly users' recordings stays eligible for Flat Rate CDN.** The out-of-scope list is quoted above; Vercel decides.
- **Fair use.** Vercel's fair use guidelines list "Media hosting for hot-linking" under "Never fair use" [V18]; whether serving users' own recordings back to them falls under that was not established.
- The quoted prices are list prices on the date checked; taxes and enterprise terms are excluded.

## Sources

All fetched 2026-12-22.

Vercel

- [V1] Vercel Blob Pricing and Limits (page dated 2026-12-16): https://vercel.com/docs/vercel-blob/usage-and-pricing
- [V2] Regional Pricing: https://vercel.com/docs/pricing/regional-pricing
- [V3] Regional pricing, `iad1`: https://vercel.com/docs/pricing/regional-pricing/iad1
- [V4] Regional pricing, `fra1`: https://vercel.com/docs/pricing/regional-pricing/fra1
- [V5] Vercel Blob overview (page dated 2026-12-16): https://vercel.com/docs/vercel-blob
- [V6] Client Uploads with Vercel Blob: https://vercel.com/docs/vercel-blob/client-upload
- [V7] Vercel Signed URLs: https://vercel.com/docs/vercel-blob/vercel-signed-urls
- [V8] Pro plan: https://vercel.com/docs/plans/pro-plan
- [V9] Terms of Service: https://vercel.com/legal/terms
- [V10] Migrate from Supabase Storage to Vercel Blob, section "S3 protocol access": https://vercel.com/kb/guide/migrate-from-supabase-storage-to-vercel-blob
- [V11] Same guide, section "Large and resumable uploads": https://vercel.com/kb/guide/migrate-from-supabase-storage-to-vercel-blob
- [V12] Hobby plan: https://vercel.com/docs/plans/hobby
- [V13] Flat Rate CDN: https://vercel.com/docs/pricing/flat-rate-cdn
- [V14] Private Storage with Vercel Blob (page dated 2026-10-29): https://vercel.com/docs/vercel-blob/private-storage
- [V15] Vercel Blob JS SDK reference: https://vercel.com/docs/vercel-blob/using-blob-sdk
- [V16] `vercel blob` CLI: https://vercel.com/docs/cli/blob
- [V17] Migrate to Vercel Blob: https://vercel.com/docs/vercel-blob/migrate
- [V18] Fair use guidelines: https://vercel.com/docs/limits/fair-use-guidelines

Cloudflare

- [C1] R2 Pricing (page dated 2026-12-15): https://developers.cloudflare.com/r2/pricing/
- [C2] Changelog, "Updates to R2 pricing in 2027" (2026-12-08): https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/
- [C3] R2 Presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- [C4] R2 Upload objects (page dated 2026-12-08): https://developers.cloudflare.com/r2/objects/upload-objects/
- [C5] R2 Limits: https://developers.cloudflare.com/r2/platform/limits/
- [C6] R2 Data location: https://developers.cloudflare.com/r2/reference/data-location/
- [C7] R2 Public buckets: https://developers.cloudflare.com/r2/buckets/public-buckets/
- [C8] R2 CORS: https://developers.cloudflare.com/r2/buckets/cors/
- [C9] R2 S3 API compatibility: https://developers.cloudflare.com/r2/api/s3/api/

Others

- [B1] Backblaze B2 pricing: https://www.backblaze.com/cloud-storage/pricing
- [B2] Backblaze B2 S3-compatible API: https://www.backblaze.com/docs/cloud-storage-s3-compatible-api
- [S1] Supabase resumable uploads: https://supabase.com/docs/guides/storage/uploads/resumable-uploads
- [S2] Supabase pricing: https://supabase.com/pricing
