import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../../lib/auth";
import db from "../../../lib/db/db";

async function handler({
	request,
	params,
}: {
	request: Request;
	params: { evalId: string };
}) {
	if (request.method !== "GET") {
		return new Response("Method not allowed", { status: 405 });
	}

	const evalId = Number.parseInt(params.evalId, 10);
	if (Number.isNaN(evalId)) {
		return new Response("Invalid evalId", { status: 400 });
	}

	// Authenticate the request
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) {
		return new Response("Unauthorized", { status: 401 });
	}

	// Verify the user owns this evaluation
	const evaluation = await db
		.selectFrom("evaluations")
		.select(["userId"])
		.where("id", "=", evalId)
		.executeTakeFirst();

	if (!evaluation || evaluation.userId !== session.user.id) {
		return new Response("Forbidden", { status: 403 });
	}

	const encoder = new TextEncoder();
	let isConnectionClosed = false;

	const stream = new ReadableStream({
		async start(controller) {
			const sendEvent = (data: unknown) => {
				if (isConnectionClosed) return;
				try {
					controller.enqueue(
						encoder.encode(`data: ${JSON.stringify(data)}\n\n`),
					);
				} catch {
					isConnectionClosed = true;
				}
			};

			// Track last sent state for each answer to detect changes
			const lastSentFeedback = new Map<number, string | null>();
			const lastSentComplete = new Map<number, boolean>();

			// Poll for updates
			const pollInterval = setInterval(async () => {
				if (isConnectionClosed) {
					clearInterval(pollInterval);
					return;
				}

				try {
					const answers = await db
						.selectFrom("answers as a")
						.innerJoin("questions as q", "a.questionId", "q.id")
						.where("q.evalId", "=", evalId)
						.where("a.isCorrect", "=", false)
						.select([
							"a.id as answerId",
							"q.id as questionId",
							"a.isComplete",
							"a.isCorrect",
							"a.feedback",
							"a.selectedOption",
							"q.options",
						])
						.execute();

					// Send updates for answers that have changed
					for (const answer of answers) {
						const prevFeedback = lastSentFeedback.get(answer.answerId);
						const prevComplete = lastSentComplete.get(answer.answerId);
						const feedbackChanged = answer.feedback !== prevFeedback;
						const completeChanged = answer.isComplete !== prevComplete;

						if (feedbackChanged || completeChanged) {
							lastSentFeedback.set(answer.answerId, answer.feedback);
							lastSentComplete.set(answer.answerId, answer.isComplete ?? false);
							sendEvent({
								type: "feedback",
								answerId: answer.answerId,
								questionId: answer.questionId,
								isComplete: answer.isComplete ?? false,
								isCorrect: answer.isCorrect,
								feedback: answer.feedback,
								answerText: answer.options?.[answer.selectedOption ?? 0] ?? "",
							});
						}
					}

					// Check if all answers are complete
					const allComplete =
						answers.length > 0 && answers.every((a) => a.isComplete);

					if (allComplete) {
						sendEvent({ type: "done" });
						clearInterval(pollInterval);
						controller.close();
					}
				} catch (error) {
					console.error("SSE polling error:", error);
					clearInterval(pollInterval);
					if (!isConnectionClosed) {
						controller.close();
					}
				}
			}, 200); // Poll every 200ms for smoother streaming

			// Send initial state
			const initialAnswers = await db
				.selectFrom("answers as a")
				.innerJoin("questions as q", "a.questionId", "q.id")
				.where("q.evalId", "=", evalId)
				.where("a.isCorrect", "=", false)
				.select([
					"a.id as answerId",
					"q.id as questionId",
					"a.isComplete",
					"a.isCorrect",
					"a.feedback",
					"a.selectedOption",
					"q.options",
				])
				.execute();

			for (const answer of initialAnswers) {
				// Track initial state
				lastSentFeedback.set(answer.answerId, answer.feedback);
				lastSentComplete.set(answer.answerId, answer.isComplete ?? false);
				sendEvent({
					type: "feedback",
					answerId: answer.answerId,
					questionId: answer.questionId,
					isComplete: answer.isComplete ?? false,
					isCorrect: answer.isCorrect,
					feedback: answer.feedback,
					answerText: answer.options?.[answer.selectedOption ?? 0] ?? "",
				});
			}

			// Check if already complete
			if (
				initialAnswers.length > 0 &&
				initialAnswers.every((a) => a.isComplete)
			) {
				sendEvent({ type: "done" });
				clearInterval(pollInterval);
				controller.close();
			}
		},
		cancel() {
			isConnectionClosed = true;
		},
	});

	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
			Connection: "keep-alive",
		},
	});
}

export const Route = createFileRoute("/api/sse/feedback/$evalId")({
	server: {
		handlers: {
			GET: handler,
		},
	},
});
