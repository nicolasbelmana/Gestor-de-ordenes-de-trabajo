import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.routes.js";
import { workOrderRouter } from "./routes/workOrder.routes.js";
import { approvalRouter } from "./routes/approval.routes.js";
import { userRouter } from "./routes/user.routes.js";
import { collaborationRouter } from "./routes/collaboration.routes.js";
import { notificationRouter } from "./routes/notification.routes.js";
import { env } from "./config/env.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";

export const app = express();

app.use(cors({
  origin: (origin, callback) => {
    const isLocalOrigin = origin === "http://localhost"
      || /^http:\/\/localhost(:\d+)?$/.test(origin ?? "")
      || /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin ?? "");
    const isPrivateNetworkOrigin = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin ?? "");

    if (!origin || (env.NODE_ENV !== "production" && (isLocalOrigin || isPrivateNetworkOrigin))) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin no permitido"));
  },
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/work-orders", workOrderRouter);
app.use("/api/approvals", approvalRouter);
app.use("/api/users", userRouter);
app.use("/api/work-orders", collaborationRouter);
app.use("/api/notifications", notificationRouter);
app.use(errorMiddleware);
