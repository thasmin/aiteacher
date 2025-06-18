import { adminRouter } from "./admin";
import { billingRouter } from "./billing";
import { chaptersRouter } from "./chapters";
import { createTRPCRouter } from "./init";
import { losRouter } from "./los";
import { sessionRouter } from "./session";
import { titlesRouter } from "./titles";

export const trpcRouter = createTRPCRouter({
	admin: adminRouter,
	billing: billingRouter,
	chapters: chaptersRouter,
	los: losRouter,
	session: sessionRouter,
	titles: titlesRouter,
});
export type TRPCRouter = typeof trpcRouter;
