# ALU Model with Knowledge Gap Scoring - Implementation Plan

## Overview

Transform the educational platform from Chapter/Learning Objective model to Atomic Learning Unit (ALU) model with quantitative Knowledge Gap Scoring (KGS).

**New Structure**: Titles → Zones → ALUs → (Scenario + 5 Questions + 3-4 LOs)

## Key Decisions

- **Zones** replace Chapters (Titles → Zones → ALUs)
- **Scenarios** are single rich narratives (case study style) with 5 questions
- **Confidence** asked after each question (1-5 scale)
- **Lesson view** tracked via existing "Show Lesson" button
- **Quiz composition**: 5 ALU questions + 2 gap recovery + 2 spaced repetition (from OTHER completed ALUs)
- **Migration**: Fresh start - keep old structure for existing content, new for new content
- **Admin UI**: Phase 2 (focus on data model + API first)
- **KGS formula**: Use proposed configurable formula, tune based on testing

---

## Phase 1: Database Schema

### New Tables

```
zones              - Replaces chapters for new content
  id, title_id, num, name, slug, description

alus               - Atomic Learning Units
  id, zone_id, num, name, slug, scenario (rich case study text)

alu_learning_objectives
  id, alu_id, num, name, description

alu_questions
  id, alu_id, num (1-5), text, options (jsonb), correct_option

question_lo_weights - Junction table with relevance weights
  id, question_id, lo_id, weight (decimal 0-1)

alu_sessions       - Student sessions through ALUs
  id, alu_id, user_id, lesson_viewed_at, started_at, completed_at

alu_answers        - Answers with confidence tracking
  id, session_id, question_id, selected_option, is_correct,
  confidence (1-5), answered_at, feedback, is_complete

knowledge_gap_scores - Running KGS per LO per user
  id, user_id, lo_id, score (0-1), last_answered_at, answer_count

kgs_audit_log      - Full transparency for KGS calculations
  id, user_id, lo_id, answer_id, question_weight, is_correct,
  confidence, lesson_viewed, raw_score, weighted_score,
  previous_kgs, new_kgs, calculation_details (jsonb)

quiz_sessions      - Composite quiz tracking
  id, user_id, alu_session_id, started_at, completed_at

quiz_questions     - Questions in a quiz with source tracking
  id, quiz_session_id, question_id, question_type (alu/gap_recovery/spaced_repetition),
  source_alu_id, num
```

### Views

```sql
high_gap_los       - LOs with score > 0.5 (gap recovery candidates)
mastered_stale_los - LOs with score < 0.3 and last_answered > 7 days ago
```

### Migration to titles table

```sql
ALTER TABLE titles ADD COLUMN content_model TEXT DEFAULT 'legacy' CHECK (content_model IN ('legacy', 'alu'));
```

---

## Phase 2: KGS Calculation Logic

### Formula (Configurable)

| Correct | Confidence | Lesson Viewed | Raw Score |
|---------|------------|---------------|-----------|
| true    | 4-5        | false         | 0.0 (recall mastery) |
| true    | 4-5        | true          | 0.2 (recognition) |
| true    | 1-2        | false         | 0.35 (lucky guess) |
| true    | 1-3        | any           | 0.3 (uncertain correct) |
| false   | 1-2        | any           | 0.6 (uncertain wrong) |
| false   | 3          | any           | 0.75 (somewhat confident wrong) |
| false   | 4-5        | any           | 0.95 (confident wrong - worst) |

**Final KGS**: `weightedScore = rawScore * questionWeight`
**Running average**: `newKGS = 0.4 * weightedScore + 0.6 * previousKGS`

### Files to Create

- `src/lib/kgs/calculateKGS.ts` - Pure functions for KGS calculation
- `src/lib/kgs/calculateKGS.test.ts` - Full test coverage

---

## Phase 3: LLM Operations

Add to `src/lib/openai/operations.ts`:

### Zone Generation
- Input: titleName
- Output: zones[] with name, description, suggestedAluCount

