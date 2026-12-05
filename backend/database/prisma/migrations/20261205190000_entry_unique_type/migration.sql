-- TMDB numérote films et séries séparément : le type fait partie de la clé d'une œuvre
-- DropIndex
DROP INDEX "Entry_userId_source_sourceId_key";

-- CreateIndex
CREATE UNIQUE INDEX "Entry_userId_source_type_sourceId_key" ON "Entry"("userId", "source", "type", "sourceId");
