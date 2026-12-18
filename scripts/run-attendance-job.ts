import { processAutomaticAttendance } from '../src/lib/attendance/service';

async function main() {
  const targetDate = process.argv[2];
  const result = await processAutomaticAttendance({ targetDate });
  console.log('Automatic attendance job finished:', JSON.stringify(result));
  process.exit(0);
}

main().catch((err) => {
  console.error('Automatic attendance job failed:', err);
  process.exit(1);
});
