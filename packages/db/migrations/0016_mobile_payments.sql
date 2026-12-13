CREATE TABLE "mobile_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"store_id" uuid NOT NULL,
	"operation_date" date NOT NULL,
	"amount_bs" numeric(14, 4) NOT NULL,
	"reference" text NOT NULL,
	"payer_bank_code" text,
	"payer_phone" text,
	"payer_id_document" text,
	"daily_close_id" uuid,
	"registered_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	CONSTRAINT "mobile_payments_store_id_reference_key" UNIQUE("store_id","reference"),
	CONSTRAINT "mobile_payments_amount_bs_check" CHECK ("mobile_payments"."amount_bs" > 0),
	CONSTRAINT "mobile_payments_reference_check" CHECK ("mobile_payments"."reference" ~ '^[0-9]{4,20}$'),
	CONSTRAINT "mobile_payments_payer_bank_code_check" CHECK ("mobile_payments"."payer_bank_code" IS NULL OR "mobile_payments"."payer_bank_code" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
ALTER TABLE "mobile_payments" ADD CONSTRAINT "mobile_payments_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_payments" ADD CONSTRAINT "mobile_payments_daily_close_id_daily_closes_id_fk" FOREIGN KEY ("daily_close_id") REFERENCES "public"."daily_closes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_payments" ADD CONSTRAINT "mobile_payments_registered_by_users_id_fk" FOREIGN KEY ("registered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_payments" ADD CONSTRAINT "mobile_payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_payments" ADD CONSTRAINT "mobile_payments_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mobile_payments_daily_close_id_idx" ON "mobile_payments" USING btree ("daily_close_id");--> statement-breakpoint
CREATE INDEX "mobile_payments_registered_by_idx" ON "mobile_payments" USING btree ("registered_by");