CREATE TABLE IF NOT EXISTS "SiteBanners" (
    "Id" integer NOT NULL,
    "Message" text NOT NULL,
    "Variant" integer NOT NULL,
    "IsEnabled" boolean NOT NULL,
    "UpdatedAt" timestamp with time zone NOT NULL,
    "UpdatedById" bigint NULL,
    CONSTRAINT "PK_SiteBanners" PRIMARY KEY ("Id"),
    CONSTRAINT "FK_SiteBanners_Users_UpdatedById" FOREIGN KEY ("UpdatedById") REFERENCES "Users" ("Id") ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS "IX_SiteBanners_UpdatedById" ON "SiteBanners" ("UpdatedById");
