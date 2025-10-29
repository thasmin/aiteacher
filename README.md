# Knowledge Gap Guide - LLM Coding Assistant

This project is a comprehensive learning platform powered by LLMs that generates custom content for each user. It uses modern web technologies and integrates with various services to provide a seamless learning experience.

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
- **Knip**: Tool for finding unused files, dependencies, and exports to keep the codebase clean

## Database Stack

### Database
- **PostgreSQL**: Powerful, open-source object-relational database system

### Database Access
- **Kysely**: Type-safe SQL query builder for TypeScript

### Caching & Pub/Sub
- **Redis**: In-memory data structure store used for real-time pub/sub messaging
- **Bun Redis Client**: Native Redis client built into Bun providing pub/sub functionality for streaming feedback

### Database Schema
The database schema includes tables for:
- Users and authentication (users, sessions, account, verification)
- Content (titles, chapters, learning objectives with default lesson support)
- User progress (evaluations, answers)
- Question management (questions linked to either evaluations or learning objectives directly)
- Learning aids (flashcards linked to chapters, optionally associated with specific users)
- Payments (subscriptions, title_purchases)
- Chapter assessments (chapter_assessments with real-time knowledge gap streaming support)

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

## LLM Integration with OpenAI

### Content Generation
The application uses OpenAI's GPT models to generate custom content:

- **Flashcards**: Generated based on user answers and chapter content
- **Questions**: Created for evaluating user understanding
- **Lessons**: Personalized learning content
- **Feedback**: Real-time streaming feedback on user answers with live updates

### OpenAI Integration Details
The application uses OpenAI's GPT-4o-mini model for all LLM operations, leveraging structured outputs with JSON schema validation to ensure reliable and type-safe responses. The LLM integration is built with a clean abstraction layer that separates prompts, models, and response schemas for easy testing and maintenance.

**Key Features:**
- **Separation of Concerns**: Prompts, models, and response schemas are completely separate
- **Type Safety**: Zod schemas validate all AI responses at runtime
- **Structured Data**: Consistent JSON format for parsing AI-generated content
- **Error Handling**: Robust error handling for API failures and malformed responses
- **Cost Efficiency**: GPT-4o-mini provides excellent performance at lower cost than larger models
- **Future-Proof**: Easy to test different models and prompt variations

### Implementation
- [`src/lib/openai/common.ts`](src/lib/openai/common.ts): Core OpenAI integration
- [`src/lib/openai/getAnswerFeedback.ts`](src/lib/openai/getAnswerFeedback.ts): Streaming answer feedback with real-time updates
- [`src/lib/openai/calculateScore.ts`](src/lib/openai/calculateScore.ts): Fast score calculation (~2-3 seconds) with analytics tracking
- [`src/lib/openai/generatePersonalizedLesson.ts`](src/lib/openai/generatePersonalizedLesson.ts): Background generation of personalized lessons for future study
- [`src/lib/openai/generateChapterAssessment.ts`](src/lib/openai/generateChapterAssessment.ts): Real-time streaming chapter assessment processing
- [`src/lib/openai/llm.ts`](src/lib/openai/llm.ts): Enhanced LLM streaming operations with structured JSON parsing using `incomplete-json-parser`
- [`src/workers/llmQueueWorker.ts`](src/workers/llmQueueWorker.ts): Background processing for LLM tasks

### Queue System
- Uses pg-boss (PostgreSQL-based queue) for reliable background processing
- Handles LLM requests asynchronously to improve user experience
- Manages retries and error handling for LLM operations
- Supports streaming feedback processing for real-time user experience

### Real-time Streaming Feedback with Redis Pub/Sub
The application now supports real-time streaming for both answer feedback and chapter assessments using Redis as a pub/sub server:

**Answer Feedback Streaming:**
- **Redis Pub/Sub**: Real-time communication using Redis publish/subscribe for instant feedback updates
- **WebSocket-like Experience**: tRPC subscriptions provide WebSocket-like real-time updates without polling
- **Background Processing**: New `feedback` job type processes answer feedback asynchronously
- **Completion Status**: [`answers.is_complete`](postgres/20250813013809_answers_is_complete.sql) field tracks feedback completion state
- **Subscription Interface**: Frontend subscribes to Redis channels for real-time feedback updates

**Chapter Assessment Streaming:**
- **Real-time Knowledge Gap Updates**: Chapter assessments now stream knowledge gap analysis in real-time as the LLM generates responses
- **Live Progress Display**: Users see immediate feedback on the progress page as their assessment is being processed
- **Enhanced User Experience**: No more waiting for complete assessment results - users get instant insights into their knowledge gaps
- **Structured JSON Streaming**: Uses `incomplete-json-parser` to handle partial JSON responses during streaming

## User Feedback System

The application includes a floating feedback button that allows users to send feedback, suggestions, and bug reports via email. The system features a modal interface with message validation, user-based rate limiting (1 per minute), and sends formatted emails to `dan@knowledgegap.guide` using Resend.

## Admin Functionality

### Content Management
- **Title and Chapter Management**: Create, edit, and organize educational content
- **Learning Objectives**: Manage learning objectives for each chapter

### User Management
- Monitor user progress and activity
- Manage user accounts and access

## Analytics System

### Event Tracking
The application tracks user progression through analytics events that are automatically recorded as users interact with the platform:

