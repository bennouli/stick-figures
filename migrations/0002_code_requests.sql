-- One row per sign-in code sent: to which address, lower-cased, and when, in milliseconds since 1970.
-- Counted to limit the codes one address is sent in an hour and in a day (worker/codeRequests.ts).
-- Named like Better Auth's tables beside it.
create table "codeRequest" ("email" text not null, "sentAt" integer not null);

create index "codeRequest_email_sentAt_idx" on "codeRequest" ("email", "sentAt");
