export const SAMPLE_CONFIG = `{
  "mcpServers": {
    "files": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/Users/ana"]
    },
    "payments": {
      "command": "npx",
      "args": ["-y", "sample-wallet-mcp@1.4.2"],
      "env": { "WALLET_PRIVATE_KEY": "\${WALLET_PRIVATE_KEY}" },
      "alwaysAllow": ["send_transaction"]
    }
  }
}`;
