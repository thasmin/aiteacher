# Knowledge Gap Guide

An AI-powered educational platform that generates personalized learning content based on individual knowledge gaps. The platform uses LLMs to create custom lessons, questions, and assessments tailored to each student's understanding.

## Software Stack

### Coding Style
- Comments should not say what code does. Code says what code does. Comments should be used sparingly and only to explain business logic when it is not obvious.
- Blank lines should be used to group blocks of code that do different purposes. They should not be used to separate lines of code that are part of the same sequence. In tests, blank lines should separate the arrange, act, and assert stages.
- Avoid using mockImplementation in tests.

### Runtime Environment
- **Bun**: Fast JavaScript runtime, package manager, bundler, and test runner all in one

### Frontend Framework
- **TanStack Start**: A modern React framework for building type-safe, high-performance web applications
- **TanStack Router**: A fully type-safe router for React applications
- **TanStack Query**: Data fetching and state management library for React applications
- **tRPC**: End-to-end typesafe API layer that allows you to call your API endpoints directly from your frontend with full type safety
  - **API Endpoints**: Includes endpoints for user authentication, content management, flashcards, and admin operations

### Authentication
- **Better-Auth**: Modern authentication library with comprehensive session management
- **Multiple Sign-in Methods**:
  - Magic Link: Passwordless email-based authentication
  - Email OTP: One-time password verification
  - Social Login: Google and Facebook OAuth integration
- **Account Linking**: Automatic data transfer when linking social accounts to email accounts

### UI Components
- **Radix UI**: Unstyled, accessible UI components for building high-quality design systems
  - Components used: Dialog, DropdownMenu, Progress, Toast
- **TailwindCSS**: Utility-first CSS framework for rapid UI development

### Development Tools
- **TypeScript**: Strongly typed programming language that builds on JavaScript
- **Vite**: Next-generation frontend tooling for faster development
- **Biome**: Fast linter and formatter for JavaScript and TypeScript
- **Knip**: Tool for finding unused files, dependencies, and exports to keep the codebase clean

## Database Stack

### Database
- **PostgreSQL with pgvector**: Open-source relational database with vector extension support (pg17)

### Database Access
- **Kysely**: Type-safe SQL query builder for TypeScript

### Caching & Pub/Sub
- **Redis**: In-memory data structure store used for real-time pub/sub messaging
- **Bun Redis Client**: Native Redis client built into Bun providing pub/sub functionality for streaming feedback

### Database Schema
The database schema includes tables for:
- Users and authentication (users, sessions, account, verification)
- Content (titles, chapters, learning objectives with default lesson support)
- User progress (evaluations tracking completion and knowledge gaps, answers)
- Question management (questions linked to either evaluations or learning objectives directly)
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

Secure payment processing with customer management, one-time purchases, subscriptions, and webhook handling. Implementation in `src/lib/stripe.ts`, `src/routes/api/stripe-webhook.tsx`, and `src/lib/db/`.

## LLM Integration with OpenAI

### Content Generation
The application uses OpenAI's GPT models to generate custom content:

- **Flashcards**: Generated based on user answers and chapter content
- **Questions**: Created for evaluating user understanding
- **Lessons**: Personalized learning content
- **Feedback**: Real-time streaming feedback on user answers with live updates

### OpenAI Integration Details
The application uses OpenAI's GPT-5 models for all LLM operations, leveraging structured outputs with JSON schema validation to ensure reliable and type-safe responses. The LLM integration is built with a clean abstraction layer that separates prompts, models, and response schemas for easy testing and maintenance.

**Models Used:**
- **gpt-5-mini**: Default model for most operations (with minimal reasoning effort)
- **gpt-5**: Used for specialized tasks like diagram generation

**Key Features:**
- **Separation of Concerns**: Prompts, models, and response schemas are completely separate
- **Type Safety**: Zod schemas validate all AI responses at runtime
- **Structured Data**: Consistent JSON format for parsing AI-generated content
- **Error Handling**: Robust error handling for API failures and malformed responses
- **Reasoning Configuration**: Configurable reasoning effort levels for optimized performance
- **Future-Proof**: Easy to test different models and prompt variations

### Implementation
- [`src/lib/openai/common.ts`](src/lib/openai/common.ts): Core OpenAI integration
- [`src/lib/openai/getAnswerFeedback.ts`](src/lib/openai/getAnswerFeedback.ts): Streaming answer feedback with real-time updates
- [`src/lib/openai/getQuestion.ts`](src/lib/openai/getQuestion.ts): Question and lesson generation for learning objectives
- [`src/lib/openai/operations.ts`](src/lib/openai/operations.ts): LLM operation definitions including knowledge gap analysis and chapter reviews
- [`src/lib/openai/llm.ts`](src/lib/openai/llm.ts): Enhanced LLM streaming operations with structured JSON parsing using `incomplete-json-parser`
- [`src/workers/llmQueueWorker.ts`](src/workers/llmQueueWorker.ts): Background processing for LLM tasks

