# One-Step Sign-Up Plugin

## Overview

The `oneStepSignUp` plugin is a custom Better Auth plugin that allows users to sign up with just an email address. It automatically creates new users and handles the conversion of anonymous users to registered users.

## Features

- **One-step sign-up**: Users only need to provide an email address to create an account
- **Sign-up only**: Only creates new accounts; existing users must use login page
- **Anonymous user conversion**: Upgrades anonymous users to registered users
- **Duplicate email protection**: Prevents email conflicts when converting anonymous users
- **Rate limiting**: Built-in rate limiting to prevent abuse

## Files Created

1. **`src/lib/plugins/one-step-signup.ts`** - Server-side plugin
2. **`src/lib/plugins/one-step-signup-client.ts`** - Client-side plugin

## How It Works

### Server-Side (`one-step-signup.ts`)

The plugin creates a new endpoint at `/sign-up/one-step` that:

1. Checks if there's an existing anonymous session
2. If anonymous session exists:
   - Validates that the email isn't taken by another user
   - Updates the anonymous user with the provided email
   - Marks the user as no longer anonymous
   - **Reuses the existing session** (preserves session continuity)
   - Sets the session cookie with updated user info
   - Returns early with the existing session token
3. If no anonymous session:
   - Checks if a user with that email already exists
   - If user exists: Returns an error directing them to the login page
   - If user doesn't exist: Creates a new user account
   - Creates a new session for the user
   - Sets the session cookie

### Client-Side (`one-step-signup-client.ts`)

Provides a simple client method:

```typescript
await authClient.oneStepSignUp({ email: 'user@example.com' })
```

## Usage

### In Routes (`src/routes/index.tsx`)

The plugin replaced the previous `updateEmailFn` server function:

**Before:**
```typescript
const updateEmailFn = createServerFn({ method: "POST" })
  .inputValidator(z.string())
  .handler(async ({ data: email }) => {
    // ... manual email update logic
  });

await updateEmailMutation.mutateAsync({ data: email });
```

**After:**
```typescript
await authClient.oneStepSignUp({ email });
```

### In Auth Configuration (`src/lib/auth.ts`)

The plugin is added to the Better Auth configuration:

```typescript
plugins: [
  expo(),
  anonymous({ /* ... */ }),
  oneStepSignUp({
    onSignUp: async ({ user, isNewUser }) => {
      // Optional hook for custom logic
    },
  }),
  // ... other plugins
]
```

## Configuration Options

```typescript
interface OneStepSignUpOptions {
  /**
   * Rate limit configuration.
   * @default { window: 60, max: 10 }
   */
  rateLimit?: {
    window: number;
    max: number;
  };

  /**
   * Hook called after successful sign up
   */
  onSignUp?: (data: {
    user: { /* user fields */ };
    session: { /* session fields */ };
    isNewUser: boolean;
  }) => Promise<void> | void;
}
```

## Benefits

1. **Cleaner Code**: Replaces a server function with a reusable plugin
2. **Better Auth Integration**: Leverages Better Auth's session management, cookies, and hooks
3. **Consistent Pattern**: Follows the same pattern as other Better Auth plugins like magic-link
4. **Type Safety**: Full TypeScript support with proper types
5. **Reusability**: Can be used anywhere in the application, not just on the index page

## Analytics & Tracking

User registration and login tracking is handled automatically by Better Auth's database hooks in `src/lib/auth.ts`:

- `databaseHooks.user.create.after` - Tracks new user registrations
- `databaseHooks.session.create.after` - Tracks user logins

The plugin's `onSignUp` hook is available for additional custom logic if needed.
