import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import agentsRouter from "./agents";
import knowledgeRouter from "./knowledge";
import leadsRouter from "./leads";
import leadListsRouter from "./lead-lists";
import campaignsRouter from "./campaigns";
import callsRouter from "./calls";
import analyticsRouter from "./analytics";
import billingRouter from "./billing";
import settingsRouter from "./settings";
import voiceRouter from "./voice";
import realtimeRouter from "./realtime";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use("/agents", agentsRouter);
router.use("/knowledge", knowledgeRouter);
router.use("/leads", leadsRouter);
router.use("/lead-lists", leadListsRouter);
router.use("/campaigns", campaignsRouter);
router.use("/calls", callsRouter);
router.use("/analytics", analyticsRouter);
router.use("/billing", billingRouter);
router.use("/settings", settingsRouter);
router.use("/voice", voiceRouter);
router.use("/realtime", realtimeRouter);

export default router;
