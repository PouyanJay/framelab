// The public build has a fingerprint for each private app, never its ID.
// This pins a browser destination only. The MCP caller still has to own the draft.
export const handoffPins = Object.freeze({
  'https://studio.framelab.pouyan.ai': 'd419e83d911a5d03e2c52f242c6999e658f97f7f23f73d09cfe1c2f2c959a290',
  'https://mcp.framelab.pouyan.ai': '3ff01911f0a1add35f73ff778b7de7eb379da9f937966a613156057c92e125f9',
})
