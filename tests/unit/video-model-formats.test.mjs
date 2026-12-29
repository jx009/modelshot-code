import OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { modelFormat, modelTurn } from "../../src/lib/domain/studio/animation-model-formats.js";

const tools = [{ type: "function", function: { name: "write_scene", description: "Draw one shot.", parameters: { type: "object", properties: { index: { type: "integer" } } } } }];
const history = [
  { role: "system", content: "Direct the film." },
  { role: "user", content: [{ type: "text", text: "Match this." }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } }] },
  { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "write_scene", arguments: '{"index":1}' } }] },
  { role: "tool", tool_call_id: "call_1", content: '{"ok":true}' },
  { role: "user", content: "Now shot 2." },
];
const channel = (animationApiFormat, animationReasoningEffort) =>
  ({ model: "astra", apiKey: "secret", animationMaxOutputTokens: 9000, animationApiFormat, animationReasoningEffort });

// Record what each format would send, without a network.
function sent(config, messages = history, offered = tools, stream = false) {
  const calls = [];
  const client = { post: (path, options) => calls.push({ path, ...options }), chat: { completions: { create: (body, options) => calls.push({ path: "/chat/completions", body, ...options }) } } };
  modelTurn(config, messages, offered, stream).send(client, { maxRetries: 0 });
  return calls[0];
}
async function* events(...items) { yield* items; }
const sse = rows => new Response(rows.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""), { headers: { "content-type": "text/event-stream", "x-oneapi-request-id": "gw-1" } });

