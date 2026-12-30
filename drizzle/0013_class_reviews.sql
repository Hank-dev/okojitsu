CREATE TABLE `class_reviews` (
	`session_id` text PRIMARY KEY NOT NULL,
	`note` text NOT NULL,
	`games_json` text NOT NULL,
	`updated_at` text NOT NULL
);
