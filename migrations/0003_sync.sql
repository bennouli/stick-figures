-- What an account syncs: three tables beside Better Auth's own, read and written by worker/sync.ts.
-- Named as the spec names them. Every row belongs to a user and goes when the user's row goes.

-- The account's counter. Every push raises it once, and the records that push writes get the new value as
-- their version. A value is never used twice, so this row outlives every record of its account.
create table "account_sync" ("user_id" text not null primary key references "user" ("id") on delete cascade, "seq" integer not null);

-- One row per record. "doc" is the record's content as JSON text; nothing on the server looks inside it.
-- "saved_at" is the clock of the device that saved it, kept to be shown and never compared.
-- A deleted record keeps its row for 30 days as its deletion mark: no "doc", and "deleted_at" set to the
-- server's time in milliseconds since 1970. The check keeps the two together: a row is a record or a deletion
-- mark, never half of each.
create table "record" ("user_id" text not null references "user" ("id") on delete cascade, "kind" text not null, "id" text not null, "version" integer not null, "doc" text, "saved_at" integer not null, "deleted_at" integer, primary key ("user_id", "kind", "id"), check (("doc" is null) = ("deleted_at" is not null)));

-- For a pull: what changed in an account since a version.
create index "record_user_id_version_idx" on "record" ("user_id", "version");

-- Every mutation that was applied, with the version it produced, so that sending it again gets the same
-- answer. Kept 30 days from "applied_at", the server's time in milliseconds since 1970.
create table "applied_mutation" ("user_id" text not null references "user" ("id") on delete cascade, "mutation_id" text not null, "kind" text not null, "id" text not null, "version" integer not null, "applied_at" integer not null, primary key ("user_id", "mutation_id"));
