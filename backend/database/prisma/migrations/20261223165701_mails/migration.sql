-- AlterTable
ALTER TABLE "Event" ADD COLUMN "sentAt" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "refreshToken" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "alertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "recapEnabled" BOOLEAN NOT NULL DEFAULT true,
    "unsubscribeToken" TEXT
);
INSERT INTO "new_User" ("createdAt", "email", "id", "passwordHash", "refreshToken") SELECT "createdAt", "email", "id", "passwordHash", "refreshToken" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_unsubscribeToken_key" ON "User"("unsubscribeToken");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Comptes existants : un jeton de désinscription chacun (48 caractères hexadécimaux, comme createUser)
UPDATE "User" SET "unsubscribeToken" = lower(hex(randomblob(24))) WHERE "unsubscribeToken" IS NULL;

-- Pas de rafale au premier envoi : les événements des nuits déjà passées comptent comme envoyés
UPDATE "Event" SET "sentAt" = CURRENT_TIMESTAMP WHERE "sentAt" IS NULL;
