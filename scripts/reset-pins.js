require('dotenv').config();
const readline = require('readline');
const db = require('../database');

async function main() {
  const force = process.argv.includes('--yes');
  if (!force) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise(resolve => rl.question('Reset ALL player PINs and force PIN re-setup on next login? (yes/no): ', resolve));
    rl.close();
    if (String(answer).trim().toLowerCase() !== 'yes') {
      console.log('Cancelled. No PINs were changed.');
      return;
    }
  }
  const count = await db.resetAllPins();
  console.log(`Reset PINs for ${count} player(s). They will be asked to create a new PIN on next login.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error('db:reset-pins failed:', err);
  process.exit(1);
});
