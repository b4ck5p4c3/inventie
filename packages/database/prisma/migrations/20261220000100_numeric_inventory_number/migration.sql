BEGIN;

LOCK TABLE "Item" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Item" WHERE "inventoryCode" !~ '^BKSP-[0-9]{6}$') THEN
        RAISE EXCEPTION 'Cannot migrate inventory numbers: expected every inventoryCode to match BKSP-NNNNNN';
    END IF;
    IF EXISTS (SELECT 1 FROM "Item" GROUP BY "inventoryCode" HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Cannot migrate inventory numbers: duplicate inventory codes exist';
    END IF;
END $$;

ALTER TABLE "Item" RENAME COLUMN "inventoryCode" TO "inventoryNumber";
ALTER TABLE "Item" ALTER COLUMN "inventoryNumber" TYPE INTEGER USING substring("inventoryNumber" FROM 6)::integer;
ALTER TABLE "Item" ADD CONSTRAINT "Item_inventoryNumber_range" CHECK ("inventoryNumber" BETWEEN 0 AND 999999);
CREATE UNIQUE INDEX "Item_inventoryNumber_key" ON "Item"("inventoryNumber");
CREATE INDEX "Item_createdAt_inventoryNumber_idx" ON "Item"("createdAt", "inventoryNumber");

COMMIT;