describe("video model request formats", () => {
  it("keeps today's chat request when nothing is configured and adds the effort only when one is chosen", () => {
    expect(modelFormat({})).toBe("chat");
    expect(modelFormat({ animationApiFormat: "soap" })).toBe("chat");
    const plain = sent(channel());
    expect(plain.path).toBe("/chat/completions");
    expect(plain.body).toEqual({ model: "astra", messages: history, tools, tool_choice: "auto" });
    expect(plain.maxRetries).toBe(0);
    expect(sent(channel("chat", "xhigh")).body.reasoning_effort).toBe("xhigh");
    expect(sent(channel("chat", "extreme")).body).not.toHaveProperty("reasoning_effort");
    expect(sent(channel("chat", "high"), history, tools, true).body).toMatchObject({ stream: true, stream_options: { include_usage: true }, reasoning_effort: "high" });
  });

  it("leaves the output length to the model unless the operator asks for a hard cap", () => {
    const capped = format => sent({ ...channel(format), animationLimitOutput: true }).body;
    expect(sent(channel("chat")).body).not.toHaveProperty("max_tokens");
    expect(capped("chat").max_tokens).toBe(9000);
    expect(sent(channel("responses")).body).not.toHaveProperty("max_output_tokens");
    expect(capped("responses").max_output_tokens).toBe(9000);
    // This format rejects a request without a limit, so it gets its largest.
    expect(sent(channel("messages")).body.max_tokens).toBe(128000);
    expect(capped("messages").max_tokens).toBe(9000);
  });

  it("does not spend a web lookup's small budget on reasoning in any format", () => {
    expect(sent(channel("chat", "max"), history, null).body).toEqual({ model: "astra", messages: history, web_search_options: { search_context_size: "low" } });
    const responses = sent(channel("responses", "max"), history, null).body;
    expect(responses.tools).toEqual([{ type: "web_search", search_context_size: "low" }]);
    expect(responses).not.toHaveProperty("reasoning");
    const messages = sent(channel("messages", "max"), history, null).body;
    expect(messages.tools).toEqual([{ type: "web_search_20250305", name: "web_search", max_uses: 3 }]);
    expect(messages).not.toHaveProperty("output_config");
  });

  it("translates the stored conversation into a responses request", () => {
    const request = sent(channel("responses", "high"), history, tools, true);
    expect(request.path).toBe("/responses");
    expect(request.stream).toBe(true);
    expect(request).not.toHaveProperty("headers");
    expect(request.body).toEqual({
      model: "astra", store: false, instructions: "Direct the film.", stream: true,
      input: [
        { role: "user", content: [{ type: "input_text", text: "Match this." }, { type: "input_image", image_url: "data:image/jpeg;base64,AAAA", detail: "auto" }] },
        { type: "function_call", call_id: "call_1", name: "write_scene", arguments: '{"index":1}' },
        { type: "function_call_output", call_id: "call_1", output: '{"ok":true}' },
        { role: "user", content: "Now shot 2." },
      ],
      tools: [{ type: "function", name: "write_scene", description: "Draw one shot.", parameters: tools[0].function.parameters, strict: false }],
      tool_choice: "auto", reasoning: { effort: "high" },
    });
  });

  it("reads a responses reply as a chat completion, including a cut-off and a refusal", async () => {
    const turn = modelTurn(channel("responses"), history, tools);
    const usage = { input_tokens: 120, input_tokens_details: { cached_tokens: 100 }, output_tokens: 30 };
    expect(await turn.read({ id: "resp_1", status: "completed", usage, output: [
      { type: "reasoning", id: "rs_1", summary: [] },
      { type: "message", content: [{ type: "output_text", text: "Drawing.", annotations: [{ type: "url_citation", url: "https://example.com", title: "Source" }] }] },
      { type: "function_call", id: "fc_1", call_id: "call_2", name: "write_scene", arguments: '{"index":2}' },
    ] })).toEqual({ id: "resp_1", choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: "Drawing.",
      tool_calls: [{ id: "call_2", type: "function", function: { name: "write_scene", arguments: '{"index":2}' } }],
      annotations: [{ type: "url_citation", url_citation: { url: "https://example.com", title: "Source" } }] } }],
    usage: { prompt_tokens: 120, completion_tokens: 30, prompt_tokens_details: { cached_tokens: 100 } } });
    const cut = await turn.read({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, usage, output: [] });
    expect(cut.choices[0]).toEqual({ finish_reason: "length", message: { role: "assistant", content: "" } });
    const refused = await turn.read({ status: "completed", usage, output: [{ type: "message", content: [{ type: "refusal", refusal: "No." }] }] });
    expect(refused.choices[0].message.refusal).toBe("No.");
    expect(() => turn.read({ status: "failed", error: { message: "boom" } })).toThrow("Model response failed");
  });

  it("collects a responses stream and discards one that never completes", async () => {
    const turn = modelTurn(channel("responses"), history, tools, true);
    const item = { type: "function_call", call_id: "call_3", name: "write_scene", arguments: '{"index":3}' };
    const usage = { input_tokens: 10, output_tokens: 5 };
    let ticks = 0;
    // Some gateways leave the final output empty. The finished items still arrived one by one.
    const reply = await turn.read(events(
      { type: "response.created", response: { status: "in_progress" } },
      { type: "response.function_call_arguments.delta", delta: '{"index":3}' },
      { type: "response.output_item.done", output_index: 1, item },
      { type: "response.completed", response: { id: "resp_2", status: "completed", output: [], usage } },
    ), () => ticks++);
    expect(ticks).toBe(4);
    expect(reply.choices[0]).toEqual({ finish_reason: "tool_calls", message: { role: "assistant", content: "", tool_calls: [{ id: "call_3", type: "function", function: { name: "write_scene", arguments: '{"index":3}' } }] } });
    expect(reply.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 0 } });
    await expect(turn.read(events({ type: "response.output_item.done", output_index: 0, item }))).rejects.toThrow("Incomplete animation stream");
    await expect(turn.read(events({ type: "response.failed", response: { status: "failed" } }))).rejects.toThrow("Model response failed");
    await expect(turn.read(events({ type: "response.output_text.delta", delta: "x".repeat(1200001) }))).rejects.toThrow("Animation response too large");
  });

  it("translates the stored conversation into a messages request with its own credentials header", () => {
    const request = sent(channel("messages", "max"), [...history, { role: "system", content: "Keep the palette." }]);
    expect(request.path).toBe("/messages");
    expect(request.headers).toEqual({ authorization: null, "x-api-key": "secret", "anthropic-version": "2023-06-01" });
    expect(request.body).toEqual({
      model: "astra", max_tokens: 128000, system: "Direct the film.\n\nKeep the palette.",
      messages: [
        { role: "user", content: [{ type: "text", text: "Match this." }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } }] },
        { role: "assistant", content: [{ type: "tool_use", id: "call_1", name: "write_scene", input: { index: 1 } }] },
        // The result and the next instruction share one user turn, result first.
        { role: "user", content: [{ type: "tool_result", tool_use_id: "call_1", content: '{"ok":true}' }, { type: "text", text: "Now shot 2." }] },
      ],
      tools: [{ name: "write_scene", description: "Draw one shot.", input_schema: tools[0].function.parameters }],
      tool_choice: { type: "auto" }, output_config: { effort: "max" },
    });
    const odd = sent(channel("messages"), [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://example.com/a.png" } }] },
      { role: "assistant", content: "Reading.", tool_calls: [{ id: "call.9:x", type: "function", function: { name: "read_file", arguments: "not json" } }] },
      { role: "tool", tool_call_id: "call.9:x", content: "{}" }]).body;
    expect(odd.messages).toEqual([
      { role: "user", content: [{ type: "image", source: { type: "url", url: "https://example.com/a.png" } }] },
      { role: "assistant", content: [{ type: "text", text: "Reading." }, { type: "tool_use", id: "call_9_x", name: "read_file", input: {} }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "call_9_x", content: "{}" }] },
    ]);
    expect(odd).not.toHaveProperty("output_config");
  });

  it("reads a messages reply as a chat completion and counts cached input once", async () => {
    const turn = modelTurn(channel("messages"), history, tools);
    const reply = await turn.read({ id: "msg_1", type: "message", stop_reason: "tool_use",
      usage: { input_tokens: 20, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 40 },
      content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: "Drawing." }, { type: "tool_use", id: "toolu_1", name: "write_scene", input: { index: 2 } }] });
    expect(reply).toEqual({ id: "msg_1", choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: "Drawing.",
      tool_calls: [{ id: "toolu_1", type: "function", function: { name: "write_scene", arguments: '{"index":2}' } }] } }],
    usage: { prompt_tokens: 125, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 100 } } });
    const finish = async stop_reason => (await turn.read({ type: "message", stop_reason, usage: {}, content: [] })).choices[0].finish_reason;
    expect(await Promise.all(["end_turn", "max_tokens", "refusal", "pause_turn", undefined].map(finish))).toEqual(["stop", "length", "content_filter", "pause_turn", "incomplete"]);
    expect(() => turn.read({ type: "error", error: { type: "overloaded_error" } })).toThrow("Model response failed");
  });

  it("collects a messages stream and keeps a cut-off call's raw arguments", async () => {
    const turn = modelTurn(channel("messages"), history, tools, true);
    const start = { type: "message_start", message: { id: "msg_2", type: "message", content: [], usage: { input_tokens: 7, cache_read_input_tokens: 3, output_tokens: 1 } } };
    const reply = await turn.read(events(start, { type: "ping" },
      { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "" } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Draw" } },
      { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "ing." } },
      { type: "content_block_start", index: 2, content_block: { type: "tool_use", id: "toolu_2", name: "write_scene", input: {} } },
      { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: '{"index"' } },
      { type: "content_block_delta", index: 2, delta: { type: "input_json_delta", partial_json: ":3" } },
      { type: "message_delta", delta: { stop_reason: "max_tokens" }, usage: { output_tokens: 50, cache_read_input_tokens: null } },
      { type: "message_stop" }, { type: "ping" }));
    expect(reply).toEqual({ id: "msg_2", choices: [{ finish_reason: "length", message: { role: "assistant", content: "Drawing.",
      tool_calls: [{ id: "toolu_2", type: "function", function: { name: "write_scene", arguments: '{"index":3' } }] } }],
    usage: { prompt_tokens: 10, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 3 } } });
    await expect(turn.read(events(start, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }))).rejects.toThrow("Incomplete animation stream");
    await expect(turn.read(events({ type: "content_block_stop", index: 0 }))).rejects.toThrow("Unexpected completion sequence");
    await expect(turn.read(events(start, { type: "error", error: { type: "overloaded_error" } }))).rejects.toThrow("Model response failed");
  });

  it("reaches the right path with the right credentials through the real client", async () => {
    const requests = [];
    const client = (reply) => new OpenAI({ apiKey: "secret", baseURL: "https://gateway.test/v1", maxRetries: 0,
      fetch: async (url, init) => { requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }); return reply(); } });

    const messages = modelTurn(channel("messages", "high"), history, tools, true);
    const stream = messages.send(client(() => sse([
      ["message_start", { type: "message_start", message: { id: "msg_3", usage: { input_tokens: 4, output_tokens: 1 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_3", name: "write_scene", input: {} } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"index":4}' } }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 9 } }],
      ["message_stop", { type: "message_stop" }],
    ])), { maxRetries: 0 });
    const { data, response } = await stream.withResponse();
    expect(response.headers.get("x-oneapi-request-id")).toBe("gw-1");
    const drawn = await messages.read(data);
    expect(drawn.choices[0].message.tool_calls[0].function).toEqual({ name: "write_scene", arguments: '{"index":4}' });
    expect(drawn.usage).toEqual({ prompt_tokens: 4, completion_tokens: 9, prompt_tokens_details: { cached_tokens: 0 } });
    expect(requests[0].url).toBe("https://gateway.test/v1/messages");
    expect(requests[0].headers.get("x-api-key")).toBe("secret");
    expect(requests[0].headers.get("anthropic-version")).toBe("2023-06-01");
    expect(requests[0].headers.has("authorization")).toBe(false);
    expect(requests[0].body).toMatchObject({ model: "astra", stream: true, output_config: { effort: "high" } });

    const responses = modelTurn(channel("responses", "xhigh"), history, tools);
    const plain = await responses.send(client(() => Response.json({ id: "resp_3", status: "completed", usage: { input_tokens: 2, output_tokens: 3 },
      output: [{ type: "function_call", call_id: "call_5", name: "write_scene", arguments: "{}" }] }, { headers: { "x-request-id": "req-9" } })), { maxRetries: 0 });
    expect(requests[1].url).toBe("https://gateway.test/v1/responses");
    expect(requests[1].headers.get("authorization")).toBe("Bearer secret");
    expect(requests[1].body).toMatchObject({ reasoning: { effort: "xhigh" } });
    expect(requests[1].body).not.toHaveProperty("max_output_tokens");
    expect(requests[1].body).not.toHaveProperty("stream");
    const read = await responses.read(plain);
    expect(read.id).toBe("req-9");
    expect(read.choices[0].finish_reason).toBe("tool_calls");
  });
});
