import { ANIMATION_API_FORMATS, ANIMATION_REASONING_EFFORTS } from "../../studio/animation-channels.js";
import { collectAnimationStream } from "./animation-stream.js";

// One director turn in any of three wire formats. Requests are built from, and
// replies are returned in, the chat-completions shape that the transcript
// stores, so nothing outside this file knows which format a channel speaks.
// Reasoning items and thinking blocks are never stored or sent back: every
// step rewrites the system prompt and elides saved drawings, which invalidates
// them. Each request reasons afresh from the saved project.
const MAX_EVENTS = 150000, MAX_SIZE = 1200000;

export const modelFormat = channel => ANIMATION_API_FORMATS.includes(channel?.animationApiFormat) ? channel.animationApiFormat : "chat";

// Reasoning is for directing and drawing. A web lookup has a small output
// budget, which reasoning tokens would use up before the answer.
export const reasoningEffort = (channel, tools) =>
  tools && ANIMATION_REASONING_EFFORTS.includes(channel?.animationReasoningEffort) ? channel.animationReasoningEffort : null;

// By default the model decides how much to write and reason. The configured
// number still plans each step's batch and the price estimate. It becomes a
// hard cap only when the operator asks for one.
const outputCap = channel => channel?.animationLimitOutput ? channel.animationMaxOutputTokens : null;
// The messages format cannot omit its limit. This is that format's largest.
const MESSAGES_MAX_TOKENS = 128000;

const parts = content => typeof content === "string" ? (content ? [{ type: "text", text: content }] : []) : Array.isArray(content) ? content : [];
const count = n => { if (n > MAX_EVENTS) throw new Error("Too many model events"); };
const measure = n => { if (n > MAX_SIZE) throw new Error("Animation response too large"); };
const reply = (id, finish, message, usage) => ({ ...(id ? { id } : {}), choices: [{ finish_reason: finish, message: { role: "assistant", ...message } }], usage });
const optional = (calls, annotations) => ({ ...(calls.length ? { tool_calls: calls } : {}), ...(annotations.length ? { annotations } : {}) });

function chatBody(channel, messages, tools, stream) {
  const effort = reasoningEffort(channel, tools), cap = outputCap(channel);
  return { model: channel.model, ...(cap ? { max_tokens: cap } : {}), messages,
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
    ...(tools ? { tools, tool_choice: "auto" } : { web_search_options: { search_context_size: "low" } }),
    ...(effort ? { reasoning_effort: effort } : {}) };
}

function responsesBody(channel, messages, tools, stream) {
  const effort = reasoningEffort(channel, tools), cap = outputCap(channel), input = [];
  let instructions;
  for (const item of messages) {
    if (item.role === "system" && instructions === undefined && typeof item.content === "string") instructions = item.content;
    else if (item.role === "tool") input.push({ type: "function_call_output", call_id: item.tool_call_id, output: String(item.content ?? "") });
    else if (item.role === "assistant") {
      if (item.content) input.push({ role: "assistant", content: item.content });
      // Without an item ID a call does not ask for the reasoning item that preceded it.
      for (const call of item.tool_calls || []) input.push({ type: "function_call", call_id: call.id, name: call.function.name, arguments: call.function.arguments });
    } else input.push({ role: item.role, content: typeof item.content === "string" ? item.content : parts(item.content).map(part =>
      part.type === "image_url" ? { type: "input_image", image_url: part.image_url.url, detail: part.image_url.detail==="low" ? "low" : "auto" } : { type: "input_text", text: part.text }) });
  }
  return { model: channel.model, ...(cap ? { max_output_tokens: cap } : {}), store: false, ...(instructions ? { instructions } : {}), input,
    ...(stream ? { stream: true } : {}),
    // Strict mode is the default here and rejects the director's open schemas.
    ...(tools ? { tools: tools.map(({ function: f }) => ({ type: "function", name: f.name, description: f.description, parameters: f.parameters, strict: false })), tool_choice: "auto" }
      : { tools: [{ type: "web_search", search_context_size: "low" }] }),
    ...(effort ? { reasoning: { effort } } : {}) };
}