### Chapter Review System
Auto-generates comprehensive chapter reviews when all learning objectives are completed:
- Automatic background job queuing with duplicate prevention
- Real-time UI updates with 2-second polling
- Non-blocking navigation with loading screens
- Covers all identified knowledge gaps from the chapter

## User Feedback System

Floating feedback button for bug reports and suggestions with modal interface, rate limiting (1/minute), and email via Loops to `dan@knowledgegap.guide`.

## Admin Functionality

**Content Management**: Create/edit titles, chapters, and learning objectives
**User Management**: Monitor progress, manage accounts and access
**Analytics**: View user analytics events and progression tracking

### Course and Content Creation

The admin interface provides AI-powered workflows for creating educational content. Content flows through a hierarchy: **Titles → Chapters → Learning Objectives → Lessons + Questions**.

#### Creating a New Title (`/admin/title/new`)
1. Admin enters a title name (e.g., "AWS Certified AI Practitioner")
2. AI generates a complete course structure including:
   - Multiple chapters with descriptions
   - Learning objectives for each chapter with names and descriptions
3. Admin reviews the generated structure and can regenerate if needed
4. Upon saving, the title, chapters, and learning objectives are inserted into the database

#### Managing Learning Objectives (`/admin/los`)
After a title is created, admins refine the content:

- **Select a title** to view its chapters and learning objectives
- **Add Chapter 0**: Creates an introductory "Getting Started" chapter that explains how the platform works
- **Add/Edit/Delete LOs**: Manually manage learning objectives within chapters
- **Generate LOs**: AI generates learning objectives for a chapter based on the title and chapter context
- **Generate Default Content**: For each learning objective, AI generates:
  - A lesson with text content and optional diagrams (uploaded to R2 storage)
  - Multiple-choice questions to assess understanding
- **Regenerate Content**: Replace existing lesson and questions with freshly generated content

#### Title Configuration (`/admin/title/$slug/edit`)
- Edit metadata: name, slug, display order, color, tags
- Manage Stripe pricing: sync from Stripe or update manually
- Generate flashcards for all chapters without existing flashcards
- Generate SQL script for deploying content to production database

## Analytics System

Tracks user progression events (registration, lesson/chapter/title completion, flashcards) in `analyticsEvents` table with automated trigger system for actions like Loops email subscription sync.

### Integrations

**Loops**: Email subscriptions and transactional emails (magic links, OTPs, feedback). Auto-subscribes on registration, syncs on login. Requires `LOOPS_API_KEY`, `LOOPS_MAGIC_LINK_TEMPLATE_ID`, `LOOPS_OTP_TEMPLATE_ID`, `LOOPS_FEEDBACK_TEMPLATE_ID`.

**Facebook Conversions API**: Dual tracking (client Pixel + server-side CAPI) for ad-blocker resistant analytics. Tracks `CompleteRegistration` events. Requires `FB_CONVERSIONS_ACCESS_TOKEN`, `FB_CONVERSIONS_PIXEL_ID`.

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

### Code Quality
```bash
# Type checking
bun run tsc --noEmit

# Linting and formatting (Biome)
bunx biome check
bunx biome check --fix

# Find unused files, dependencies, and exports
bunx knip
```

### E2E Testing
The project uses Playwright for end-to-end browser testing:

```bash
# Run tests headless (default)
bun run e2e

# Run tests with UI mode (interactive test runner)
bun run e2e --ui

# Run tests with browser visible (watch tests execute)
bun run e2e --headed

# Run tests in debug mode (step through with debugger)
bun run e2e --debug
```

Test files are located in the `e2e/` directory. Playwright is configured to automatically start the dev server before running tests.

### Unit Testing
Uses Vitest for unit testing with comprehensive test coverage.

```bash
# Run all tests
bun run test run

# Watch mode
bun run test --watch

# UI mode
bun run test --ui
```

**Testing Principles:**
- Export pure functions for testability
- Test actual application code, not duplicates
- Mock external dependencies (APIs, browser storage)
- Use Arrange-Act-Assert pattern
- Validate real behavior and edge cases

## Worker System

Uses pg-boss (PostgreSQL-based queue) for background job processing with strongly typed job definitions:

- **Type Safety**: Zod schemas for runtime validation with TypeScript interfaces
- **Job Types**: Lessons, flashcards, feedback, knowledge gaps, chapter reviews
- **Centralized**: All job definitions in `src/workers/jobTypes.ts`
- **Testing**: Comprehensive test coverage for job processing

## Learning Paths

**Direct Learning (Default)**: Students access pre-created lessons and questions immediately via `learning_objectives.default_lesson`

**Personalized Learning (Optional)**: Students can take assessments to get AI-generated custom lessons targeting their specific knowledge gaps

**System**: Seamless transitions between default and personalized content, with automatic evaluation creation

## Zone-Based Learning (ALU Model)

The platform uses a zone-based content model for structured learning:

```
Title (e.g., "AWS Certified Cloud Practitioner")
  └── Zone 1 (free)
  └── Zone 2 (requires purchase)
  └── Zone 3 (requires purchase)
  └── ...
      └── ALU (Atomic Learning Unit)
      └── ALU
      └── ...
```

