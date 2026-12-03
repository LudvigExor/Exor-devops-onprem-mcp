import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { maybeSyncAutoReviewHook, parseCliArgs, runAutoReviewTrigger } from "./cli/autoReview.js";
import { runSetupCommand } from "./cli/setup.js";
import { SERVER_NAME } from "./config/index.js";
import { tools } from "./tools/definitions.js";
import { handleToolCall } from "./tools/handlers.js";
import { truncate } from "./utils/text.js";

async function main() {
  await maybeSyncAutoReviewHook().catch((error) => {
    console.error(`Kunde inte synkronisera auto review-hook: ${truncate(String(error))}`);
  });

  const server = new Server(
    {
      name: SERVER_NAME,
      version: "0.2.0",
    },
    {
      capabilities: {
        tools: {},
      },
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    return handleToolCall(request.params.name, args);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function entrypoint() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "auto-review-trigger") {
    await runAutoReviewTrigger(rest);
    return;
  }

  if (command === "setup") {
    await runSetupCommand(parseCliArgs(rest));
    return;
  }

  await main();
}

entrypoint().catch((error) => {
  console.error(error);
  process.exit(1);
});
