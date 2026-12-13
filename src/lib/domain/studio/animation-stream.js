// Accumulate provider deltas in memory only. Never execute a partial tool call;
// a transport interruption or missing final usage must not cause an automatic replay.
export async function collectAnimationStream(stream) {
  const calls = new Map();
  let completionId, content = "", finish = null, usage, size = 0, count = 0;
  for await (const chunk of stream) {
    if (++count > 150000) throw new Error("Too many model events");
    if (!completionId && chunk.id) completionId=chunk.id;
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    if (finish || choice.index !== 0 || chunk.choices.length !== 1) throw new Error("Unexpected completion sequence");
    const delta = choice.delta || {};
    if (delta.content != null) {
      if (typeof delta.content !== "string") throw new Error("Invalid text delta");
      content += delta.content;
      size += delta.content.length;
    }
    for (const item of delta.tool_calls || []) {
      const { index, id } = item;
      if (!Number.isInteger(index) || index < 0 || index >= 32) throw new Error("Invalid tool index");
      const call = calls.get(index) || { id: "", type: "function", function: { name: "", arguments: "" } };
      if (id && call.id && call.id !== id) throw new Error("Changed tool ID");
      if (id) call.id = id;
      for (const key of ["name", "arguments"]) {
        const value = item.function?.[key] ?? "";
        if (typeof value !== "string") throw new Error("Invalid tool delta");
        call.function[key] += value;
        size += value.length;
      }
      calls.set(index, call);
    }
    if (size > 1200000) throw new Error("Animation response too large");
    if (choice.finish_reason) finish = choice.finish_reason;
  }
  if (!finish) throw new Error("Incomplete animation stream");
  const tools = [...calls.keys()].sort((a, b) => a - b).map((key, i) => {
    if (i !== key) throw new Error("Missing tool delta");
    return calls.get(key);
  });
  return { ...(completionId?{id:completionId}:{}), choices: [{ finish_reason: finish, message: { role: "assistant", content, tool_calls: tools } }], usage };
}
