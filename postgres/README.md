# PostgreSQL Migrations

This directory contains SQL migration files and a migration system to track and run them.

## How It Works

The migration system:

1. Creates a `migrations` table in the database to track which SQL files have been executed
2. Reads all `.sql` files in this directory
3. Runs any SQL files that haven't been executed yet
4. Records each execution in the `migrations` table

## Running Migrations

To run migrations, use the following command:

```bash
# From the project root
npm run migrate
# or
bun run migrate
```

## Adding New Migrations

To create a new migration file, use the provided script:

```bash
# Usage (name is required)
npm run create-migration <name>
# or
bun run create-migration <name>

# Example
npm run create-migration add_users_table
# or
bun run create-migration add_users_table
```

This will create a new SQL file with a timestamp prefix (e.g., `20250612_101530_add_users_table.sql`), ensuring that:
1. Migrations are executed in chronological order
2. Each migration has a unique name
3. New migrations are always run after existing ones

After creating the migration file, add your SQL statements to it and run the migration command.

The system will automatically detect and run any SQL files that haven't been executed yet.

## Migration Table

The `migrations` table has the following structure:

```sql
CREATE TABLE migrations (
  id SERIAL PRIMARY KEY,
  filename TEXT NOT NULL UNIQUE,
  executed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

This table tracks:
- The filename of each executed SQL file
- When it was executed

## Implementation Details

The migration system is implemented in `run-migrations.ts` and uses the Kysely database client to:
- Create the migrations table if it doesn't exist
- Query the migrations table to check which files have been executed
- Execute SQL files using transactions
- Record successful migrations in the migrations table