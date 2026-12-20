import { defineSchedule, registerWorkflows, weekly } from "@lovable.dev/workflows-sdk";
import { instagramTokenRefresh } from "./instagram-token-refresh";

const weeklyRefresh = defineSchedule({
  id: "instagram-token-refresh-weekly",
  workflow: instagramTokenRefresh,
  cadence: weekly({ on: ["mon"], at: [4] }),
  timeZone: "Europe/Madrid",
  input: {},
  overlapPolicy: "skip",
});

export default registerWorkflows({ workflows: [instagramTokenRefresh], triggers: [weeklyRefresh] });
