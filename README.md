# AI Teacher - LLM Coding Assistant

This project is a comprehensive learning platform powered by LLMs that generates custom content for each user. It uses modern web technologies and integrates with various services to provide a seamless learning experience.

## Software Stack

### Runtime Environment
- **Bun**: Fast JavaScript runtime, package manager, bundler, and test runner all in one

### Frontend Framework
- **TanStack Start**: A modern React framework for building type-safe, high-performance web applications
- **TanStack Router**: A fully type-safe router for React applications
- **TanStack Query**: Data fetching and state management library for React applications
- **tRPC**: End-to-end typesafe API layer that allows you to call your API endpoints directly from your frontend with full type safety
  - **API Endpoints**: Includes endpoints for user authentication, content management, flashcards, and admin operations

### Authentication
- **Better-Auth**: Authentication library for secure user management
- **Magic Link Authentication**: Passwordless authentication system

### UI Components
- **Radix UI**: Unstyled, accessible UI components for building high-quality design systems
  - Components used: Dialog, DropdownMenu, Progress, Toast
- **TailwindCSS**: Utility-first CSS framework for rapid UI development

### Development Tools
- **TypeScript**: Strongly typed programming language that builds on JavaScript
- **Vite**: Next-generation frontend tooling for faster development
- **Biome**: Fast linter and formatter for JavaScript and TypeScript

## Database Stack

### Database
- **PostgreSQL**: Powerful, open-source object-relational database system

### Database Access
- **Kysely**: Type-safe SQL query builder for TypeScript

### Database Schema
The database schema includes tables for:
- Users and authentication (users, sessions, account, verification)
- Content (titles, chapters, learning objectives)
- User progress (evaluations, answers)
- Learning aids (flashcards linked to chapters, optionally associated with specific users)
- Payments (subscriptions, title_purchases)

### Migration System
The project uses a custom migration system:

1. **Creating Migrations**:
   - Run `bun run create-migration <name>` to create a new migration file
   - Migration files are timestamped SQL files stored in the `postgres` directory

2. **Running Migrations**:
   - Run `bun run migrate` to apply pending migrations
   - The system tracks executed migrations in a `migrations` table
   - Migrations are run in transaction blocks for atomicity

## Stripe Integration

### Payment Processing
- Integrated with Stripe for secure payment processing
- Supports one-time purchases (for individual titles) and subscriptions

### Customer Management
- Creates and manages Stripe customers linked to user accounts
- Tracks payment methods and subscription status

### Webhook Integration
- Listens for Stripe events via webhooks
- Handles checkout session completion and payment failures
- Updates local database records based on payment status

### Implementation
- `src/lib/stripe.ts`: Core Stripe functionality
- `src/routes/api/stripe-webhook.tsx`: Webhook endpoint
- `src/lib/db/subscription.ts` and `src/lib/db/titlePurchase.ts`: Database operations

## LLM Integration with Latitude.so

### Content Generation
The application uses LLMs through Latitude.so to generate custom content:

- **Flashcards**: Generated based on user answers and chapter content
- **Questions**: Created for evaluating user understanding
- **Lessons**: Personalized learning content
- **Feedback**: Customized feedback on user answers

### Implementation
- `src/lib/openai/common.ts`: Core Latitude.so integration
- `src/workers/llmQueueWorker.ts`: Background processing for LLM tasks
### Queue System
- Uses pg-boss (PostgreSQL-based queue) for reliable background processing
- Handles LLM requests asynchronously to improve user experience
- Manages retries and error handling for LLM operations

## Admin Functionality

### Content Management
- **Title and Chapter Management**: Create, edit, and organize educational content
- **Learning Objectives**: Manage learning objectives for each chapter

### User Management
- Monitor user progress and activity
- Manage user accounts and access

## Development Workflow

### Local Development
```bash
bun install
bun run migrate
bun run dev
```

### Database Operations
```bash
bun run create-migration <migration-name>
bun run migrate
```

## Deployment

### Hosting
- **Web Server**: The application is currently hosted on [Render.com](https://render.com)
- **Database**: PostgreSQL database is hosted on [Neon.tech](https://neon.tech)

### Docker Deployment
The application can also be deployed using Docker:

```bash
docker build -t aiteacher .
docker-compose up -d
```

## Environment Variables

Key environment variables required:
- `DATABASE_URL`: PostgreSQL connection string
- `STRIPE_SECRET_KEY`: Stripe API secret key
- `STRIPE_WEBHOOK_SECRET`: Secret for Stripe webhook verification
- `LATITUDE_API_KEY`: API key for Latitude.so
- `LATITUDE_PROJECT_ID`: Project ID for Latitude.so
- `WEBSITE_URL`: Base URL of the website

See `.env.local` for a complete list of environment variables.
