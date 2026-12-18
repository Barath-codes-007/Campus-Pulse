import { ensureDbReady } from '../src/lib/db';

async function main() {
  await ensureDbReady();
  console.log('Migrations completed successfully.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