function fromResponse(response, items = []) {
  if (!response || response.error || response.status === "failed") throw new Error("Model response failed");
  const output = Array.isArray(response.output) && response.output.length ? response.output : items;
  const calls = [], annotations = [];
  let content = "", refusal = "";
  for (const item of output) {
    if (item?.type === "function_call") calls.push({ id: item.call_id, type: "function", function: { name: item.name, arguments: item.arguments } });
    else if (item?.type === "message") for (const part of item.content || []) {
      if (part?.type === "refusal") refusal += part.refusal || "";
      else if (part?.type === "output_text") {
        content += part.text || "";
        for (const note of part.annotations || []) if (note?.type === "url_citation") annotations.push({ type: "url_citation", url_citation: { url: note.url, title: note.title } });
      }
    }
  }
  const reason = response.incomplete_details?.reason;
  const finish = response.status === "completed" ? (calls.length ? "tool_calls" : "stop")
    : reason === "max_output_tokens" ? "length" : reason === "content_filter" ? "content_filter" : response.status || "incomplete";
  const usage = response.usage || {};
  // As in chat completions, input_tokens already includes the cached part.
  return reply(response._request_id || response.id, finish, { content, ...optional(calls, annotations), ...(refusal ? { refusal } : {}) },
    { prompt_tokens: usage.input_tokens, completion_tokens: usage.output_tokens, prompt_tokens_details: { cached_tokens: usage.input_tokens_details?.cached_tokens ?? 0 } });
}

// Discard an interrupted response in full. A retry starts from saved state.
async function collectResponses(stream, progress) {
  const items = [];
  let final, size = 0, events = 0;
  for await (const event of stream) {
    // Preserve the idle watchdog's existing cadence. A proxy keepalive
    // does not establish that the model has returned a Responses event.
    progress?.(typeof event?.type==="string" && event.type.startsWith("response."));
    count(++events);
    if (typeof event?.delta === "string") measure(size += event.delta.length);
    if (event?.type === "response.output_item.done" && Number.isInteger(event.output_index)) items[event.output_index] = event.item;
    else if (event?.type === "response.failed" || event?.type === "error") throw new Error("Model response failed");
    else if (event?.type === "response.completed" || event?.type === "response.incomplete") final = event.response;
  }
  if (!final) throw new Error("Incomplete animation stream");
  return fromResponse(final, items.filter(Boolean));
}

const toolId = id => String(id).replace(/[^a-zA-Z0-9_-]/g, "_");
function toolInput(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function imageBlock(url) {
  const data = /^data:([^;,]+);base64,(.+)$/s.exec(url);
  return { type: "image", source: data ? { type: "base64", media_type: data[1], data: data[2] } : { type: "url", url } };
}

function messagesBody(channel, messages, tools, stream) {
  const effort = reasoningEffort(channel, tools), system = [], turns = [];
  // Tool results and the user text after them share one user turn, results first.
  const add = (role, blocks) => {
    if (!blocks.length) return;
    const last = turns.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else turns.push({ role, content: blocks });
  };
  for (const item of messages) {
    if (item.role === "system") system.push(...parts(item.content).map(part => part.text).filter(Boolean));
    else if (item.role === "tool") add("user", [{ type: "tool_result", tool_use_id: toolId(item.tool_call_id), content: String(item.content ?? "") }]);
    else if (item.role === "assistant") add("assistant", [...(item.content ? [{ type: "text", text: item.content }] : []),
      ...(item.tool_calls || []).map(call => ({ type: "tool_use", id: toolId(call.id), name: call.function.name, input: toolInput(call.function.arguments) }))]);
    else add("user", parts(item.content).filter(part => part.type === "image_url" || part.text)
      .map(part => part.type === "image_url" ? imageBlock(part.image_url.url) : { type: "text", text: part.text }));
  }
  return { model: channel.model, max_tokens: outputCap(channel) ?? MESSAGES_MAX_TOKENS, ...(system.length ? { system: system.join("\n\n") } : {}), messages: turns,
    ...(stream ? { stream: true } : {}),
    ...(tools ? { tools: tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters })), tool_choice: { type: "auto" } }
      : { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] }),
    ...(effort ? { output_config: { effort } } : {}) };
}