### ALU Scenario Generation
- Input: titleName, zoneName, zoneDescription, aluNum
- Output: name, scenario (300-500 words), learningObjectives[3-4]

### ALU Questions Generation
- Input: titleName, zoneName, aluName, scenario, losFormatted
- Output: questions[5] with text, options[4], correctOption, loWeights[]

---

## Phase 4: Quiz Composition

### Algorithm (`src/lib/quiz/composeQuiz.ts`)

1. Get 5 questions from current ALU (ordered by num)
2. Get 2 gap recovery questions:
   - From LOs with KGS > 0.5
   - From OTHER completed ALUs only
   - Order by highest gap score
3. Get 2 spaced repetition questions:
   - From LOs with KGS < 0.3 (mastered)
   - Not answered in 7+ days
   - From OTHER completed ALUs only
   - Order by oldest last_answered

---

## Phase 5: API Routes

### `src/trpc/zones.ts`
- `byTitle` - List zones for a title with ALU counts
- `detail` - Zone info with ALUs and completion status

### `src/trpc/alu.ts`
- `getQuiz` - ALU scenario + composed quiz (5+2+2)
- `submitAnswer` - Record answer, calculate KGS, log audit, queue feedback
- `markLessonViewed` - Track lesson view timestamp
- `getKGSHistory` - Audit trail for student transparency
- `getProgress` - Zones, ALUs, completion, KGS breakdown

### `src/trpc/admin.ts` (additions)
- `createZone`, `generateALU`, `regenerateALU`

---

## Phase 6: Worker Jobs

Add to `src/workers/jobTypes.ts`:
- `kgsCalculation` - Process KGS updates and audit logging
- `aluFeedback` - Generate feedback for ALU answers

Add handlers in `src/workers/llmQueueWorker.ts`

---

## Implementation Order

### Sprint 1: Foundation
1. Create migration files (11 files in postgres/)
2. Implement `calculateKGS.ts` with tests
3. Regenerate `types.d.ts` via kysely-codegen
4. Create KGS audit logging utilities

### Sprint 2: LLM Operations
1. Add zone generation operation
2. Add ALU scenario generation operation
3. Add ALU questions generation operation
4. Test via playground

### Sprint 3: API Layer
1. Create `zones.ts` router
2. Create `alu.ts` router
3. Add admin endpoints
4. Register routers in `router.ts`

### Sprint 4: Quiz Composition
1. Implement `composeQuiz.ts` with tests
2. Add quiz session tracking
3. Gap recovery + spaced repetition selection

### Sprint 5: Worker Jobs
1. Add job types and handlers
2. Test end-to-end flow

### Sprint 6+: UI (Phase 2)
- Admin: zones management, ALU editor
- Student: ALU quiz page, confidence selector, KGS visualization, audit log viewer

---

## Critical Files

### To Create
| File | Purpose |
|------|---------|
| `postgres/20260106_create_zones_table.sql` | Zones table |
| `postgres/20260106_create_alus_table.sql` | ALUs table |
| `postgres/20260106_create_alu_los_table.sql` | ALU learning objectives |
| `postgres/20260106_create_alu_questions_table.sql` | ALU questions |
| `postgres/20260106_create_question_lo_weights_table.sql` | Question-LO weights |
| `postgres/20260106_create_alu_sessions_table.sql` | Session tracking |
| `postgres/20260106_create_alu_answers_table.sql` | Answers with confidence |
| `postgres/20260106_create_kgs_tables.sql` | KGS + audit log |
| `postgres/20260106_create_quiz_tables.sql` | Quiz composition |
| `postgres/20260106_add_content_model_to_titles.sql` | Legacy/ALU flag |
| `src/lib/kgs/calculateKGS.ts` | KGS calculation |
| `src/lib/quiz/composeQuiz.ts` | Quiz composition |
| `src/trpc/alu.ts` | ALU API routes |
| `src/trpc/zones.ts` | Zones API routes |

