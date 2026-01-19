# Testing SSE Endpoints

The app uses Server-Sent Events (SSE) for real-time feedback streaming. Here's how to test them.

## Prerequisites

1. Start the dev server: `bun run dev`
2. Have a logged-in user session (the endpoints require authentication)
3. Have test data in the database (evaluations, answers, etc.)

## Endpoints

### 1. Feedback SSE (`/api/sse/feedback/:evalId`)

Streams feedback updates for a specific evaluation as answers are graded.

**To test manually:**

1. Complete a lesson quiz in the UI to create an evaluation with answers
2. Note the `evalId` from the URL or network requests
3. Open browser DevTools > Network tab, filter by "EventStream"
4. Navigate to the feedback page - you'll see the SSE connection
5. Watch for events as feedback is generated

**To test with curl** (requires session cookie):

```bash
# Get your session cookie from browser DevTools > Application > Cookies
# Look for the "better-auth.session_token" cookie

curl -N -H "Cookie: better-auth.session_token=YOUR_SESSION_TOKEN" \
  http://localhost:3000/api/sse/feedback/123
```

**Expected events:**

```
data: {"type":"feedback","answerId":1,"questionId":1,"isComplete":false,"isCorrect":false,"feedback":"","answerText":"Option A"}

data: {"type":"feedback","answerId":1,"questionId":1,"isComplete":true,"isCorrect":false,"feedback":"The answer is incorrect because...","answerText":"Option A"}

data: {"type":"done"}
```

### 2. Chapter Review SSE (`/api/sse/chapter-review/:chapterId`)

Streams status updates while a chapter review is being generated.

**To test manually:**

1. Complete all learning objectives in a chapter
2. Click "Start Chapter Review" on the progress page
3. The SSE connection will show processing status
4. Once the review is ready, you'll get the `ready` event

**To test with curl:**

```bash
curl -N -H "Cookie: better-auth.session_token=YOUR_SESSION_TOKEN" \
  http://localhost:3000/api/sse/chapter-review/456
```

**Expected events:**

```
data: {"type":"processing"}

data: {"type":"ready","knowledgeGap":"You need to review...","isComplete":true}
```

## Testing Without Real Data

For quick testing, you can create test data directly in the database:

```sql
-- Create a test evaluation (replace user_id with your user's ID)
INSERT INTO evaluations (chapter_id, lo_id, user_id, completed_at)
VALUES (1, 1, 'your-user-id', NOW())
RETURNING id;

-- Create a test question
INSERT INTO questions (eval_id, lo_id, text, type, options, correct_option, num)
VALUES (
  <eval_id from above>,
  1,
  'Test question?',
  'multiple_choice',
  '["Option A", "Option B", "Option C", "Option D"]'::jsonb,
  1,
  1
)
RETURNING id;

-- Create a test answer (initially incomplete)
INSERT INTO answers (question_id, user_id, selected_option, is_correct, is_complete)
VALUES (<question_id from above>, 'your-user-id', 0, false, false)
RETURNING id;
```

Then connect to the SSE endpoint and update the answer to see events:

```sql
-- Simulate feedback being generated
UPDATE answers SET feedback = 'Partial feedback...', is_complete = false WHERE id = <answer_id>;

-- Simulate completion
UPDATE answers SET feedback = 'Complete feedback', is_complete = true WHERE id = <answer_id>;
```

## Debugging

- **No events received:** Check authentication - the endpoint returns 401 if not logged in
- **Connection closes immediately:** Check for errors in the server console
- **Events not updating:** The endpoints poll the database every 500ms (feedback) or 1s (chapter-review)

## Client Hooks

The SSE endpoints are consumed by these React hooks:

- `src/hooks/useFeedbackSSE.ts` - Used by feedback pages
- `src/hooks/useChapterCompletionSSE.ts` - Used by progress page