**Tracked Events:**
- `user_registered`: When a new user creates an account
- `lesson_started`: When a user begins viewing a lesson
- `lesson_completed`: When a user finishes a lesson
- `chapter_completed`: When all learning objectives in a chapter are completed
- `title_completed`: When all chapters in a title are completed
- `title_started`: When a user begins a new title
- `personalized_lesson_generated`: When AI generates personalized lesson content
- `flashcards_viewed`: When a user views flashcards

**Event Storage:**
- [`src/lib/analytics.ts`](src/lib/analytics.ts): Core analytics tracking and event processing
- `analyticsEvents` database table: Stores all tracked events with user ID, event type, metadata, and processing status

### Analytics Triggers
The system uses code-based triggers that respond to specific analytics events and execute configured actions:

**Trigger System:**
- Defined as TypeScript arrays in [`src/lib/analytics.ts`](src/lib/analytics.ts)
- Support conditional execution based on event metadata (e.g., first-time events)
- Can execute multiple action types per event
- Automatically process events asynchronously

**Current Trigger:**
- `subscribe_new_user_to_mailchimp`: Automatically subscribes new users to Mailchimp audience with "Knowledge Gap Guide" tag when they register

### Mailchimp Integration
Integrates with Mailchimp to manage email subscriber lists and track user engagement:

**Implementation:**
- [`src/lib/mailchimp.ts`](src/lib/mailchimp.ts): Mailchimp client and subscription logic
- Uses Bun's `CryptoHasher` for secure MD5 email hashing (Mailchimp requirement)
- Supports custom tags for tracking subscription source and campaigns
- Graceful error handling - failures don't interrupt user registration

**Features:**
- **Production-only Subscriptions**: Users only added to Mailchimp when `NODE_ENV=production`
- **Environment Validation**: Console warnings if required environment variables are missing
- **Subscriber Management**: Adds users with name fields (first/last name splitting)
- **Tag Support**: Automatically tags subscribers with campaign source

**Environment Variables:**
```
MAILCHIMP_API_KEY        - API key for Mailchimp authentication
MAILCHIMP_SERVER_PREFIX  - Mailchimp server prefix (e.g., "us1", defaults to "us1")
MAILCHIMP_AUDIENCE_ID    - Target Mailchimp audience/list ID
```

### Admin Analytics Interface
Admins can view and manage user analytics through the admin panel:

**User Management Page:**
- View all registered users in a searchable table
- **Subscribe to Mailchimp**: Manual button to add any user to Mailchimp (useful for batch operations)
- **Analytics Link**: View complete analytics event history for a specific user

**Analytics Events Page** (`/admin/users/{userId}/analytics`):
- View all tracked events for a specific user in chronological order (newest first)
- Display fields:
  - Event type
  - Timestamp
  - Processing status (Processed/Pending)
  - Full event metadata
- Helpful for debugging user activity and verifying event tracking

### How It Works

**Event Recording Flow:**
1. User action occurs (registration, lesson completion, etc.)
2. `trackAnalytics()` records event to `analyticsEvents` table
3. `processEvent()` queues asynchronous event processing
4. Background worker evaluates analytics triggers
5. Matching triggers execute configured actions (e.g., Mailchimp subscription)

**Example: New User Registration**
1. User completes registration
2. Analytics event recorded: `{ eventType: "user_registered", userId: "...", email: "...", name: "..." }`
3. Trigger evaluated: `subscribe_new_user_to_mailchimp` matches
4. Action executed: User subscribed to Mailchimp (only in production)
5. Event marked as processed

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

### Unit Testing Best Practices
This project follows a specific approach to unit testing that ensures tests catch regressions and don't duplicate application code:

#### Running Unit Tests
```bash
# Run all unit tests
bun run test

# Run tests in watch mode (re-run on file changes)
bun run test --watch

# Run tests with UI (interactive test runner)
bun run test --ui

# Run a specific test file
bun run test -- src/lib/hooks/useMagicLinkRateLimiter.test.ts
```

#### Core Testing Principles

**1. Test Actual Application Code, Not Duplicates**
- Tests should **call the real functions** from your application, not rewrite the logic
- Duplicating logic in tests defeats the purpose - tests won't catch breaking changes
- ❌ BAD: Recreate the logic in tests using simple math/strings
- ✅ GOOD: Call the exported functions and verify results

**2. Export Core Functions for Testability**
Pure business logic should be extracted and exported separately from hooks/components:

```typescript
// ✅ DO THIS: Export pure functions that can be tested independently
export const calculateCooldownRemaining = (): number => {
  const lastSentTime = getLastSentTime();
  if (!lastSentTime) return 0;
  const elapsed = Date.now() - lastSentTime;
  return Math.max(0, COOLDOWN_PERIOD_MS - elapsed);
};

export const validateEmail = (email: string): boolean => {
  return z.string().email().safeParse(email).success;
};

export const checkRateLimitStatus = (cooldownRemaining: number): RateLimitResult => {
  if (cooldownRemaining > 0) {
    const secondsRemaining = Math.ceil(cooldownRemaining / 1000);
    return {
      status: RateLimitStatus.COOLDOWN,
      message: `Please wait ${secondsRemaining} seconds...`,
    };
  }
  return { status: RateLimitStatus.SUCCESS, message: "Rate limit check passed" };
};

// Use exported functions in your hook
const useMagicLinkRateLimiter = () => {
  const checkRateLimit = (): RateLimitResult => {
    return checkRateLimitStatus(cooldownRemaining);
  };
  // ... rest of hook
};
```