### To Modify
| File | Changes |
|------|---------|
| `src/lib/db/types.d.ts` | Regenerate with new tables |
| `src/lib/openai/operations.ts` | Add ALU generation configs |
| `src/workers/jobTypes.ts` | Add KGS and ALU job types |
| `src/workers/llmQueueWorker.ts` | Add job handlers |
| `src/trpc/router.ts` | Register new routers |
| `src/trpc/admin.ts` | Add zone/ALU admin endpoints |

### Reference Files
- `postgres/01_schema.sql` - Schema patterns
- `src/lib/openai/operations.ts` - LLM operation patterns
- `src/trpc/los.ts` - Quiz/question API patterns
- `src/workers/llmQueueWorker.ts` - Job processing patterns

---

## Detailed Schema Definitions

### zones table
```sql
CREATE TABLE zones (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id INTEGER NOT NULL REFERENCES titles(id),
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(title_id, num),
  UNIQUE(title_id, slug)
);
CREATE INDEX zones_title_id_idx ON zones(title_id);
```

### alus table
```sql
CREATE TABLE alus (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  scenario TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(zone_id, num),
  UNIQUE(zone_id, slug)
);
CREATE INDEX alus_zone_id_idx ON alus(zone_id);
```

### alu_learning_objectives table
```sql
CREATE TABLE alu_learning_objectives (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id),
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE(alu_id, num)
);
CREATE INDEX alu_lo_alu_id_idx ON alu_learning_objectives(alu_id);
```

### alu_questions table
```sql
CREATE TABLE alu_questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id),
  num INTEGER NOT NULL CHECK (num BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_option INTEGER NOT NULL,
  UNIQUE(alu_id, num)
);
CREATE INDEX alu_questions_alu_id_idx ON alu_questions(alu_id);
```

### question_lo_weights table
```sql
CREATE TABLE question_lo_weights (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES alu_questions(id),
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id),
  weight DECIMAL(3,2) NOT NULL CHECK (weight > 0 AND weight <= 1),
  UNIQUE(question_id, lo_id)
);
CREATE INDEX question_lo_weights_question_id_idx ON question_lo_weights(question_id);
CREATE INDEX question_lo_weights_lo_id_idx ON question_lo_weights(lo_id);
```

### alu_sessions table
```sql
CREATE TABLE alu_sessions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  lesson_viewed_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ,
  UNIQUE(alu_id, user_id)
);
CREATE INDEX alu_sessions_user_id_idx ON alu_sessions(user_id);
CREATE INDEX alu_sessions_alu_id_idx ON alu_sessions(alu_id);
```

### alu_answers table
```sql
CREATE TABLE alu_answers (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES alu_sessions(id),
  question_id INTEGER NOT NULL REFERENCES alu_questions(id),
  selected_option INTEGER NOT NULL,
  is_correct BOOLEAN NOT NULL,
  confidence INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 5),
  answered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  feedback TEXT,
  is_complete BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(session_id, question_id)
);
CREATE INDEX alu_answers_session_id_idx ON alu_answers(session_id);
```

### knowledge_gap_scores table
```sql
CREATE TABLE knowledge_gap_scores (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id),
  score DECIMAL(5,4) NOT NULL,
  last_answered_at TIMESTAMPTZ NOT NULL,
  answer_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, lo_id)
);
CREATE INDEX kgs_user_id_idx ON knowledge_gap_scores(user_id);
CREATE INDEX kgs_lo_id_idx ON knowledge_gap_scores(lo_id);
CREATE INDEX kgs_score_idx ON knowledge_gap_scores(score DESC);
CREATE INDEX kgs_last_answered_idx ON knowledge_gap_scores(last_answered_at);
```

