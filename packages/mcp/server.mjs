#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLloomServer } from "./dist/index.js";

const server = createLloomServer();
await server.connect(new StdioServerTransport());
