CREATE TABLE `admins` (
	`slot` integer PRIMARY KEY NOT NULL,
	`uid` text NOT NULL
);

CREATE TABLE `cases` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`state` text NOT NULL,
	`dates` text NOT NULL,
	`employee` text,
	`token` text,
	`expires` integer,
	`photo` text,
	`lat` real,
	`lng` real,
	`accuracy` real,
	`address` text,
	`captured` integer,
	`uploaded` integer,
	`status` text DEFAULT 'Pending' NOT NULL
);

CREATE UNIQUE INDEX `cases_token_unique` ON `cases` (`token`);
CREATE INDEX `case_status` ON `cases` (`status`);
CREATE TABLE `drivers` (
	`source` integer PRIMARY KEY NOT NULL,
	`candidate` text NOT NULL,
	`refs` text,
	`mobile` text NOT NULL,
	`created` text NOT NULL,
	`dob` text NOT NULL,
	`region` text,
	`lookup` text NOT NULL,
	`employment` text NOT NULL,
	`review` text NOT NULL,
	`flag` integer NOT NULL
);

CREATE TABLE `imports` (
	`version` text PRIMARY KEY NOT NULL,
	`completed` integer NOT NULL,
	`drivers` integer NOT NULL,
	`cases` integer NOT NULL
);

ALTER TABLE `cases` ADD `source` integer;
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`ref` text NOT NULL,
	`actor` text NOT NULL,
	`state` text NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	`provider` text,
	FOREIGN KEY (`ref`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE no action
);

CREATE UNIQUE INDEX `messages_provider_unique` ON `messages` (`provider`);
CREATE INDEX `messages_by_ref` ON `messages` (`ref`,`created`);
CREATE TABLE `staff` (
	`id` text PRIMARY KEY NOT NULL,
	`uid` text,
	`email` text,
	`invite` text,
	`until` integer,
	`enabled` integer DEFAULT 0 NOT NULL,
	`initial` integer,
	`started` integer
);

CREATE UNIQUE INDEX `staff_uid_unique` ON `staff` (`uid`);
CREATE UNIQUE INDEX `staff_email_unique` ON `staff` (`email`);
CREATE UNIQUE INDEX `staff_invite_unique` ON `staff` (`invite`);
ALTER TABLE `cases` ADD `assignedAt` integer;
ALTER TABLE `cases` ADD `priorEmployee` text;
CREATE INDEX `by_owner` ON `cases` (`employee`,`uploaded`);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE photos (path TEXT PRIMARY KEY, data BLOB NOT NULL);
