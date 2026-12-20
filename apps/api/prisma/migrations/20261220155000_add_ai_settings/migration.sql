-- CreateTable
CREATE TABLE "AiSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "provider" TEXT NOT NULL DEFAULT 'openai',
    "apiKeyCiphertext" TEXT,
    "baseUrl" TEXT,
    "model" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSettings_pkey" PRIMARY KEY ("id")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON "AiSettings" TO asobeast_app;

ALTER TABLE "AiSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiSettings" FORCE ROW LEVEL SECURITY;
CREATE POLICY operator_only ON "AiSettings" TO asobeast_cross_tenant
  USING (true);
