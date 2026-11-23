import 'dotenv/config';

export default {
  client: 'pg',
  connection: process.env.DATABASE_URL,
  pool: { min: 0, max: 10 },
  migrations: {
    directory: './src/db/migrations',
    // Other members' migrations live in their own branches until merged.
    disableMigrationsListValidation: true,
  },
  seeds: { directory: './src/db/seeds' },
};
