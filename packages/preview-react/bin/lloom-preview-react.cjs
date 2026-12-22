#!/usr/bin/env node
const { serveWebRunner } = require("@lonyi/lloom-preview-web");
serveWebRunner("react").catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