### kgs_audit_log table
```sql
CREATE TABLE kgs_audit_log (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id),
  answer_id INTEGER NOT NULL REFERENCES alu_answers(id),
  question_weight DECIMAL(3,2) NOT NULL,
  is_correct BOOLEAN NOT NULL,
  confidence INTEGER NOT NULL,
  lesson_viewed BOOLEAN NOT NULL,
  raw_score DECIMAL(5,4) NOT NULL,
  weighted_score DECIMAL(5,4) NOT NULL,
  previous_kgs DECIMAL(5,4),
  new_kgs DECIMAL(5,4) NOT NULL,
  calculation_details JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX kgs_audit_user_id_idx ON kgs_audit_log(user_id);
CREATE INDEX kgs_audit_lo_id_idx ON kgs_audit_log(lo_id);
CREATE INDEX kgs_audit_answer_id_idx ON kgs_audit_log(answer_id);
```

### quiz_sessions and quiz_questions tables
```sql
CREATE TABLE quiz_sessions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  alu_session_id INTEGER NOT NULL REFERENCES alu_sessions(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ
);

CREATE TABLE quiz_questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quiz_session_id INTEGER NOT NULL REFERENCES quiz_sessions(id),
  question_id INTEGER NOT NULL REFERENCES alu_questions(id),
  question_type TEXT NOT NULL CHECK (question_type IN ('alu', 'gap_recovery', 'spaced_repetition')),
  source_alu_id INTEGER NOT NULL REFERENCES alus(id),
  num INTEGER NOT NULL,
  UNIQUE(quiz_session_id, num)
);
CREATE INDEX quiz_questions_session_idx ON quiz_questions(quiz_session_id);
```

### Views
```sql
CREATE VIEW high_gap_los AS
SELECT
  kgs.user_id,
  kgs.lo_id,
  alo.alu_id,
  alo.name as lo_name,
  kgs.score,
  kgs.last_answered_at,
  kgs.answer_count
FROM knowledge_gap_scores kgs
JOIN alu_learning_objectives alo ON alo.id = kgs.lo_id
WHERE kgs.score > 0.5
ORDER BY kgs.score DESC;

CREATE VIEW mastered_stale_los AS
SELECT
  kgs.user_id,
  kgs.lo_id,
  alo.alu_id,
  alo.name as lo_name,
  kgs.score,
  kgs.last_answered_at,
  kgs.answer_count
FROM knowledge_gap_scores kgs
JOIN alu_learning_objectives alo ON alo.id = kgs.lo_id
WHERE kgs.score < 0.3
  AND kgs.last_answered_at < NOW() - INTERVAL '7 days'
ORDER BY kgs.last_answered_at ASC;
```

---

## KGS Calculation TypeScript

```typescript
// src/lib/kgs/calculateKGS.ts

export interface KGSInput {
  isCorrect: boolean;
  confidence: number;  // 1-5
  lessonViewed: boolean;
  questionWeight: number;  // 0-1
  previousKGS: number | null;
}

export interface KGSResult {
  rawScore: number;
  weightedScore: number;
  newKGS: number;
  calculationDetails: {
    formula: string;
    inputs: KGSInput;
    intermediateValues: Record<string, number>;
  };
}

export function calculateRawKGS(
  isCorrect: boolean,
  confidence: number,
  lessonViewed: boolean
): number {
  if (isCorrect) {
    if (confidence >= 4 && !lessonViewed) return 0.0;   // True recall
    if (confidence >= 4 && lessonViewed) return 0.2;    // Recognition
    if (confidence <= 2 && !lessonViewed) return 0.35;  // Lucky guess
    return 0.3;  // Uncertain but correct
  } else {
    if (confidence >= 4) return 0.95;   // Confident and wrong - worst
    if (confidence === 3) return 0.75;  // Somewhat confident and wrong
    return 0.6;  // Uncertain and wrong
  }
}

export function calculateKGS(input: KGSInput): KGSResult {
  const rawScore = calculateRawKGS(input.isCorrect, input.confidence, input.lessonViewed);
  const weightedScore = rawScore * input.questionWeight;

  let newKGS: number;
  if (input.previousKGS === null) {
    newKGS = weightedScore;
  } else {
    const alpha = 0.4;  // Weight given to new score
    newKGS = alpha * weightedScore + (1 - alpha) * input.previousKGS;
  }

  return {
    rawScore,
    weightedScore,
    newKGS,
    calculationDetails: {
      formula: input.previousKGS === null
        ? 'newKGS = weightedScore'
        : 'newKGS = 0.4 * weightedScore + 0.6 * previousKGS',
      inputs: input,
      intermediateValues: {
        rawScore,
        weightedScore,
        alpha: 0.4,
      },
    },
  };
}
```

