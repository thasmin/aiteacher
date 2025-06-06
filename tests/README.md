# Playwright Tests

This directory contains automated tests using Playwright.

## Course Navigation Test

The `course-navigation.spec.ts` test automates the following flow:

1. Opens the browser to localhost:7332
2. Clicks on the "Continue as Guest" button on the login page
3. Navigates to the courses page
4. Clicks on the first course
5. Clicks on the first chapter
6. Clicks the start button to begin the lesson

## Running Tests

Make sure the application is running on port 7332 before executing the tests:

```bash
# Start the application in one terminal
bun run dev

# In another terminal, run the tests
bun run test  # This uses the updated script that properly delegates to Playwright
```

You can also run the tests with the Playwright UI:

```bash
bun run test:ui
```
