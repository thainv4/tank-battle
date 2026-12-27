-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordHash" VARCHAR(255),
ADD COLUMN     "username" VARCHAR(20);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
