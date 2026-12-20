import { createFileRoute } from "@tanstack/react-router";
import { createStepsHandler } from "@lovable.dev/workflows-sdk";
import workflows from "@/lib/workflows/index";

export const Route = createFileRoute("/api/workflows/$workflowId/steps")({
  server: {
    handlers: {
      POST: createStepsHandler(workflows, { workflowIdParam: "workflowId" }),
    },
  },
});