---

## Quiz Composition TypeScript

```typescript
// src/lib/quiz/composeQuiz.ts

export interface QuizComposition {
  aluQuestions: Array<{questionId: number; type: 'alu'}>;
  gapRecoveryQuestions: Array<{questionId: number; type: 'gap_recovery'; sourceAluId: number}>;
  spacedRepetitionQuestions: Array<{questionId: number; type: 'spaced_repetition'; sourceAluId: number}>;
}

export async function composeQuiz(
  userId: string,
  currentAluId: number,
  db: Kysely<DB>
): Promise<QuizComposition> {
  // 1. Get 5 questions from current ALU
  const aluQuestions = await db
    .selectFrom('alu_questions')
    .where('alu_id', '=', currentAluId)
    .orderBy('num')
    .select(['id'])
    .execute();

  // 2. Get 2 gap recovery questions from OTHER completed ALUs
  const gapRecoveryQuestions = await db
    .selectFrom('knowledge_gap_scores as kgs')
    .innerJoin('alu_learning_objectives as alo', 'kgs.lo_id', 'alo.id')
    .innerJoin('question_lo_weights as qlw', 'qlw.lo_id', 'alo.id')
    .innerJoin('alu_questions as q', 'q.id', 'qlw.question_id')
    .innerJoin('alu_sessions as sess', (join) =>
      join.onRef('sess.alu_id', '=', 'alo.alu_id')
          .on('sess.user_id', '=', userId)
          .on('sess.completed_at', 'is not', null)
    )
    .where('kgs.user_id', '=', userId)
    .where('kgs.score', '>', 0.5)
    .where('alo.alu_id', '!=', currentAluId)
    .orderBy('kgs.score', 'desc')
    .limit(2)
    .select(['q.id', 'alo.alu_id as sourceAluId'])
    .execute();

  // 3. Get 2 spaced repetition questions
  const spacedQuestions = await db
    .selectFrom('knowledge_gap_scores as kgs')
    .innerJoin('alu_learning_objectives as alo', 'kgs.lo_id', 'alo.id')
    .innerJoin('question_lo_weights as qlw', 'qlw.lo_id', 'alo.id')
    .innerJoin('alu_questions as q', 'q.id', 'qlw.question_id')
    .innerJoin('alu_sessions as sess', (join) =>
      join.onRef('sess.alu_id', '=', 'alo.alu_id')
          .on('sess.user_id', '=', userId)
          .on('sess.completed_at', 'is not', null)
    )
    .where('kgs.user_id', '=', userId)
    .where('kgs.score', '<', 0.3)
    .where('kgs.last_answered_at', '<', sql`NOW() - INTERVAL '7 days'`)
    .where('alo.alu_id', '!=', currentAluId)
    .orderBy('kgs.last_answered_at', 'asc')
    .limit(2)
    .select(['q.id', 'alo.alu_id as sourceAluId'])
    .execute();

  return {
    aluQuestions: aluQuestions.map(q => ({ questionId: q.id, type: 'alu' as const })),
    gapRecoveryQuestions: gapRecoveryQuestions.map(q => ({
      questionId: q.id,
      type: 'gap_recovery' as const,
      sourceAluId: q.sourceAluId
    })),
    spacedRepetitionQuestions: spacedQuestions.map(q => ({
      questionId: q.id,
      type: 'spaced_repetition' as const,
      sourceAluId: q.sourceAluId
    })),
  };
}
```
