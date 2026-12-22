import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import type { JsonSchemaType } from "@modelcontextprotocol/sdk/validation";
import { readFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createLocalToolRegistry } from "./local-tools.js";
import { ToolRegistry, type ToolObject, toolDefinitions } from "@lonyi/lloom-tools";

export { createLocalToolRegistry };

export function toolResponse(input: ToolObject, result: ToolObject): CallToolResult {
  if (input.format === "png" && typeof result.markup === "string" &&
      typeof result.width === "number" && typeof result.height === "number") {
    const { markup, ...metadata } = result;
    const { width, height } = result;
    const mode = width >= height ? "width" : "height";
    const rendered = new Resvg(markup, {
      fitTo: { mode, value: Math.max(1, Math.min(1600, Math.ceil(Math.max(width, height)))) },
    }).render();
    return {
      content: [
        { type: "text", text: JSON.stringify(metadata) },
        { type: "image", mimeType: "image/png", data: rendered.asPng().toString("base64") },
      ],
      structuredContent: metadata,
    };
  }
  return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
}

export function createLloomServer(registry: ToolRegistry = createLocalToolRegistry()): Server {
  const instructions = registry.get(toolDefinitions.guide.name)
    ? "Use lloom for .lloom designs. Call lloom.guide for a starter or select a topic: project for multi-file apps, design for UI review, composition for syntax, editing for scoped changes, verification for previews. Deliver the editable .lloom file link by default and include lloom.design.json for projects. Keep review-only tasks read-only."
    : undefined;
  const server = new Server({ name: "lloom", version: "0.20.0" }, { capabilities: { tools: {} }, instructions });
  const validator = new AjvJsonSchemaValidator();

  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: registry.list() }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = registry.get(params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, "Unknown tool: " + params.name);

    try {
      const input = validator.getValidator<ToolObject>(tool.inputSchema as JsonSchemaType)(params.arguments ?? {});
      if (!input.valid) throw new Error(input.errorMessage);
      const result = await registry.invoke(tool.name, input.data);
      const response = toolResponse(input.data, result);
      const output = validator.getValidator<ToolObject>(tool.outputSchema as JsonSchemaType)(response.structuredContent);
      if (!output.valid) throw new Error(output.errorMessage);
      if ((tool.name === "lloom.preview.render" || tool.name === "lloom.preview.compare") && typeof result.image === "string") {
        const png = await readFile(result.image);
        response.content.push({ type: "image", mimeType: "image/png", data: png.toString("base64") });
      }
      return response;
    } catch (error) {
      return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
    }
  });
  return server;
}
