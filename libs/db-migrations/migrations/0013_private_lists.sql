ALTER TABLE `shopping_list` ADD `owner_id` text;--> statement-breakpoint
ALTER TABLE `shopping_list` ADD `shared` integer DEFAULT true NOT NULL;