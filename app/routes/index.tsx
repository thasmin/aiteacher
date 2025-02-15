import { Database } from "bun:sqlite";
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/start'
import { getCookie } from '@tanstack/start/server';
import { z } from "zod";
import Layout from "../components/Layout";
import { getUser } from "../lib/utils";
import LoList from "../components/loList";

const loadUser = createServerFn({
  method: 'GET',
}).handler(() => {
  return getUser(getCookie("aitSession") ?? null)
})

interface TitleData {
  titleId: number;
  titleName: string;
  author: string;
  chapterId: number;
  chapterNum: number;
  chapterName: string;
}

const loadTitle = createServerFn({ method: "GET" })
  .validator((chapterId: number) => chapterId)
  .handler(async (ctx) => {
    const db = new Database("data/aiteacher.db", { strict: true });
    db.exec("PRAGMA journal_mode = WAL;");
    const titleData = db
      .query<TitleData, { chapterId: number }>(
        "SELECT t.rowid, t.name titleName, author, c.rowid chapterId FROM titles t JOIN chapters c ON c.titleId = t.rowid WHERE c.rowid = :chapterId"
      )
      .get({ chapterId: ctx.data });
    if (!titleData)
      console.error("No title data found");
    return titleData;
  });

interface IndexData {
  loId: number;
  loName: string;
  loDescription: string;
  questionId: number | null;
  answerId: number | null;
  score: number | null;
}

const loadLOsArgs = z.object({
  chapterId: z.number(),
  userId: z.number().optional(),
});

const loadLOs = createServerFn({ method: 'GET' })
  .validator((data: unknown) => loadLOsArgs.parse(data))
  .handler(async (ctx) => {
    if (!ctx.data?.userId) return [];
    const db = new Database("data/aiteacher.db", { strict: true });
    db.exec("PRAGMA journal_mode = WAL;");
    let data: IndexData[] = [];
    data = db
      .query<IndexData, { chapterId: number; userId: number }>(
        `WITH scores AS (
    SELECT a.rowid answerId, questionId, loId, score FROM answers a JOIN questions q ON a.questionId = q.rowid
    GROUP BY a.questionId ORDER BY a.rowid DESC
  )
  SELECT lo.rowid loId, lo.name loName, lo.description loDescription, scores.questionId, scores.answerId, scores.score
    FROM chapters c
    JOIN learningObjectives lo on lo.chapterId = c.rowid
    LEFT JOIN scores ON scores.loId = lo.rowid
    WHERE chapterId = :chapterId AND lo.userId = :userId
    ORDER BY lo.rowid`,
      )
      .all({ chapterId: ctx.data.chapterId, userId: ctx.data.userId });
    return data.map((d) => ({
      rowid: d.loId,
      chapterId: ctx.data.chapterId,
      name: d.loName,
      description: d.loDescription,
      answerId: d.answerId,
      score: d.score,
    }));
  });

const loader = async () => {
  const chapterId = 1;
  const user = await loadUser();
  if (!user) throw redirect({ href: "/login" });
  return {
    count: await getCount(),
    user,
    title: await loadTitle({ data: chapterId }),
    los: await loadLOs({ data: { chapterId, userId: user?.rowid } }),
  };
}

const filePath = 'count.txt'

async function readCount() {
  return Number.parseInt(
    await Bun.file(filePath).exists() ? await Bun.file(filePath).text() : '0',
  )
}

const getCount = createServerFn({
  method: 'GET',
}).handler(() => {
  return readCount()
})

const updateCount = createServerFn({ method: 'POST' })
  .validator((d: number) => d)
  .handler(async ({ data }) => {
    const count = await readCount()
    await Bun.file(filePath).write(String(count + data))
  })

export const Route = createFileRoute("/")({
  component: Home,
  loader,
})

function Home() {
  const state = Route.useLoaderData();

  return (
    <Layout user={state.user}>
      <h1>{state.title?.titleName} by {state.title?.author}</h1>
      <h2>
        Learning Objectives for Chapter {state.title?.chapterNum}: {
          state.title?.chapterName
        }
      </h2>
      {state.title?.chapterId && (
        <LoList chapterId={state.title?.chapterId} los={state.los} />
      )}
    </Layout>
  )
}