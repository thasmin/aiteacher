import { adminRouter } from "./admin";
import { aluRouter } from "./alu";
import { analyticsRouter } from "./analytics";
import { billingRouter } from "./billing";
import { feedbackRouter } from "./feedback";
import { goalsRouter } from "./goals";
import { createTRPCRouter } from "./init";
import { sessionRouter } from "./session";
import { titlesRouter } from "./titles";
import { zonesRouter } from "./zones";

export const trpcRouter = createTRPCRouter({
	admin: adminRouter,
	alu: aluRouter,
	analytics: analyticsRouter,
	billing: billingRouter,
	feedback: feedbackRouter,
	goals: goalsRouter,
	session: sessionRouter,
	titles: titlesRouter,
	zones: zonesRouter,
});
export type TRPCRouter = typeof trpcRouter;
