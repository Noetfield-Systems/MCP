# Foundry Developer API

The developer API exposes one OpenAI-compatible Chat Completions surface over provider credentials that the account owner has connected to Foundry. It is BYOK: inference is billed by the selected provider to the owner's provider account. Foundry stores the provider credential encrypted and records request/token usage; provider cost is shown only when the provider returns a cost field.

## Base URL and authentication

- Base URL: `https://mcp.noetfield.com/v1`
- Authentication: `Authorization: Bearer fdy_...`
- Required API-key scope: `model:invoke`
- The `developer` key preset also grants `builder:read` and `managed:invoke`, but not `builder:write`.

Connect an OpenAI, DeepSeek, OpenRouter or Hugging Face provider credential in the Foundry Chat workspace before calling the API. The API never accepts arbitrary upstream URLs; the provider is selected by the model identifier.

## Model identifiers

The model field uses `provider:model-id`:

- `openai:gpt-4.1`
- `deepseek:deepseek-chat`
- `openrouter:anthropic/claude-3.7-sonnet`
- `huggingface:Qwen/Qwen3.5-9B`

Only models returned by `GET /models` for the account's connected providers are usable.

## Endpoints

### `GET /models`

Returns the OpenAI model-list shape for models exposed by connected providers.

### `POST /chat/completions`

Supports text messages, function/tool schemas and tool-call messages, streaming SSE, `temperature`, `top_p`, `max_tokens` / `max_completion_tokens`, `stop`, `tool_choice` and `response_format`. Image and audio content parts are not supported by this initial API contract. The API forwards tool definitions to the selected model; the calling client remains responsible for executing tool calls.

Example:

```bash
curl https://mcp.noetfield.com/v1/chat/completions \
  -H "Authorization: Bearer $FOUNDRY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "openai:gpt-4.1",
    "messages": [{"role":"user","content":"Explain this function."}],
    "stream": false,
    "max_tokens": 2048
  }'
```

For streaming, set `"stream": true`. Foundry requests the provider's final usage frame where supported and relays the SSE stream.

### `POST /responses`

For Codex and other clients that use the OpenAI Responses API, Foundry exposes a provider-native Responses pass-through for the connected OpenAI credential. The model identifier remains provider-qualified (for example, `openai:gpt-4.1`); Foundry strips the prefix and forwards the request to the fixed OpenAI `/v1/responses` endpoint. This route is currently OpenAI-provider only. Other connected providers use Chat Completions.

Codex user-level `config.toml` example:

```toml
model = "openai:gpt-4.1"
model_provider = "foundry"

[model_providers.foundry]
name = "MCP Foundry"
base_url = "https://mcp.noetfield.com/v1"
wire_api = "responses"
env_key = "FOUNDRY_API_KEY"
```

The environment variable must contain a Foundry API key with `model:invoke`. Keep the key outside project configuration and source control.

### `GET /usage`

Returns current-calendar-month request counts, prompt/completion/total tokens and provider-reported cost. Missing provider cost is left unestimated.

## Foundry MCP context and tools

Connect the same developer key to `https://mcp.noetfield.com/mcp/foundry`. The key's scopes determine which tools are available.

With `builder:read`:
- `list_workspace_projects`
- `search_workspace_knowledge`
- `read_workspace_document`
- `get_workspace_context`

With `managed:invoke`:
- `list_connected_mcp_sources`
- `list_connected_mcp_tools`
- `invoke_connected_mcp_read_tool`

Connected external MCP operations are restricted to tools explicitly selected as read-only and revalidated against the live source contract. Their response is not independent outcome verification. This gateway does not grant write access to external MCP sources.

## Security and execution boundaries

- Provider credentials remain encrypted in the account-owned connection store and are never returned by the API.
- Foundry API keys are stored as hashes and shown once.
- Keys should be scoped and time-limited; revoke them from Studio when no longer required.
- The model API is a provider proxy, not a code-execution sandbox.
- The client owns its local tool runtime. Foundry exposes workspace context and approved read-only MCP sources.
- Provider token usage is recorded. A provider-reported cost is stored only when present; no fabricated cost estimate is returned.
- This endpoint currently uses BYOK provider credentials. A Foundry-managed inference subscription is not implied by the existence of this API.
