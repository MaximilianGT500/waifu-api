CREATE INDEX IF NOT EXISTS "IX_Images_Listing" ON "Images" ("UploadedAt" DESC, "Id" DESC) INCLUDE ("IsNsfw") WHERE "ReviewStatus" = 1;
CREATE INDEX IF NOT EXISTS "IX_AlbumItems_AddedAt" ON "AlbumItems" ("AddedAt") INCLUDE ("AlbumId", "ImageId");
CREATE INDEX IF NOT EXISTS "IX_Artists_LowerName" ON "Artists" (lower("Name"));
