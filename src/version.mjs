// Single source for declared protocol/version. MCP_PROTOCOL_VERSION is the
// newest revision the installed SDK actually negotiates on initialize
// (verified live: requesting 2026-07-28 negotiates down to 2025-11-25);
// healthz/api/status must never declare more than initialize delivers.
// SERVER_VERSION mirrors server.json (registry) and package.json;
// tests/version-alignment.test.mjs fails on any drift between them.
export const MCP_PROTOCOL_VERSION='2025-11-25';
export const SERVER_VERSION='0.2.0';
