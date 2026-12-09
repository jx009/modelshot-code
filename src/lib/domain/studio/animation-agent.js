import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { HTML_VIDEO_TOOLS, SVG_ANIMATION_TOOLS } from "./animation-tools.js";
import { generateHTMLVideoTemplate, generateSVGAnimationTemplate } from "./animation-templates.js";
import { vision } from "./providers.js";
import { requestKey } from "../../request-key.js";

/**
 * 创建动画工程会话
 */
export async function createAnimationSession(userId, kind, name, ratio, duration) {
  if (!["html", "svg"].includes(kind)) throw new AppError("INVALID_ANIMATION_KIND", 400);

  const session = await prisma.animationSession.create({
    data: {
      userId,
      kind,
      name: name || "未命名动画",
      promptRatio: ratio || "16:9",
      promptDuration: duration || 5,
      currentVersion: 0,
      messages: JSON.stringify([])
    }
  });

  return session;
}

/**
 * 启动新的 Agent 运行
 */
export async function startAnimationRun(sessionId, userId, initialPrompt) {
  const session = await prisma.animationSession.findUnique({
    where: { id: sessionId },
    include: { runs: { orderBy: { version: "desc" }, take: 1 } }
  });

  if (!session || session.userId !== userId) throw new AppError("ANIMATION_SESSION_NOT_FOUND", 404);

  const nextVersion = (session.runs[0]?.version || 0) + 1;

  const run = await prisma.animationRun.create({
    data: {
      sessionId,
      userId,
      version: nextVersion,
      status: "running",
      eventSequence: 0,
      tokenUsage: JSON.stringify({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalCredits: 0 })
    }
  });

  // 生成初始模板文件
  const template = session.kind === "html"
    ? generateHTMLVideoTemplate(session.promptRatio, session.promptDuration)
    : generateSVGAnimationTemplate(session.promptRatio, session.promptDuration);

  await prisma.animationFile.create({
    data: {
      runId: run.id,
      path: session.kind === "html" ? "index.html" : "animation.svg",
      content: template,
      mimeType: session.kind === "html" ? "text/html" : "image/svg+xml"
    }
  });

  // 更新会话：追加用户消息、增加当前版本号
  const messages = JSON.parse(session.messages || "[]");
  messages.push({ id: requestKey(), role: "user", text: initialPrompt, timestamp: Date.now() });

  await prisma.animationSession.update({
    where: { id: sessionId },
    data: {
      currentVersion: nextVersion,
      messages: JSON.stringify(messages)
    }
  });

  return run;
}

/**
 * 执行 Agent 循环（单次迭代）
 */
