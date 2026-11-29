CREATE TABLE `AdminPassword` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `AdminPassword_name_key` ON `AdminPassword` (`name`);--> statement-breakpoint
CREATE TABLE `BlogLikes` (
	`id` text PRIMARY KEY NOT NULL,
	`fingerprint` text NOT NULL,
	`blogPost` text NOT NULL,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `GalleryImage` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`path` text NOT NULL,
	`w` integer NOT NULL,
	`h` integer NOT NULL,
	`thmb_w` integer NOT NULL,
	`thmb_h` integer NOT NULL,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL,
	`categoryId` text,
	`url` text,
	`urlExpires` integer DEFAULT (unixepoch()) NOT NULL,
	`urlLg` text,
	`urlLgExpires` integer DEFAULT (unixepoch()) NOT NULL,
	`displayIndex` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`categoryId`) REFERENCES `ImageCategory`(`id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ImageCategory` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ImageCategory_name_key` ON `ImageCategory` (`name`);--> statement-breakpoint
CREATE TABLE `SessionToken` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`expires` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `SessionToken_token_key` ON `SessionToken` (`token`);