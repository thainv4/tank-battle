-- CreateTable
CREATE TABLE "DailyResult" (
    "day" CHAR(10) NOT NULL,
    "userId" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "kills" INTEGER NOT NULL DEFAULT 0,
    "ticks" INTEGER,

    CONSTRAINT "DailyResult_pkey" PRIMARY KEY ("day","userId")
);

-- CreateIndex
CREATE INDEX "DailyResult_day_points_ticks_idx" ON "DailyResult"("day", "points" DESC, "ticks");

-- AddForeignKey
ALTER TABLE "DailyResult" ADD CONSTRAINT "DailyResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