export async function executeAnimationAgent(runId, userId, animationChannel, userMessage = null) {
  const run = await prisma.animationRun.findUnique({
    where: { id: runId },
    include: { session: true, files: { orderBy: { createdAt: "desc" } } }
  });

  if (!run || run.userId !== userId) throw new AppError("ANIMATION_RUN_NOT_FOUND", 404);
  if (run.status !== "running") throw new AppError("ANIMATION_RUN_NOT_ACTIVE", 400);

  const { session } = run;
  const messages = JSON.parse(session.messages || "[]");
  const tools = session.kind === "html" ? HTML_VIDEO_TOOLS : SVG_ANIMATION_TOOLS;

  // 构建对话历史：最近 10 条消息
  const history = messages.slice(-10).map(msg => ({
    role: msg.role,
    content: msg.text
  }));

  // 如果有新用户消息，追加到历史
  if (userMessage) {
    history.push({ role: "user", content: userMessage });
    messages.push({ id: requestKey(), role: "user", text: userMessage, timestamp: Date.now() });
  }

  // 调用 LLM（带工具）
  const instruction = session.kind === "html"
    ? "You are an HTML video creation agent. Use the provided tools to build an animated HTML video according to the user's requirements. Use GSAP for all animations. The video duration is set via set_duration. Call complete when done."
    : "You are an SVG animation creation agent. Use write_svg to create animated SVG graphics. Use native SVG animation elements (<animate>, <animateTransform>). Call complete when done.";

  const idempotencyKey = `${runId}-${run.eventSequence}`;

  try {
    const response = await vision(animationChannel, {
      instruction,
      messages: history,
      tools,
      maxTokens: animationChannel.animationMaxOutputTokens || 16000,
      signal: AbortSignal.timeout(120000)
    });

    // 解析 token 用量
    const usage = response.usage || {};
    const inputTokens = usage.input_tokens || 0;
    const cachedInputTokens = usage.cache_read_input_tokens || 0;
    const outputTokens = usage.output_tokens || 0;

    // 计算积分消耗
    const pricing = animationChannel.animationPricing || { inputTokensPer1M: 0, cachedInputTokensPer1M: 0, outputTokensPer1M: 0 };
    const creditsCharged = Math.ceil(
      (inputTokens * pricing.inputTokensPer1M / 1000000) +
      (cachedInputTokens * pricing.cachedInputTokensPer1M / 1000000) +
      (outputTokens * pricing.outputTokensPer1M / 1000000)
    );

    // 记录扣费
    await prisma.animationCharge.create({
      data: {
        runId,
        userId,
        idempotencyKey,
        inputTokens,
        cachedInputTokens,
        outputTokens,
        creditsCharged,
        channelName: animationChannel.name
      }
    });

    // 更新 run 的累计用量
    const currentUsage = JSON.parse(run.tokenUsage || "{}");
    const newUsage = {
      inputTokens: (currentUsage.inputTokens || 0) + inputTokens,
      cachedInputTokens: (currentUsage.cachedInputTokens || 0) + cachedInputTokens,
      outputTokens: (currentUsage.outputTokens || 0) + outputTokens,
      totalCredits: (currentUsage.totalCredits || 0) + creditsCharged
    };

    await prisma.animationRun.update({
      where: { id: runId },
      data: {
        tokenUsage: JSON.stringify(newUsage),
        eventSequence: run.eventSequence + 1
      }
    });

    // 追加助手消息
    const assistantMessage = { id: requestKey(), role: "assistant", text: response.content, timestamp: Date.now() };
    messages.push(assistantMessage);

    await prisma.animationSession.update({
      where: { id: session.id },
      data: { messages: JSON.stringify(messages) }
    });

    // 返回响应与工具调用
    return {
      response,
      usage: newUsage,
      creditsCharged,
      toolCalls: response.tool_calls || []
    };

  } catch (error) {
    await prisma.animationRun.update({
      where: { id: runId },
      data: {
        status: "failed",
        errorCode: error.code || "AGENT_EXECUTION_FAILED",
        completedAt: new Date()
      }
    });
    throw error;
  }
}

/**
 * 执行工具调用
 */
export async function executeToolCall(runId, userId, toolName, toolArgs) {
  const run = await prisma.animationRun.findUnique({
    where: { id: runId },
    include: { session: true, files: { orderBy: { createdAt: "desc" } } }
  });

  if (!run || run.userId !== userId) throw new AppError("ANIMATION_RUN_NOT_FOUND", 404);

  const { session, files } = run;

  // 执行工具逻辑
  switch (toolName) {
    case "write_file":
    case "write_svg": {
      const { path = "output.svg", content } = toolArgs;
      await prisma.animationFile.create({
        data: {
          runId,
          path: session.kind === "svg" ? "animation.svg" : path,
          content,
          mimeType: path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".svg") ? "image/svg+xml" : "text/plain"
        }
      });
      return { success: true, message: `文件已写入: ${path}` };
    }

    case "read_file":
    case "read_svg": {
      const { path = "animation.svg" } = toolArgs;
      const file = files.find(f => f.path === path);
      return file ? { content: file.content } : { error: "文件不存在" };
    }

    case "list_files": {
      const uniquePaths = [...new Set(files.map(f => f.path))];
      return { files: uniquePaths };
    }

    case "delete_file": {
      const { path } = toolArgs;
      // 标记删除：写入空内容的新版本
      await prisma.animationFile.create({
        data: { runId, path, content: "", mimeType: "text/plain" }
      });
      return { success: true };
    }

    case "set_duration": {
      const { duration } = toolArgs;
      await prisma.animationSession.update({
        where: { id: session.id },
        data: { promptDuration: duration }
      });
      return { success: true, duration };
    }

    case "complete": {
      await prisma.animationRun.update({
        where: { id: runId },
        data: { status: "completed", completedAt: new Date() }
      });
      return { success: true, message: toolArgs.message || "动画创作完成" };
    }

    case "report_error": {
      await prisma.animationRun.update({
        where: { id: runId },
        data: {
          status: "failed",
          errorCode: "USER_REPORTED_ERROR",
          completedAt: new Date()
        }
      });
      return { error: toolArgs.error };
    }

    case "ask_user_question": {
      await prisma.animationRun.update({
        where: { id: runId },
        data: { status: "waiting_input", pausedAt: new Date() }
      });
      return { question: toolArgs.question, options: toolArgs.options };
    }

    default:
      return { error: `工具 ${toolName} 暂未实现` };
  }
}