**3. Write Tests That Validate Real Behavior**
Tests should verify the actual business logic, not just type correctness:

```typescript
describe("calculateCooldownRemaining", () => {
  it("should return remaining milliseconds during cooldown", () => {
    const now = Date.now();
    const lastSentTime = now - 10000; // 10 seconds ago
    localStorage.setItem(LAST_SENT_TIME_KEY, lastSentTime.toString());

    vi.setSystemTime(now);

    const result = calculateCooldownRemaining();

    // CALLS ACTUAL FUNCTION and verifies real behavior
    expect(result).toBe(COOLDOWN_PERIOD_MS - 10000);
  });

  it("should never return negative values", () => {
    const now = Date.now();
    localStorage.setItem(
      LAST_SENT_TIME_KEY,
      (now - COOLDOWN_PERIOD_MS - 10000).toString(),
    );

    vi.setSystemTime(now);

    const result = calculateCooldownRemaining();

    // VERIFIES actual function behavior
    expect(result).toBeGreaterThanOrEqual(0);
  });
});
```

**4. Mock External Dependencies, Not Your Code**
Mock third-party APIs and browser APIs, but call your real functions:

```typescript
// ✅ DO: Mock external dependencies
vi.mock("../authClient", () => ({
  authClient: {
    signIn: {
      magicLink: vi.fn(),
    },
  },
}));

vi.mock("../../../postgres/utils", () => ({
  notifyBugsnag: vi.fn(),
}));

// ✅ DO: Call the REAL functions from your module
it("should validate email before checking rate limit", () => {
  const email = "invalid-email";

  // Calls actual validateEmail function
  const isValid = validateEmail(email);

  expect(isValid).toBe(false);
});
```

**5. Tests Are Regression Tests**
When code changes, tests should catch breaking changes:

```typescript
// Example: This test caught a real bug!
it("should return 0 when localStorage value is corrupted", () => {
  localStorage.setItem(LAST_SENT_TIME_KEY, "not-a-number");

  // This test caught that getLastSentTime was returning NaN instead of 0
  const result = getLastSentTime();

  expect(result).toBe(0); // FAILED before the fix
});

// The fix in the actual code:
export const getLastSentTime = (): number => {
  try {
    const lastSentTime = localStorage.getItem(LAST_SENT_TIME_KEY);
    if (!lastSentTime) return 0;
    const parsed = Number.parseInt(lastSentTime, 10);
    return Number.isNaN(parsed) ? 0 : parsed; // ← Added NaN check
  } catch {
    return 0;
  }
};
```

#### Test Structure Guidelines

Use the **Arrange-Act-Assert** pattern with blank lines separating stages:

```typescript
describe("sendMagicLink", () => {
  it("should reject when in cooldown period", async () => {
    // ARRANGE
    const now = Date.now();
    const lastSentTime = now - 5000; // 5 seconds ago
    localStorage.setItem(LAST_SENT_TIME_KEY, lastSentTime.toString());
    vi.setSystemTime(now);

    const email = "test@example.com";
    const isValidEmail = validateEmail(email);

    // ACT
    const cooldown = calculateCooldownRemaining();

    // ASSERT
    expect(isValidEmail).toBe(true);
    expect(cooldown).toBeGreaterThan(0);
  });
});
```

#### Common Testing Patterns

**Testing Error Handling:**
```typescript
it("should handle localStorage access errors gracefully", () => {
  const getSpy = vi
    .spyOn(Storage.prototype, "getItem")
    .mockImplementation(() => {
      throw new Error("Storage error");
    });

  const result = getLastSentTime();

  expect(result).toBe(0); // Should handle error gracefully

  getSpy.mockRestore();
});
```

**Testing Time-Based Logic:**
```typescript
it("should update cooldown as time advances", () => {
  const startTime = Date.now();
  localStorage.setItem(LAST_SENT_TIME_KEY, startTime.toString());

  vi.setSystemTime(startTime);
  const cooldown1 = calculateCooldownRemaining();

  vi.setSystemTime(startTime + 5000); // Advance 5 seconds
  const cooldown2 = calculateCooldownRemaining();

  expect(cooldown2).toBeLessThan(cooldown1);
});
```

#### Summary
- **Export pure functions** that contain business logic
- **Call real functions** from your code in tests
- **Mock external dependencies** (APIs, browser storage, etc.)
- **Structure tests** with Arrange-Act-Assert pattern
- **Use fake timers** for time-dependent logic
- **Test edge cases** and error conditions
- **Remember**: Tests catch breaking changes; they validate actual behavior

## Worker System Refactoring

### Overview
The worker system has been refactored to use strongly typed job definitions with Zod validation, improving type safety, maintainability, and developer experience.

### Key Changes

#### 1. Job Type Definitions ([`src/workers/jobTypes.ts`](src/workers/jobTypes.ts))
- **NEW**: Centralized job type definitions using TypeScript interfaces and Zod schemas
- **Discriminated Unions**: Uses tagged unions with `query` field for type-safe job routing
- **Validation**: Zod schemas for runtime validation of job data structures
- **Type Guards**: Helper functions (`isLessonsJob`, `isFlashcardsJob`, `isFeedbackJob`) for type-safe job handling
- **Job Creation Helpers**: Factory functions (`createLessonsJob`, `createFlashcardsJob`, `createFeedbackJob`) with proper typing

