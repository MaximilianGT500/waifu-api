CREATE TABLE IF NOT EXISTS "AlbumShares" (
    "AlbumId" bigint NOT NULL,
    "Token" text NOT NULL,
    "CreatedAt" timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT "PK_AlbumShares" PRIMARY KEY ("AlbumId"),
    CONSTRAINT "FK_AlbumShares_Albums_AlbumId" FOREIGN KEY ("AlbumId") REFERENCES "Albums" ("Id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "IX_AlbumShares_Token" ON "AlbumShares" ("Token");

CREATE TABLE IF NOT EXISTS "TagFollows" (
    "UserId" bigint NOT NULL,
    "TagId" bigint NOT NULL,
    "CreatedAt" timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT "PK_TagFollows" PRIMARY KEY ("UserId", "TagId"),
    CONSTRAINT "FK_TagFollows_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_TagFollows_Tags_TagId" FOREIGN KEY ("TagId") REFERENCES "Tags" ("Id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "IX_TagFollows_TagId" ON "TagFollows" ("TagId");

CREATE TABLE IF NOT EXISTS "ArtistFollows" (
    "UserId" bigint NOT NULL,
    "ArtistId" bigint NOT NULL,
    "CreatedAt" timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT "PK_ArtistFollows" PRIMARY KEY ("UserId", "ArtistId"),
    CONSTRAINT "FK_ArtistFollows_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE,
    CONSTRAINT "FK_ArtistFollows_Artists_ArtistId" FOREIGN KEY ("ArtistId") REFERENCES "Artists" ("Id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "IX_ArtistFollows_ArtistId" ON "ArtistFollows" ("ArtistId");

CREATE TABLE IF NOT EXISTS "FollowMarks" (
    "UserId" bigint NOT NULL,
    "SeenAt" timestamp with time zone NOT NULL,
    CONSTRAINT "PK_FollowMarks" PRIMARY KEY ("UserId"),
    CONSTRAINT "FK_FollowMarks_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE CASCADE
);