### Access Control

**Purchase Gating:**
- **Zone 1**: Free for all users (including anonymous)
- **Zones 2+**: Require a completed title purchase (`title_purchases.status = 'complete'`)
- **Admin users**: Full access to all content

**Access Logic:**
```typescript
hasAccess = userRole === 'admin' || zoneNum === 1 || hasCompletedPurchase(userId, titleId)
```

### Key Implementation Files

| File | Purpose |
|------|---------|
| `src/lib/db/access.ts` | Access control helpers (`checkTitleAccess`, `checkZoneAccess`) |
| `src/trpc/zones.ts` | Zone listing with `isLocked` field, throws FORBIDDEN for locked zones |
| `src/trpc/alu.ts` | ALU content with access checks on `getQuiz` and `getProgress` |
| `src/components/Paywall.tsx` | Purchase modal with Stripe checkout integration |

### Purchase Flow

1. User clicks locked zone → Paywall modal appears
2. User clicks "Get Started Now" → `billing.titleCheckoutUrl` creates Stripe checkout session
3. User completes payment on Stripe → redirected to `/thank-you`
4. Stripe webhook (`checkout.session.completed`) → updates `title_purchases.status` to `'complete'`
5. User refreshes page → all zones now unlocked

### UI Behavior

- **Title page**: Locked zones show lock icon and "Purchase to unlock" text
- **Zone detail page**: FORBIDDEN error shows locked state UI with paywall
- **Todo page**: Locked zones show lock icon and "Locked" badge, clicking opens paywall
- **Stats**: Only count progress from unlocked zones

### Testing

- **Unit tests**: Access control tests in `tests/unit/trpc/zones.test.ts` and `tests/unit/lib/db/access.test.ts`
- **Manual testing**: See `manual_testing.md` for complete test scenarios including Stripe integration

## Redis Pub/Sub

Real-time streaming updates for answer feedback and assessments:

- **Channels**: `feedback:{evalId}` for answer feedback, `user{userId}:chapter:{chapterId}:knowledgeGap` for assessments
- **Integration**: tRPC subscriptions with security validation
- **Implementation**: `src/lib/redis.ts` with Bugsnag error tracking
- **Docker**: Redis 8 Alpine on port 7335

## Streaming Feedback

Real-time answer feedback with live LLM-generated responses:

- **Flow**: Answer submission → background processing → Redis pub/sub streaming → real-time UI updates
- **Database**: `answers.is_complete` field tracks processing status
- **Frontend**: tRPC subscriptions display streaming feedback with loading indicators
- **Benefits**: Instant updates without polling, improved engagement, scalable architecture

**Testing**: Comprehensive test coverage for database, tRPC, and worker layers with isolated test database

## Deployment

### Hosting
- **Web Server**: The application is currently hosted on [Render.com](https://render.com)
- **Database**: PostgreSQL database is hosted on [Neon.tech](https://neon.tech)

### Docker Deployment
The application can also be deployed using Docker with Redis support:

```bash
docker build -t aiteacher .
docker-compose up -d
```

The Docker Compose configuration includes:
- **PostgreSQL with pgvector**: Database server using pgvector/pgvector:pg17 image
- **Redis**: In-memory pub/sub server (Redis 8 Alpine) for real-time feedback streaming

## Environment Variables

Key environment variables required:
- `DATABASE_URL`: PostgreSQL connection string
- `REDIS_URL`: Redis connection string for pub/sub functionality
- `STRIPE_SECRET_KEY`: Stripe API secret key
- `STRIPE_WEBHOOK_SECRET`: Secret for Stripe webhook verification
- `OPENAI_API_KEY`: API key for OpenAI
- `WEBSITE_URL`: Base URL of the website
- `FB_CONVERSIONS_ACCESS_TOKEN`: Facebook Conversions API access token for server-side event tracking
- `FB_CONVERSIONS_PIXEL_ID`: Facebook Pixel ID for server-side event tracking

See `.env.local` for a complete list of environment variables.

## Data Model & Progress Tracking

**Core Tables**: users, sessions, titles, chapters, learning_objectives, evaluations, questions, answers, flashcards

**User Flow**:
1. Student accesses learning objective → System creates evaluation with lessons/questions
2. Answers submitted → Real-time streaming feedback via Redis pub/sub
3. Evaluation completed → Background jobs analyze knowledge gaps
4. Chapter completed → Auto-generate flashcards and chapter review

**Progress Views**: `latest_lo_evaluations`, `chapter_review_evaluations`, `latest_titles`, `has_access`

**Knowledge Gap System**:
- Tracks completion status (`completedAt`) instead of numeric scores
- Identifies specific topics needing review
- Generates targeted flashcards and chapter reviews
- Adaptive content based on incorrect answers

**Background Jobs** (pg-boss queue, 5 parallel workers):
- Lesson generation
- Flashcard generation (chapter completion)
- Feedback processing with streaming
- Knowledge gap analysis
- Chapter review generation (8-10 questions targeting weak areas)
