import { createFileRoute } from "@tanstack/react-router";
import { auth } from "../../../lib/auth";
import db from "../../../lib/db/db";

async function handler({
	request,
	params,
}: {
	request: Request;
	params: { chapterId: string };
}) {
	if (request.method !== "GET") {
		return new Response("Method not allowed", { status: 405 });
	}

	const chapterId = Number.parseInt(params.chapterId, 10);
	if (Number.isNaN(chapterId) || chapterId === 0) {
		return new Response("Invalid chapterId", { status: 400 });
	}

	// Authenticate the request
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session) {
		return new Response("Unauthorized", { status: 401 });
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

			// Poll for chapter review evaluation
			const pollInterval = setInterval(async () => {
				if (isConnectionClosed) {
					clearInterval(pollInterval);
					return;
				}

				try {
					// Check for unfinished chapter review evaluation (loId is null for chapter reviews)
					const review = await db
						.selectFrom("evaluations as e")
						.where("e.chapterId", "=", chapterId)
						.where("e.loId", "is", null)
						.where("e.userId", "=", session.user.id)
						.where("e.completedAt", "is", null)
						.select(["e.id", "e.knowledgeGap"])
						.executeTakeFirst();

					if (review) {
						// Chapter review is ready
						sendEvent({
							type: "ready",
							knowledgeGap: review.knowledgeGap ?? "",
							isComplete: true,
						});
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
			}, 1000); // Poll every second

			// Check initial state
			const initialReview = await db
				.selectFrom("evaluations as e")
				.where("e.chapterId", "=", chapterId)
				.where("e.loId", "is", null)
				.where("e.userId", "=", session.user.id)
				.where("e.completedAt", "is", null)
				.select(["e.id", "e.knowledgeGap"])
				.executeTakeFirst();

			if (initialReview) {
				// Already ready
				sendEvent({
					type: "ready",
					knowledgeGap: initialReview.knowledgeGap ?? "",
					isComplete: true,
				});
				clearInterval(pollInterval);
				controller.close();
			} else {
				// Send processing status
				sendEvent({ type: "processing" });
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

export const Route = createFileRoute("/api/sse/chapter-review/$chapterId")({
	server: {
		handlers: {
			GET: handler,
		},
	},
});
