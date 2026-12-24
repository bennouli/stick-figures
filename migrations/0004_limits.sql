-- What the limits on sync are counted by (rule S13), kept as running totals: the push that changes an account's
-- records changes its totals in the same transaction (worker/sync.ts), and so does the cleanup that removes
-- deletion marks (worker/cleanup.ts). So no push has to add up what the account holds.

-- How large a record's content is: the bytes of "doc" as UTF-8. A deletion mark has none.
alter table "record" add column "size" integer not null default 0;
update "record" set "size" = length(cast("doc" as blob)) where "doc" is not null;

-- "records": how many records are not deleted. "deletion_marks": how many are. "bytes": the sizes of all contents.
-- "day": the day of the account's last push, in days since 1970 by UTC. "applied": how many mutations were
-- applied on it. "over_the_day": 1 if the last push could have taken that past the limit of a day, so that nothing
-- of it was applied. It is written by each push for itself.
alter table "account_sync" add column "records" integer not null default 0;
alter table "account_sync" add column "deletion_marks" integer not null default 0;
alter table "account_sync" add column "bytes" integer not null default 0;
alter table "account_sync" add column "day" integer not null default 0;
alter table "account_sync" add column "applied" integer not null default 0;
alter table "account_sync" add column "over_the_day" integer not null default 0;
update "account_sync" set
  "records" = (select count(*) from "record" where "record"."user_id" = "account_sync"."user_id" and "deleted_at" is null),
  "deletion_marks" = (select count(*) from "record" where "record"."user_id" = "account_sync"."user_id" and "deleted_at" is not null),
  "bytes" = (select coalesce(sum("size"), 0) from "record" where "record"."user_id" = "account_sync"."user_id");

-- For a pull: what changed in an account since a version, and how large it is, without reading a content.
drop index "record_user_id_version_idx";
create index "record_user_id_version_size_idx" on "record" ("user_id", "version", "size");
-- For a pull: the names of the records that are not deleted, also without reading a content.
create index "record_live_idx" on "record" ("user_id", "kind", "id", "deleted_at") where "deleted_at" is null;

-- For the daily cleanup: what is older than 30 days, without reading the whole table.
create index "record_deleted_at_idx" on "record" ("deleted_at") where "deleted_at" is not null;
create index "applied_mutation_applied_at_idx" on "applied_mutation" ("applied_at");

-- For the limits on the codes that one network address, and everybody together, are sent in a day (rule A4).
-- "network": which network address asked, as a keyed hash that only the server can make (worker/auth.ts), so
-- that no row says which network address asked for a code to which email address.
-- When an account is deleted, its rows stay for these two limits with an empty "email".
alter table "codeRequest" add column "network" text not null default '';
create index "codeRequest_network_sentAt_idx" on "codeRequest" ("network", "sentAt");
create index "codeRequest_sentAt_idx" on "codeRequest" ("sentAt");
