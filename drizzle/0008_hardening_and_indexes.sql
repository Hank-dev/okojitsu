CREATE UNIQUE INDEX IF NOT EXISTS `uq_accounts_email_norm` ON `accounts` (lower(trim(`email`)));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_account_sessions_expires_at` ON `account_sessions` (`expires_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_auth_attempts_expires_at` ON `auth_attempts` (`expires_at`);
--> statement-breakpoint
ALTER TABLE `session_drafts` ADD COLUMN `owner_id` text;
--> statement-breakpoint
UPDATE `session_drafts` SET `owner_id` = json_extract(`payload_json`, '$.ownerId') WHERE `owner_id` IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_session_drafts_owner_updated` ON `session_drafts` (`owner_id`, `updated_at`);
--> statement-breakpoint
ALTER TABLE `sessions` ADD COLUMN `owner_id` text;
--> statement-breakpoint
UPDATE `sessions` SET `owner_id` = json_extract(`payload_json`, '$.ownerId') WHERE `owner_id` IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_sessions_owner_updated` ON `sessions` (`owner_id`, `updated_at`);
