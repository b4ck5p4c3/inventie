ALTER TABLE "Item"
    ALTER COLUMN "ownerId" DROP NOT NULL,
    ADD COLUMN "checkedOutById" UUID;

ALTER TABLE "Item" ADD CONSTRAINT "Item_checkedOutById_fkey"
    FOREIGN KEY ("checkedOutById") REFERENCES "Member"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