#### 2. Queue Worker Refactoring ([`src/workers/llmQueueWorker.ts`](src/workers/llmQueueWorker.ts))
- **Type Safety**: Replaced generic `unknown` job parameters with strongly typed job interfaces
- **Schema Validation**: Uses `QueueJobSchema.parse()` for runtime validation
- **Improved Error Handling**: Better error messages and validation feedback
- **Cleaner Code**: Removed redundant Zod imports and simplified job processing logic

#### 3. Queue Management Updates ([`src/workers/pgBoss.ts`](src/workers/pgBoss.ts))
- **New Queue Functions**: Added `queueFlashcardsJob()` and `queueFeedbackJob()` functions
- **Unified Job Structure**: All queue functions now use consistent job data format with `query`, `data`, and `timestamp` fields
- **Type Safety**: Updated function signatures to use proper TypeScript types
- **Backward Compatibility**: Maintained existing API while improving internal implementation

#### 4. Test Suite Updates
- **Job Type Tests**: Comprehensive tests for job schemas, type guards, and creation helpers ([`tests/unit/workers/jobTypes.test.ts`](tests/unit/workers/jobTypes.test.ts))
- **Worker Tests**: Updated existing tests to use new job creation helpers ([`tests/unit/workers/llmQueueWorker.test.ts`](tests/unit/workers/llmQueueWorker.test.ts))
- **Queue Tests**: New comprehensive test suite for queue functions ([`tests/unit/workers/pgBoss.test.ts`](tests/unit/workers/pgBoss.test.ts))

### Benefits for Future Development

#### Type Safety Improvements
- **Compile-time Validation**: TypeScript catches job structure errors at compile time
- **Runtime Validation**: Zod schemas prevent invalid job data from causing runtime errors
- **IntelliSense Support**: Better IDE support with accurate type hints and autocompletion

#### Maintainability Enhancements
- **Centralized Definitions**: All job types defined in one place for easy maintenance
- **Consistent Structure**: Standardized job format across the entire system
- **Clear Contracts**: Well-defined interfaces make the system easier to understand and extend

#### Developer Experience
- **Better Error Messages**: More descriptive validation errors when job data is malformed
- **Easier Testing**: Job creation helpers simplify test setup and reduce boilerplate
- **Reduced Boilerplate**: Type guards and factory functions eliminate repetitive code

### Migration Notes
- **Backward Compatibility**: Existing job processing logic remains functional
- **Gradual Adoption**: New typed jobs can be introduced alongside existing generic jobs
- **Schema Evolution**: Zod schemas can be easily updated to support new job types or fields

This refactoring establishes a solid foundation for future worker system enhancements while maintaining the existing functionality and improving code quality.

## Flexible Learning Paths: Optional Assessments

The platform supports flexible learning approaches where assessments are optional:

### Direct Learning Path (Default)
Students can access learning objectives immediately without assessments:
- **Access**: Navigate directly to lesson pages via learning objective links
- **Content**: Uses default lessons stored in `learning_objectives.default_lesson`
- **Questions**: Default questions linked to learning objectives via `questions.lo_id`
- **Upgrade Option**: Non-personalized lessons display a prompt to get personalized content

### Personalized Learning Path (Via Assessment)
Students can choose personalized content through chapter assessments:
- **Entry**: Click "Get a personalized lesson" button or access `/assessment` route
- **Process**: Take chapter-wide assessment to gauge knowledge gaps
- **Content**: AI generates custom lessons based on assessment responses
- **Questions**: Tailored questions generated based on individual knowledge gaps

### System Architecture
- **Default Content Creation**: Admins can generate default lessons and questions via admin interface
- **Automatic Evaluation Creation**: System creates evaluations when students access lessons (using default or personalized content)
- **Seamless Transitions**: Students can upgrade from default to personalized content at any time
- **Dual Question System**: Questions link to either `eval_id` (personalized) or `lo_id` (default)

## Redis Pub/Sub Implementation

### Redis Integration
The application uses Redis as a pub/sub server to enable real-time streaming feedback updates:

#### Core Components
- **[`src/lib/redis.ts`](src/lib/redis.ts)**: Redis client implementation with pub/sub functionality
  - `publishFeedbackUpdate()`: Publishes feedback updates to Redis channels
  - `subscribeFeedbackUpdates()`: Subscribes to feedback channels with callback handling
  - Error handling and connection management with Bugsnag integration

#### Channel Structure
**Answer Feedback Channels:**
- **Channel Pattern**: `feedback:{evalId}` - Each evaluation gets its own Redis channel
- **Message Format**: JSON-serialized [`FeedbackUpdate`](src/lib/redis.ts:8) objects containing:
  - `answerId`: Database ID of the answer being updated
  - `evalId`: Evaluation ID for channel routing
  - `userId`: User ID for security validation
  - `questionId`: Question ID for frontend mapping
  - `feedback`: Generated feedback text
  - `score`: Numerical score (if applicable)
  - `isCorrect`: Boolean correctness flag
  - `isComplete`: Processing completion status

