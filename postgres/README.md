# PostgreSQL Migrations with Kysely

This directory contains TypeScript migration files managed by Kysely's migration system.

## How It Works

The migration system:

1. Uses Kysely's `Migrator` class to manage database migrations
2. Reads all `.ts` files from the `migrations/` directory
3. Tracks executed migrations in the `kysely_migrations` table
4. Runs any pending migrations in alphanumeric order
5. Supports both `up()` and `down()` functions for forward and backward migrations

## Migration Strategy

### For New Databases

New databases will run the `001_rollup_schema.ts` migration which sets up the complete current schema in one operation. This is faster and cleaner than replaying the entire history.

## Running Migrations

### Automatic Migrations (Recommended)

Migrations run **automatically** when the application server starts. This happens in the TRPC initialization (`src/trpc/init.ts`), ensuring your database schema is always up-to-date before the server begins handling requests.

### Manual Migrations (Optional)

If you need to run migrations manually outside of the normal server startup:

```bash
# From the project root
npm run migrate
# or
bun run migrate
```

This will execute all migrations that haven't been run yet in order. This is useful for:
- Development environments
- Testing database state before deployment
- Emergency manual schema updates

## Creating New Migrations

To create a new migration file, use:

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

This creates a new TypeScript file (e.g., `20250612_101530_add_users_table.ts`) with:
- A timestamp prefix (YYYYMMDDHHMM) for chronological ordering
- `up()` function for upgrading the schema
- `down()` function for downgrading the schema
- Example code showing how to use Kysely's `sql` helper

After creating the migration file, edit it to add your SQL or Kysely query builder code.

## Migration File Structure

Each migration file exports two async functions:

```typescript
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  // Schema changes for upgrading
  await sql`ALTER TABLE users ADD COLUMN new_field text`.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  // Schema changes for downgrading
  await sql`ALTER TABLE users DROP COLUMN new_field`.execute(db)
}
```

### Using Raw SQL

For complex migrations, use the `sql` template tag:

```typescript
await sql`CREATE INDEX idx_users_email ON users(email)`.execute(db)
```

### Using Kysely Query Builder

For simpler operations, you can use Kysely's query builder:

```typescript
await db.schema
  .createTable('users')
  .addColumn('id', 'serial', (col) => col.primaryKey())
  .addColumn('name', 'text', (col) => col.notNull())
  .execute()
```

## Migration Tracking

Migrations are tracked in the `kysely_migrations` table with:
- Migration name (filename without .ts extension)
- Execution timestamp

Kysely uses database-level locking to ensure migrations execute serially, even across parallel instances.

## Best Practices

1. **Keep migrations small and focused** - Each migration should handle one logical change
2. **Always provide a `down()` function** - This ensures you can rollback if needed
3. **Use transactions** - Most migrations are automatically wrapped in transactions
4. **Test migrations** - Run migrations locally before deploying
5. **Don't reference application code** - Migrations should be self-contained and frozen in time

## Migration History

- `001_rollup_schema.ts` - Complete current schema state (consolidates all previous migrations)

This file contains:
- All base tables (users, sessions, account, verification)
- Core schema (titles, chapters, learning_objectives, evaluations, etc.)
- Additional tables (practice_exam_questions, analytics_events, goals, etc.)
- All necessary indexes and views
- Seed data for initial titles and chapters
- pgboss schema for job queue system

## Deployment Guide

### New Environment

```bash
# 1. Deploy the application code
npm start
# or
bun start

# The migrations will run automatically on server startup
# The rollup migration will create the complete schema
```

## Troubleshooting

If a migration fails:
1. Check the error message in the logs
2. Review the migration file for syntax errors
3. Ensure all referenced tables/columns exist
4. Fix the migration and run `npm run migrate` again

If you need to reset migrations on a test database:
1. Drop the entire database
2. Recreate it
3. Run `npm run migrate` to start fresh

## Old SQL Migrations

The legacy SQL-based migration system files have been removed as part of the migration to Kysely. All migrations have been consolidated into the `001_rollup_schema.ts` file for a cleaner, more efficient system.

If you need to reference specific changes from the old migration history, they are documented in git history.
