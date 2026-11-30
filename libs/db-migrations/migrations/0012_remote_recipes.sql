CREATE TABLE `remote_recipe` (
	`id` text PRIMARY KEY NOT NULL,
	`uri` text NOT NULL,
	`actor_uri` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`image_url` text,
	`servings` integer,
	`prep_minutes` integer,
	`cook_minutes` integer,
	`cuisine` text,
	`tags` text NOT NULL,
	`ingredients` text NOT NULL,
	`steps` text NOT NULL,
	`published_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`actor_uri`) REFERENCES `remote_actor`(`uri`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `remote_recipe_uri_unique` ON `remote_recipe` (`uri`);--> statement-breakpoint
CREATE INDEX `remote_recipe_actor_idx` ON `remote_recipe` (`actor_uri`);--> statement-breakpoint
CREATE INDEX `remote_recipe_published_idx` ON `remote_recipe` (`published_at`);