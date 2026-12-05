-- Étape 4 : les favoris deviennent des entrées de liste.
-- Ordre écrit à la main (Prisma supprimait Favorite sans recopier les données) :
-- 1) créer Entry, 2) recopier chaque favori en entrée « Déjà vu », 3) supprimer Favorite.

-- CreateTable
CREATE TABLE "Entry" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "poster" TEXT,
    "status" TEXT NOT NULL,
    "progressSeason" INTEGER,
    "progressEpisode" INTEGER NOT NULL DEFAULT 0,
    "rating" INTEGER NOT NULL DEFAULT 0,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Entry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Entry_userId_source_sourceId_key" ON "Entry"("userId", "source", "sourceId");

-- Recopie des favoris : œuvres TMDB, statut « Déjà vu », note et commentaire conservés
INSERT INTO "Entry" ("userId", "source", "sourceId", "type", "title", "poster", "status", "rating", "comment", "createdAt", "updatedAt")
SELECT "userId", 'tmdb', "tmdbId", "type", "title", "poster", 'watched', "rating", "comment", "createdAt", "createdAt"
FROM "Favorite";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Favorite";
PRAGMA foreign_keys=on;