const stops = { end_turn: "stop", stop_sequence: "stop", tool_use: "tool_calls", max_tokens: "length", model_context_window_exceeded: "length", refusal: "content_filter" };
function fromMessage(message) {
  if (!message || message.type === "error" || !Array.isArray(message.content)) throw new Error("Model response failed");
  const calls = [], annotations = [];
  let content = "";
  for (const block of message.content) {
    // A streamed call keeps its raw arguments, so a cut-off call still fails validation as one.
    if (block?.type === "tool_use") calls.push({ id: block.id, type: "function",
      function: { name: block.name, arguments: typeof block.partial === "string" ? block.partial || "{}" : JSON.stringify(block.input ?? {}) } });
    else if (block?.type === "text") {
      content += block.text || "";
      for (const note of block.citations || []) if (note?.url) annotations.push({ type: "url_citation", url_citation: { url: note.url, title: note.title } });
    }
  }
  // Unlike the other two formats, input_tokens leaves out cache reads and writes.
  const usage = message.usage || {}, cached = usage.cache_read_input_tokens ?? 0;
  return reply(message._request_id || message.id, stops[message.stop_reason] || message.stop_reason || "incomplete", { content, ...optional(calls, annotations) },
    { prompt_tokens: usage.input_tokens + cached + (usage.cache_creation_input_tokens ?? 0), completion_tokens: usage.output_tokens, prompt_tokens_details: { cached_tokens: cached } });
}

async function collectMessages(stream, progress) {
  const blocks = [];
  let message, done = false, size = 0, events = 0;
  for await (const event of stream) {
    progress?.(event?.type!=="ping");
    count(++events);
    if (event?.type === "error") throw new Error("Model response failed");
    if (event?.type === "message_start") { message = { ...event.message, usage: { ...event.message?.usage } }; continue; }
    if (!message || done) { if (event?.type === "ping") continue; throw new Error("Unexpected completion sequence"); }
    if (event.type === "content_block_start" && Number.isInteger(event.index)) {
      blocks[event.index] = { ...event.content_block, ...(event.content_block?.type === "tool_use" ? { partial: "" } : {}) };
    } else if (event.type === "content_block_delta") {
      const block = blocks[event.index], delta = event.delta || {};
      const key = delta.type === "text_delta" ? "text" : delta.type === "input_json_delta" ? "partial" : null;
      const value = key === "text" ? delta.text : delta.partial_json;
      if (!block || key && typeof value !== "string") throw new Error("Invalid model delta");
      if (key) { block[key] = (block[key] || "") + value; measure(size += value.length); }
      else if (delta.type === "citations_delta") (block.citations ||= []).push(delta.citation);
    } else if (event.type === "message_delta") {
      if (event.delta?.stop_reason) message.stop_reason = event.delta.stop_reason;
      for (const [name, value] of Object.entries(event.usage || {})) if (value != null) message.usage[name] = value;
    } else if (event.type === "message_stop") done = true;
  }
  if (!done) throw new Error("Incomplete animation stream");
  return fromMessage({ ...message, content: blocks.filter(Boolean) });
}

// send() returns the SDK's promise, so the caller can still read the gateway's
// response headers. read() turns whatever arrived into a chat completion.
export function modelTurn(channel, messages, tools, stream = false) {
  const format = modelFormat(channel);
  if (format === "chat") return {
    send: (client, options) => client.chat.completions.create(chatBody(channel, messages, tools, stream), options),
    read: (result, progress) => stream ? collectAnimationStream(result, progress) : result,
  };
  const responses = format === "responses";
  return {
    send: (client, options) => client.post(responses ? "/responses" : "/messages", { ...options, stream,
      body: (responses ? responsesBody : messagesBody)(channel, messages, tools, stream),
      // This format authenticates with its own header; a bearer token is for a different kind of credential.
      ...(responses ? {} : { headers: { authorization: null, "x-api-key": channel.apiKey, "anthropic-version": "2023-06-01" } }) }),
    read: (result, progress) => stream ? (responses ? collectResponses : collectMessages)(result, progress) : responses ? fromResponse(result) : fromMessage(result),
  };
}