**Chapter Assessment Channels:**
- **Channel Pattern**: `user{userId}:chapter:{chapterId}:knowledgeGap` - Each user's chapter assessment gets its own channel
- **Message Format**: JSON-serialized [`ChapterCompletionUpdate`](src/lib/redis.ts:15) objects containing:
  - `userId`: User ID for security validation
  - `chapterId`: Chapter ID being assessed
  - `knowledgeGap`: Streaming knowledge gap analysis text
  - `isComplete`: Processing completion status

#### tRPC Integration
- **[`router.tsx`](src/router.tsx)**: Enhanced tRPC client configuration
  - `splitLink()`: Routes subscriptions vs regular queries/mutations
  - `httpSubscriptionLink()`: Handles WebSocket-like subscription connections
  - `httpBatchStreamLink()`: Maintains existing batch processing for non-subscription operations

#### Subscription Management
**Answer Feedback Subscriptions:**
- **[`los.feedbackSubscription`](src/trpc/los.ts:576)**: tRPC subscription endpoint
  - Security validation: Ensures users can only subscribe to their own evaluations
  - Initial data loading: Sends existing answer data before streaming updates
  - Redis subscription lifecycle: Manages connection setup and cleanup
  - Message queuing: Handles Redis messages with internal queue for smooth delivery

**Chapter Assessment Subscriptions:**
- **[`chapters.completionFeedbackSubscription`](src/trpc/chapters.ts:233)**: Real-time chapter assessment feedback
  - Security validation: Ensures users can only subscribe to their own assessments
  - Live knowledge gap streaming: Updates the UI as LLM generates assessment analysis
  - Automatic subscription cleanup: Manages Redis connection lifecycle properly

### Docker Configuration
The [`docker-compose.yml`](docker-compose.yml) includes Redis services:
- **Redis Server**: Alpine-based Redis 8 container on port 7335
- **Data Persistence**: Redis data volume for development persistence

## Real-time Streaming Answer Feedback

### Overview
The application features a sophisticated real-time streaming feedback system that provides immediate, live updates to users as their answers are being processed by the LLM. This creates a more engaging and responsive user experience.

### Architecture Components

#### Database Schema Changes
- **[`answers.is_complete`](postgres/20250813013809_answers_is_complete.sql)**: New boolean field tracking feedback completion status
- Enables differentiation between answers being processed and completed answers

#### Streaming Implementation
- **[`getAnswerFeedback()`](src/lib/openai/getAnswerFeedback.ts)**: Enhanced with streaming capabilities
  - Uses OpenAI's structured outputs API with JSON schema validation for reliable parsing
  - Updates database in real-time as feedback is generated
  - Handles both multiple choice and short answer question types
  - Manages partial JSON parsing for streaming short answer feedback

#### Frontend Integration
- **[`feedback.$loSlug.tsx`](src/routes/certification.$titleSlug.chapter.$chapterSlug_/feedback.$loSlug.tsx)**: Real-time feedback display
  - Uses tRPC subscriptions for real-time updates via Redis pub/sub
  - Shows loading indicators for questions being processed
  - Displays streaming feedback as it becomes available instantly
  - Automatically manages subscription lifecycle and cleanup

#### Background Processing
- **[`submitAnswersForStreaming`](src/trpc/los.ts:401)**: Asynchronous submission endpoint
  - Creates answer records with `isComplete: false`
  - Queues feedback processing jobs for background execution
  - Returns immediately to prevent UI blocking
- **[`queryFeedback()`](src/workers/llmQueueWorker.ts:83)**: Background job processor
  - Handles multiple answer IDs in batch
  - Processes streaming feedback for each answer
  - Automatically triggers follow-up actions (flashcards, lessons)

### User Experience Flow
1. **Answer Submission**: User submits answers via streaming endpoint
2. **Immediate Response**: UI immediately shows "processing" state with loading indicators
3. **Redis Subscription**: Frontend subscribes to Redis channel for the specific evaluation
4. **Real-time Updates**: Feedback streams instantly via Redis pub/sub as LLM generates responses
5. **Progressive Display**: Users see partial feedback updating in real-time without delays
6. **Completion**: All indicators disappear when processing is complete
7. **Follow-up Actions**: System automatically queues related content generation

### Benefits
- **True Real-time Updates**: Redis pub/sub provides instant feedback delivery without polling delays
- **Improved Perceived Performance**: Users see immediate activity rather than waiting
- **Enhanced Engagement**: Live updates keep users engaged during processing
- **Better Error Handling**: Streaming allows for partial recovery and retry logic
- **Scalable Architecture**: Background processing prevents UI blocking on heavy loads
- **Reduced Server Load**: Eliminates constant polling requests, reducing server resource usage

### Testing
The project includes comprehensive unit tests for critical functionality:

- **Database Layer Tests**: Test database operations and schema changes
- **tRPC Router Tests**: Test API endpoints and business logic
- **Background Worker Tests**: Test job queue processing and streaming feedback
- **Test Database**: Isolated test database with helper functions for creating test data

Key test files:
- [`tests/unit/trpc/flashcard-jobs.test.ts`](tests/unit/trpc/flashcard-jobs.test.ts): Tests flashcard generation logic and job queuing
- [`tests/unit/workers/llmQueueWorker.test.ts`](tests/unit/workers/llmQueueWorker.test.ts): Tests background job processing including new feedback jobs
- [`tests/db/helpers.ts`](tests/db/helpers.ts): Utility functions for creating test data

