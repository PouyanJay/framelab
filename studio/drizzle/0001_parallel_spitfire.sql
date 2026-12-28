CREATE TABLE `release_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`payload` text NOT NULL,
	`state` text NOT NULL,
	`updated` text NOT NULL,
	`video` text
);
