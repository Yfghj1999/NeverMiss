-- CreateTable
CREATE TABLE "WorkSnapshot" (
    "source" TEXT NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "seasons" TEXT NOT NULL,
    "nextAirsAt" TEXT,
    "takenAt" DATETIME NOT NULL,

    PRIMARY KEY ("source", "sourceId")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "ref" TEXT NOT NULL DEFAULT '',
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Event_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_userId_type_source_sourceId_ref_key" ON "Event"("userId", "type", "source", "sourceId", "ref");