#### Streaming Feedback Tests
The test suite includes comprehensive coverage for the new streaming feedback functionality:
- **Job Routing**: Tests proper routing of feedback jobs to correct processors
- **Batch Processing**: Validates handling of multiple answer IDs simultaneously
- **Error Handling**: Ensures graceful degradation when feedback processing fails
- **Integration Testing**: Verifies coordination between feedback, flashcard, and lesson generation
- **Data Validation**: Tests job data structure validation and error cases

#### Two-Phase Evaluation Testing
The test suite includes comprehensive coverage for the split evaluation system:

**Score Calculation Tests** ([`calculateScore.test.ts`](tests/unit/lib/openai/calculateScore.test.ts)):
- Fast score calculation without modifying lesson content
- Historical preservation (lesson/knowledgeGap remain unchanged)
- Multiple choice and short answer question handling
- Analytics event tracking (lesson_completed, chapter_completed, title_completed)
- Error handling and security validation

**Personalized Lesson Tests** ([`generatePersonalizedLesson.test.ts`](tests/unit/lib/openai/generatePersonalizedLesson.test.ts)):
- New draft evaluation creation with AI-refined content
- Original evaluation preservation (no modifications)
- User permission validation and security
- Mixed question types support
- Transaction rollback and error recovery

**Lifecycle Integration Tests** ([`evaluationLifecycle.test.ts`](tests/unit/lib/openai/evaluationLifecycle.test.ts)):
- Draft creation and reuse logic
- End-to-end two-phase completion flow (score → personalized lesson)
- Multiple study cycle handling
- Integration with `latest_evaluations` database view

**Historical Data Tests** ([`historicalPreservation.test.ts`](tests/unit/lib/openai/historicalPreservation.test.ts)):
- Exact content preservation for completed evaluations
- Learning journey reconstruction from historical data
- Progress tracking accuracy across multiple sessions
- Analytics query capabilities for content effectiveness

Run tests with:
```bash
bun run test --run
```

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
- **PostgreSQL**: Database server with logical replication enabled
- **Redis**: In-memory pub/sub server for real-time feedback streaming

## Environment Variables

Key environment variables required:
- `DATABASE_URL`: PostgreSQL connection string
- `REDIS_URL`: Redis connection string for pub/sub functionality
- `STRIPE_SECRET_KEY`: Stripe API secret key
- `STRIPE_WEBHOOK_SECRET`: Secret for Stripe webhook verification
- `OPENAI_API_KEY`: API key for OpenAI
- `WEBSITE_URL`: Base URL of the website

See `.env.local` for a complete list of environment variables.

## ata Model Flow and User Progress Tracking

The application uses a sophisticated data model system that tracks user progress through educational content and dynamically creates personalized learning experiences. Here's how data models are created and updated as users navigate through the site:

### Core Data Models

#### User Journey Models
- **[`users`](postgres/01_schema.sql:2)**: Core user information with authentication data
- **[`sessions`](postgres/01_schema.sql:15)**: Active user sessions with optional title tracking
- **[`titles`](postgres/01_schema.sql:59)**: Educational courses/titles available to users
- **[`chapters`](postgres/01_schema.sql:68)**: Individual chapters within each title
- **[`learning_objectives`](postgres/01_schema.sql:87)**: Specific learning goals within chapters with default lesson support

#### Progress Tracking Models
- **[`chapter_assessments`](postgres/01_schema.sql:78)**: Initial chapter assessments that determine user knowledge
- **[`evaluations`](postgres/01_schema.sql:99)**: Learning objective evaluations with lessons and scores
- **[`questions`](postgres/01_schema.sql:109)**: Generated questions for evaluations or default questions linked directly to learning objectives
- **[`answers`](postgres/01_schema.sql:123)**: User responses with feedback and scoring
- **[`flashcards`](postgres/01_schema.sql:138)**: Personalized study aids generated from user performance

### Data Flow Through User Journey

#### 1. Flexible Learning Access
Students can access learning objectives through multiple pathways:

**Direct Access (Default Experience):**
1. **Immediate Learning**: Students navigate directly to learning objectives from chapter pages
2. **Default Content Usage**: System automatically uses pre-defined content stored in `learning_objectives.default_lesson`
3. **Automatic Evaluation Creation**: [`trpc.los.questions`](src/trpc/los.ts) creates evaluations from default content when none exist

**Assessment-Based Personalization (Optional):**
1. **Assessment Entry**: Students choose "Get a personalized lesson" from lesson pages or access `/assessment` route
2. **Chapter Assessment**: [`chapters.gradeAssessment`](src/trpc/chapters.ts:198) processes student responses
3. **Personalized Generation**: [`generateChapterAssessment()`](src/lib/openai/generateChapterAssessment.ts) creates tailored lessons based on knowledge gaps

#### 2. Learning Objective Evaluation Cycle
The system provides a unified evaluation experience regardless of content source:

**Content Loading and Evaluation Creation:**
1. **Smart Content Detection**: [`trpc.los.questions`](src/trpc/los.ts) automatically determines content type
   - **Default Content**: If `default_lesson` exists and default questions available, creates evaluation from pre-defined content
   - **Personalized Content**: If no default content or assessment exists, generates AI-based personalized content
   - **Existing Evaluations**: Reuses existing evaluations with unanswered questions

