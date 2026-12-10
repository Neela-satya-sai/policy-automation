'use strict';

const { Pool } = require('pg');

// Connection settings come from the environment, never from code.
// Either set DATABASE_URL, e.g.
//   postgresql://postgres:YOUR_PASSWORD@localhost:5433/policy
// or the standard PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE variables.
function createPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL });
}

module.exports = { createPool };