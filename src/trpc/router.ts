import { adminRouter } from "./admin";
import { analyticsRouter } from "./analytics";
import { billingRouter } from "./billing";
import { chaptersRouter } from "./chapters";
import { feedbackRouter } from "./feedback";
import { goalsRouter } from "./goals";
import { createTRPCRouter } from "./init";
import { losRouter } from "./los";
import { sessionRouter } from "./session";
import { titlesRouter } from "./titles";

export const trpcRouter = createTRPCRouter({
	admin: adminRouter,
	analytics: analyticsRouter,
	billing: billingRouter,
	chapters: chaptersRouter,
	feedback: feedbackRouter,
	goals: goalsRouter,
	los: losRouter,
	session: sessionRouter,
	titles: titlesRouter,
});
export type TRPCRouter = typeof trpcRouter;