2. **Evaluation Structure**: All learning paths result in consistent evaluation records
   - Creates [`evaluations`](postgres/01_schema.sql:99) with lesson content and metadata
   - Copies questions to evaluation (from default templates or AI generation)
   - Links questions via `eval_id` for consistent answer processing

**User Learning Experience:**
3. **Lesson Interface**: [`lesson.$loSlug.tsx`](src/routes/certification.$titleSlug.chapter.$chapterSlug_/lesson.$loSlug.tsx)
   - Displays lesson content with proper markdown rendering
   - Shows personalization status and upgrade options for default content
   - Card-based navigation through lesson and questions
   - Session storage for answer persistence

4. **Assessment Upgrade Path**: [`assessment.tsx`](src/routes/certification.$titleSlug.chapter.$chapterSlug_/assessment.tsx)
   - Standalone assessment interface for chapter-wide evaluation  
   - Accessible from lesson pages via "Get a personalized lesson" button
   - Processes responses to generate personalized learning objectives

**Answer Processing (Unified Flow):**
5. **Real-time Feedback**: [`los.submitAnswersForStreaming`](src/trpc/los.ts:200) handles all question types
   - Creates [`answers`](postgres/01_schema.sql:123) with streaming feedback support
   - Background processing via Redis pub/sub for immediate updates
   - Consistent evaluation completion regardless of content source

6. **Split Evaluation Completion**: Two-phase process for optimal user experience
   - **Fast Path** ([`calculateScore()`](src/lib/openai/calculateScore.ts:11)): Calculates score quickly (~2-3 seconds)
     - Updates evaluation with `score` and `gradedAt`
     - **Preserves Historical Data**: Keeps exact `lesson` and `knowledgeGap` student studied
     - Tracks analytics events for progress tracking
   - **Slow Path** ([`generatePersonalizedLesson()`](src/lib/openai/generatePersonalizedLesson.ts:9)): Runs in background
     - Analyzes performance to generate improved content
     - Creates new draft evaluation with AI-refined lesson and knowledge gap
     - Ready for future study sessions

#### 3. Progress Views and Tracking
The system maintains several views for efficient progress tracking:

- **[`latest_evaluations`](postgres/01_schema.sql:188)**: Shows most recent evaluation per learning objective
- **[`chapter_scores`](postgres/01_schema.sql:194)**: Aggregates average scores by chapter
- **[`latest_titles`](postgres/01_schema.sql:204)**: Tracks user's most recent activity across titles
- **[`has_access`](postgres/01_schema.sql:179)**: Determines content access based on purchases/subscriptions

#### 4. Adaptive Content Generation
Based on user performance:

1. **Flashcard Generation**: When all learning objectives in a chapter are completed (score ≥ 90)
   - [`generateFlashcardsForUser()`](src/trpc/chapters.ts:10) analyzes wrong answers
   - Creates personalized [`flashcards`](postgres/01_schema.sql:138) targeting weak areas
   - Uses LLM to generate front/back content with justifications

2. **Session Tracking**: [`sessions`](postgres/01_schema.sql:15) table tracks current title for seamless continuation

### Real-time Data Updates

#### Progress Queries
- **[`session.getProgress`](src/trpc/session.ts:39)**: Provides comprehensive progress overview
  - Joins multiple tables to show chapter completion status
  - Includes learning objective scores and access permissions
  - Used by progress components throughout the application

#### Dynamic Content Loading
- **[`los.questions`](src/trpc/los.ts:13)**: Dynamically loads or generates questions
  - Checks for existing evaluations and unanswered questions
  - Cancels conflicting background jobs using pg-boss queue system
  - Ensures users always have fresh, relevant content
- **[`los.getFeedbackStatus`](src/trpc/los.ts:500)**: Initial feedback status loading
  - Returns current feedback processing state for all answers
  - Provides baseline data for subscription initialization
- **[`los.feedbackSubscription`](src/trpc/los.ts:576)**: Real-time feedback subscription
  - Uses Redis pub/sub for instant feedback updates
  - Streams feedback data as it becomes available
  - Automatically manages subscription lifecycle and cleanup

### Background Processing
The application uses **pg-boss** (PostgreSQL-based job queue) for asynchronous LLM content generation to improve user experience and system performance.

#### Job Queue System
- **Queue Name**: `llm-queue`
- **Worker Process**: [`src/workers/llmQueueWorker.ts`](src/workers/llmQueueWorker.ts)
- **Job Management**: [`src/workers/pgBoss.ts`](src/workers/pgBoss.ts)
- **Concurrency**: 5 parallel workers processing jobs

#### Job Types
The system now supports four types of background jobs:

1. **Lesson Generation Jobs** (`query: "lessons"`):
   - Created when students complete chapter assessments for learning objectives that require study
   - Include `loId`, `userId`, and `timestamp`

2. **Flashcard Generation Jobs** (`query: "flashcards"`):
   - Automatically triggered when all learning objectives in a chapter are completed with scores ≥ 90%
   - Generate personalized flashcards based on user's wrong answers and performance patterns
   - Include `chapterId`, `titleId`, `userId`, and `timestamp`
   - Replace existing flashcards for the user in that chapter to ensure fresh, relevant content

