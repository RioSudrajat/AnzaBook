import { Router } from "express";
import { noStore } from "../middleware/no-store";
import { adminRouter } from "./admin.routes";
import { booksRouter } from "./books.routes";
import { creatorRouter } from "./creator.routes";
import { economicsRouter } from "./economics.routes";
import { eventsRouter } from "./events.routes";
import { healthRouter } from "./health.routes";
import { mediaRouter } from "./media.routes";
import { membershipRouter } from "./membership.routes";
import { partnerFinanceRouter } from "./partner-finance.routes";
import { publisherRouter } from "./publisher.routes";
import { readingRouter } from "./reading.routes";
import { shelvesRouter } from "./shelves.routes";
import { socialRouter } from "./social.routes";
import { spotsRouter } from "./spots.routes";
import { telemetryRouter } from "./telemetry.routes";

// Mounted at /api. Add a router per resource and register it here.
export const apiRouter = Router();

apiRouter.use(noStore);
apiRouter.use("/health", healthRouter);
apiRouter.use("/telemetry", telemetryRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/books", booksRouter);
apiRouter.use("/economics", economicsRouter);
apiRouter.use("/events", eventsRouter);
apiRouter.use("/membership", membershipRouter);
apiRouter.use("/partner-finance", partnerFinanceRouter);
apiRouter.use("/reading", readingRouter);
apiRouter.use("/reading-sessions", readingRouter);
apiRouter.use("/shelves", shelvesRouter);
apiRouter.use("/publisher", publisherRouter);
apiRouter.use("/social", socialRouter);
apiRouter.use("/spots", spotsRouter);
apiRouter.use("/creator", creatorRouter);
apiRouter.use("/media", mediaRouter);
