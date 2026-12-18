require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const db = require('../database');
const { turso } = require('../lib/turso');

const localDbPath = path.join(__dirname, '..', 'ludo.db');

async function main() {
  await db.initDb();

  if (!fs.existsSync(localDbPath)) {
    console.log('No local ludo.db found. Nothing to import.');
    return;
  }

  const localDb = new Database(localDbPath, { readonly: true });
  const players = localDb.prepare('SELECT id, name, pin, created_at FROM players').all();
  const stats = localDb.prepare('SELECT * FROM stats').all();
  const matches = localDb.prepare('SELECT * FROM matches').all();

  const marker = await turso.execute("SELECT value FROM migration_meta WHERE key = 'sqlite_import_v1'");
  if (marker.rows.length) {
    console.log('SQLite import already completed previously. Skipping duplicate import.');
  } else {
    let importedPlayers = 0;
    for (const p of players) {
      if (db.findPlayerByName(p.name)) continue;
      const legacyHash = await bcrypt.hash(String(p.pin || '1234'), 10);
      await turso.execute({
        sql: `INSERT INTO players (id, name, pin_hash, legacy_pin_hash, must_reset_pin, created_at)
              VALUES (?, ?, NULL, ?, 1, ?)`,
        args: [p.id, p.name, legacyHash, p.created_at || new Date().toISOString()]
      });
      importedPlayers++;
    }

    let importedStats = 0;
    for (const s of stats) {
      const exists = await turso.execute({ sql: 'SELECT 1 FROM stats WHERE player_id = ?', args: [s.player_id] });
      if (exists.rows.length) continue;
      await turso.execute({
        sql: 'INSERT INTO stats (player_id, games_played, games_won, kills, tokens_home) VALUES (?, ?, ?, ?, ?)',
        args: [s.player_id, s.games_played || 0, s.games_won || 0, s.kills || 0, s.tokens_home || 0]
      });
      importedStats++;
    }

    let importedMatches = 0;
    for (const m of matches) {
      const exists = await turso.execute({ sql: 'SELECT 1 FROM matches WHERE id = ?', args: [m.id] });
      if (exists.rows.length) continue;
      await turso.execute({
        sql: `INSERT INTO matches (id, date, players_json, winner_name, game_type, duration_seconds, details_json)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          m.id,
          m.date || new Date().toISOString(),
          m.players_json || '[]',
          m.winner_name || '',
          m.game_type || 'Ludo',
          m.duration_seconds || 0,
          m.details_json || '{}'
        ]
      });
      importedMatches++;
    }

    await turso.execute({
      sql: "INSERT INTO migration_meta (key, value) VALUES ('sqlite_import_v1', ?)",
      args: [new Date().toISOString()]
    });
    console.log(`Imported ${importedPlayers} players, ${importedStats} stat rows, ${importedMatches} matches.`);
  }

  localDb.close();
  await db.refreshCaches();

  const count = await db.resetAllPins();
  console.log(`All ${count} player PIN(s) reset. Every user must create a new PIN on next login.`);
}

main().then(() => process.exit(0)).catch(err => {
  console.error('db:migrate failed:', err);
  process.exit(1);
});
