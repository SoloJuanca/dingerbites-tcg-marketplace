import pg from 'pg';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env.local'), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const { Pool } = pg;

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false }
  });

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@dingerbites.com';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  // This password was published in the repository: only acceptable on a local database.
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '');
  if (!adminPassword || (adminPassword === 'Admin1234!' && !isLocal)) {
    throw new Error('Set SEED_ADMIN_PASSWORD to a password of your own before seeding');
  }
  const hash = await bcrypt.hash(adminPassword, 12);

  const userRes = await pool.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, role, is_active, is_verified, terms_accepted_at)
     VALUES ($1, $2, 'Dingerbites', 'Admin', 'superadmin', true, true, NOW())
     ON CONFLICT (email) DO UPDATE SET role = 'superadmin', updated_at = NOW()
     RETURNING id`,
    [adminEmail.toLowerCase(), hash]
  );
  const adminUserId = userRes.rows[0].id;

  const vendorRes = await pool.query(
    `INSERT INTO vendors (user_id, display_name, slug, status, is_platform, charges_enabled, payouts_enabled, details_submitted)
     VALUES ($1, 'Dingerbites', 'dingerbites', 'active', true, true, true, true)
     ON CONFLICT (slug) DO UPDATE SET is_platform = true, status = 'active', updated_at = NOW()
     RETURNING id`,
    [adminUserId]
  );
  const platformVendorId = vendorRes.rows[0].id;

  await pool.query(
    `INSERT INTO platform_settings (id, platform_vendor_id)
     VALUES ('default', $1)
     ON CONFLICT (id) DO UPDATE SET platform_vendor_id = $1, updated_at = NOW()`,
    [platformVendorId]
  );

  console.log('Platform vendor seeded:', platformVendorId);
  console.log('Admin:', adminEmail);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
