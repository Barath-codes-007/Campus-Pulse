import { seedDatabase } from '../src/lib/seed-data';

async function main() {
  const result = await seedDatabase();
  console.log(result.summary);
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
