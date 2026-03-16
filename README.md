# Unofficial Horoshop MCP Server

An unofficial MCP server for connecting AI tools and agents to the Horoshop API over stdio.

This project is not affiliated with, endorsed by, or maintained by Horoshop. It is a community-built integration layer that wraps the Horoshop API in a Model Context Protocol server so LLM clients can work with store data and operations through MCP tools.

It is intended as a practical starting point for:

- reading orders and products from a Horoshop store
- updating order state from MCP-compatible clients
- exposing additional Horoshop API methods through a generic tool
- extending the integration for store-specific workflows

## Features

- Authenticates against Horoshop with either a pre-issued token or login/password
- Exposes generic API access for unsupported endpoints
- Includes common tools for orders, products, and order statuses

## Environment

Copy `.env.example` to `.env` and set:

- `HOROSHOP_BASE_URL`: store base URL, for example `https://example.com`
- `HOROSHOP_LOGIN`: API login created in the Horoshop admin
- `HOROSHOP_PASSWORD`: API password created in the Horoshop admin
- `HOROSHOP_TOKEN`: optional static token if you already have one

## Install

```bash
npm install
```

## Run

```bash
npm run build
npm start
```

For development:

```bash
npm run dev
```

## MCP config example

```json
{
  "mcpServers": {
    "horoshop": {
      "command": "node",
      "args": [
        "D:/usr/www/mcp-dev/horoshop/dist/index.js"
      ],
      "env": {
        "HOROSHOP_BASE_URL": "https://your-store.example.com",
        "HOROSHOP_LOGIN": "api-login",
        "HOROSHOP_PASSWORD": "api-password"
      }
    }
  }
}
```

## Tools

- `horoshop_auth`: verifies authentication and returns token metadata
- `horoshop_list_orders`: returns a filtered order list
- `horoshop_get_order`: returns one order by id
- `horoshop_list_products`: returns a filtered product list
- `horoshop_get_product`: returns one product by id
- `horoshop_update_order_status`: updates the status for an order
- `horoshop_call_api`: raw access to any Horoshop API function

## Status

This is an unofficial integration. The current server ships with a small, practical set of tools and a raw API passthrough so you can validate your store’s exact Horoshop API behavior before expanding the wrapper.

## Notes

This server assumes the Horoshop API endpoint pattern `https://<domain>/api/<function>/`.
If your store uses different function names than the defaults here, use `horoshop_call_api` first and then extend `src/index.ts`.
