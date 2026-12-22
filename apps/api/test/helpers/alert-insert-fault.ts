import type { PrismaClient } from '@prisma/client';

const FAULTS = {
  refuse: `RAISE EXCEPTION 'e2e alert fault';`,
  disconnect: `PERFORM pg_terminate_backend(pg_backend_pid());`,
} as const;

export type AlertInsertFault = keyof typeof FAULTS;

export async function clearAlertInsertFault(
  prisma: PrismaClient,
): Promise<void> {
  await prisma.$executeRawUnsafe(
    'DROP TRIGGER IF EXISTS e2e_alert_fault ON "AlertEvent"',
  );
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS e2e_alert_fault()');
  await prisma.$executeRawUnsafe('DROP SEQUENCE IF EXISTS e2e_alert_fault');
}

export async function failFirstAlertInsert(
  prisma: PrismaClient,
  fault: AlertInsertFault = 'refuse',
): Promise<void> {
  await clearAlertInsertFault(prisma);
  await prisma.$executeRawUnsafe('CREATE SEQUENCE e2e_alert_fault');
  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION e2e_alert_fault() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER AS $$
    BEGIN
      IF nextval('e2e_alert_fault') = 1 THEN
        ${FAULTS[fault]}
      END IF;
      RETURN NEW;
    END $$`);
  await prisma.$executeRawUnsafe(
    'CREATE TRIGGER e2e_alert_fault BEFORE INSERT ON "AlertEvent" FOR EACH ROW EXECUTE FUNCTION e2e_alert_fault()',
  );
}
