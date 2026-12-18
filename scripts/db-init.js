require('dotenv').config();
const db = require('../database');

(async () => {
  await db.initDb();
  console.log('Database schema ready on Turso.');
  process.exit(0);
})().catch(err => {
  console.error('db:init failed:', err);
  process.exit(1);
});
