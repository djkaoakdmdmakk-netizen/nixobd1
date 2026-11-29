-- NIXO customer delivery location, social proof and product reviews
ALTER TABLE orders ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS upazila TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS location_url TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS social_proofs (
 id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'Facebook',
 proof_url TEXT NOT NULL, image_url TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '',
 active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS product_reviews (
 id BIGSERIAL PRIMARY KEY, customer_id BIGINT NOT NULL REFERENCES customers(id),
 product_id BIGINT NOT NULL REFERENCES products(id), order_id BIGINT NOT NULL REFERENCES orders(id),
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), review_text TEXT NOT NULL,
 approved BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(customer_id, product_id, order_id)
);
CREATE INDEX IF NOT EXISTS product_reviews_public_idx ON product_reviews(product_id, approved, created_at DESC);

-- Default delivery fees: Feni BDT 60, Dhaka BDT 110, other districts BDT 120.
UPDATE delivery_zones SET fee=60, active=TRUE WHERE lower(name) IN ('ফেনী','feni');
UPDATE delivery_zones SET fee=110, active=TRUE WHERE lower(name) IN ('ঢাকা','dhaka');
UPDATE delivery_zones SET fee=120, active=TRUE WHERE lower(name) IN ('অন্যান্য জেলা','other districts','others','other');
INSERT INTO delivery_zones(name, fee, active)
SELECT 'ফেনী', 60, TRUE WHERE NOT EXISTS (SELECT 1 FROM delivery_zones WHERE lower(name) IN ('ফেনী','feni'));
INSERT INTO delivery_zones(name, fee, active)
SELECT 'ঢাকা', 110, TRUE WHERE NOT EXISTS (SELECT 1 FROM delivery_zones WHERE lower(name) IN ('ঢাকা','dhaka'));
INSERT INTO delivery_zones(name, fee, active)
SELECT 'অন্যান্য জেলা', 120, TRUE WHERE NOT EXISTS (SELECT 1 FROM delivery_zones WHERE lower(name) IN ('অন্যান্য জেলা','other districts','others'));
