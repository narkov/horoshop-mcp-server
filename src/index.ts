import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };

class HoroshopApiError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = "HoroshopApiError";
  }
}

class HoroshopClient {
  private readonly baseUrl: string;
  private readonly login?: string;
  private readonly password?: string;
  private token?: string;

  constructor() {
    this.baseUrl = this.normalizeBaseUrl(
      process.env.HOROSHOP_BASE_URL ?? "",
    );
    this.login = process.env.HOROSHOP_LOGIN;
    this.password = process.env.HOROSHOP_PASSWORD;
    this.token = process.env.HOROSHOP_TOKEN;

    if (!this.baseUrl) {
      throw new Error("HOROSHOP_BASE_URL is required");
    }
  }

  async authenticate(force = false): Promise<string> {
    if (this.token && !force) {
      return this.token;
    }

    if (!this.login || !this.password) {
      throw new Error(
        "Set HOROSHOP_TOKEN or both HOROSHOP_LOGIN and HOROSHOP_PASSWORD",
      );
    }

    const payload = await this.request("auth", {
      login: this.login,
      password: this.password,
    }, false);

    const token =
      this.readNestedString(payload, ["response", "token"]) ??
      this.readNestedString(payload, ["token"]);

    if (!token) {
      throw new HoroshopApiError("Horoshop auth did not return a token", payload);
    }

    this.token = token;
    return token;
  }

  async call(functionName: string, params: Record<string, Json> = {}): Promise<Json> {
    return this.request(functionName, params, true);
  }

  private async request(
    functionName: string,
    params: Record<string, Json>,
    includeToken: boolean,
  ): Promise<Json> {
    const url = `${this.baseUrl}/api/${functionName.replace(/^\/+|\/+$/g, "")}/`;
    const body: Record<string, Json> = { ...params };

    if (includeToken) {
      body.token = await this.authenticate();
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
    });

    const text = await response.text();
    const data = text ? this.tryParseJson(text) : null;

    if (!response.ok) {
      throw new HoroshopApiError(
        `Horoshop API request failed with HTTP ${response.status}`,
        data ?? text,
      );
    }

    if (this.looksLikeAuthFailure(data) && includeToken) {
      await this.authenticate(true);
      return this.request(functionName, params, true);
    }

    if (this.looksLikeApiError(data)) {
      throw new HoroshopApiError("Horoshop API returned an error", data);
    }

    return data;
  }

  private looksLikeAuthFailure(data: Json): boolean {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return false;
    }

    const candidate = JSON.stringify(data).toLowerCase();
    return candidate.includes("invalid token") || candidate.includes("token expired");
  }

  private looksLikeApiError(data: Json): boolean {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return false;
    }

    const value = data as Record<string, Json>;
    return Boolean(value.error || value.errors || value.success === false);
  }

  private readNestedString(source: Json, path: string[]): string | undefined {
    let current: Json = source;

    for (const key of path) {
      if (!current || typeof current !== "object" || Array.isArray(current)) {
        return undefined;
      }
      current = (current as Record<string, Json>)[key];
    }

    return typeof current === "string" ? current : undefined;
  }

  private normalizeBaseUrl(value: string): string {
    return value.replace(/\/+$/g, "");
  }

  private tryParseJson(value: string): Json {
    try {
      return JSON.parse(value) as Json;
    } catch {
      return value;
    }
  }
}

const server = new McpServer({
  name: "horoshop-mcp-server",
  version: "0.1.0",
});

const client = new HoroshopClient();

function jsonResponse(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function normalizeRecord(
  value: Record<string, Json> | undefined,
): Record<string, Json> {
  return value ?? {};
}

server.registerTool(
  "horoshop_auth",
  {
    title: "Verify Horoshop authentication",
    description: "Authenticates with Horoshop and returns token metadata.",
    inputSchema: {
      force_refresh: z.boolean().optional(),
    },
  },
  async ({ force_refresh }) => {
    const token = await client.authenticate(force_refresh ?? false);
    return jsonResponse({
      authenticated: true,
      token_preview: `${token.slice(0, 4)}...${token.slice(-4)}`,
    });
  },
);

server.registerTool(
  "horoshop_list_orders",
  {
    title: "List orders",
    description: "Returns orders using the Horoshop orders/export endpoint.",
    inputSchema: {
      filters: z.record(z.any()).optional(),
    },
  },
  async ({ filters }) => {
    const data = await client.call("orders/export", normalizeRecord(filters));
    return jsonResponse(data);
  },
);

server.registerTool(
  "horoshop_get_order",
  {
    title: "Get order",
    description: "Returns a single order by id using the Horoshop API.",
    inputSchema: {
      order_id: z.union([z.number(), z.string()]),
    },
  },
  async ({ order_id }) => {
    const data = await client.call("orders/get", { id: order_id });
    return jsonResponse(data);
  },
);

server.registerTool(
  "horoshop_list_products",
  {
    title: "List products",
    description: "Returns products using the Horoshop catalog/export endpoint.",
    inputSchema: {
      filters: z.record(z.any()).optional(),
    },
  },
  async ({ filters }) => {
    const data = await client.call("catalog/export", normalizeRecord(filters));
    return jsonResponse(data);
  },
);

server.registerTool(
  "horoshop_get_product",
  {
    title: "Get product",
    description: "Returns a product by id using the Horoshop API.",
    inputSchema: {
      product_id: z.union([z.number(), z.string()]),
    },
  },
  async ({ product_id }) => {
    const data = await client.call("catalog/get", { id: product_id });
    return jsonResponse(data);
  },
);

server.registerTool(
  "horoshop_update_order_status",
  {
    title: "Update order status",
    description: "Updates an order status using the Horoshop API.",
    inputSchema: {
      order_id: z.union([z.number(), z.string()]),
      status_id: z.union([z.number(), z.string()]),
    },
  },
  async ({ order_id, status_id }) => {
    const data = await client.call("orders/status", {
      id: order_id,
      status: status_id,
    });
    return jsonResponse(data);
  },
);

server.registerTool(
  "horoshop_call_api",
  {
    title: "Call Horoshop API",
    description: "Calls any Horoshop API function with arbitrary JSON parameters.",
    inputSchema: {
      function_name: z.string().min(1),
      params: z.record(z.any()).optional(),
    },
  },
  async ({ function_name, params }) => {
    const data = await client.call(function_name, normalizeRecord(params));
    return jsonResponse(data);
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : "Unknown startup error";
  console.error(message);
  process.exit(1);
});
