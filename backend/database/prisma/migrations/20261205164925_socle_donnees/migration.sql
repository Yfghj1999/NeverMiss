-- CreateTable
CREATE TABLE "AnimeMapping" (
    "anilistId" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tmdbId" INTEGER NOT NULL,
    "tmdbSeason" INTEGER,
    "tmdbEpisodeOffset" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "WorkCache" (
    "source" TEXT NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "fetchedAt" DATETIME NOT NULL,

    PRIMARY KEY ("source", "sourceId")
);

-- CreateIndex
CREATE INDEX "AnimeMapping_tmdbId_idx" ON "AnimeMapping"("tmdbId");
