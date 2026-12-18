const { createClient } = require('@libsql/client');

function createDbClient() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url) {
    throw new Error('TURSO_DATABASE_URL is not set');
  }
  return createClient({ url, authToken });
}

const turso = createDbClient();

module.exports = { turso, createDbClient };