3. **Feedback Processing Jobs** (`query: "feedback"`):
   - Process answer feedback with real-time streaming updates
   - Handle multiple answer IDs simultaneously for efficient batch processing
   - Include `evalId`, `answerIds`, `userId`, and `timestamp`
   - Automatically trigger score calculation and personalized lesson generation upon completion

4. **Evaluation Lesson Jobs** (`query: "evaluation-lesson"`):
   - **NEW**: Generate personalized lessons for future study sessions based on completed evaluation performance
   - Run in background after score is calculated to avoid blocking user experience
   - Include `evalId`, `userId`, and `timestamp`
   - Create new draft evaluations with AI-refined content for subsequent study

#### Job Processing Flow
1. **Job Creation**: Jobs are added to the `llm-queue` with appropriate context (learning objective, chapter, or evaluation)
2. **Worker Processing**: Background workers route jobs based on query type:
   - `lessons`: Call [`generateQuestions()`](src/lib/openai/getQuestion.ts:63) to create lessons and questions
   - `flashcards`: Call [`generateFlashcardsForUser()`](src/trpc/chapters.ts:10) to create personalized flashcards
   - `feedback`: Sequential processing for fast user experience:
     1. Call [`getAnswerFeedback()`](src/lib/openai/getAnswerFeedback.ts:11) for streaming feedback (parallel for all answers)
     2. Call [`calculateScore()`](src/lib/openai/calculateScore.ts:11) to compute score quickly (~2-3 seconds)
     3. Queue flashcard generation if chapter is complete
     4. Queue evaluation-lesson job for background personalized lesson generation
   - `evaluation-lesson`: Call [`generatePersonalizedLesson()`](src/lib/openai/generatePersonalizedLesson.ts:9) to create AI-refined content for future study
3. **Content Generation**: LLM generates personalized content and stores it in appropriate database tables
4. **Job Completion**: Workers mark jobs as completed, making content available for immediate access

#### Job Coordination
- **Active Job Waiting**: When students access lessons, the system checks for active background jobs and waits up to 30 seconds for completion
- **Job Cancellation**: Inactive or stale jobs are cancelled to prevent conflicts
- **Fallback Generation**: If background jobs fail or timeout, content is generated synchronously to ensure availability
- **Timestamp Validation**: Flashcard jobs validate timestamps to prevent generating outdated content when newer evaluations exist
- **Real-time Polling**: Feedback pages poll for completion status and stream updates as they become available

### Data Consistency and Views
The system maintains data consistency through:
- **Database constraints**: Ensure valid scores, proper relationships
- **Transactional operations**: Critical updates wrapped in database transactions
- **Materialized views**: Efficient querying of complex progress calculations
- **Indexes**: Optimized for common query patterns (user progress, recent activity)

### Two-Phase Evaluation System

The application implements a sophisticated two-phase evaluation system that optimizes for both fast user feedback and accurate historical preservation:

#### **Phase 1: Draft Creation**
- **Trigger**: When users start studying a learning objective
- **Process**: [`generateQuestions()`](src/lib/openai/getQuestion.ts:27) creates draft evaluations
- **Content**: Includes AI-generated lesson and knowledge gap for immediate study
- **State**: `gradedAt` remains `NULL` (draft state)
- **Reuse Logic**: Existing draft evaluations are updated with new questions rather than creating duplicates

#### **Phase 2: Split Evaluation Completion**
After students submit their answers, the system splits evaluation completion into two operations for optimal user experience:

**Fast Path - Score Calculation (~2-3 seconds):**
- **Process**: [`calculateScore()`](src/lib/openai/calculateScore.ts:11) runs immediately after answer feedback
- **Operations**:
  - Calculates overall score using fast LLM operation
  - Sets `score` and `gradedAt` on the evaluation
  - **Preserves Historical Data**: Does NOT modify `lesson` or `knowledgeGap` - keeps exact content student studied
  - Tracks analytics events (lesson_completed, chapter_completed, title_completed)
- **Result**: Score available immediately for progress page display

**Slow Path - Personalized Lesson Generation (background):**
- **Process**: [`generatePersonalizedLesson()`](src/lib/openai/generatePersonalizedLesson.ts:9) runs in background queue
- **Operations**:
  - Analyzes student performance to generate improved content
  - Creates new draft evaluation with AI-refined lesson and knowledge gap
  - Does NOT modify the completed evaluation (historical preservation)
- **Result**: Personalized content ready for next study session

#### **Benefits**
- **Fast User Experience**: Score appears in ~3-5 seconds instead of 10-20 seconds
- **No Race Conditions**: Progress page immediately shows results instead of "Ready to start learning?"
- **Historical Accuracy**: Completed evaluations preserve exact content student studied
- **Adaptive Learning**: Future study sessions use content refined based on performance
- **Efficient Resource Use**: Heavy LLM operations run in background without blocking users
- **Analytics Support**: Complete historical record enables content effectiveness analysis

#### **Data Flow Example**
1. Student answers questions → Feedback jobs queued
2. Feedback generated (parallel) → Score calculation triggered (~2s)
3. **Score available** → Progress page updates immediately ✅
4. Personalized lesson job queued → Runs in background
5. New draft evaluation created → Ready for future study

This architecture solves the race condition bug where users saw "Ready to start learning?" by ensuring scores are available quickly while still generating high-quality personalized content for future sessions.
