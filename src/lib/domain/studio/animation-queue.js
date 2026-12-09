/**
 * 动画队列 Worker（后台任务）
 *
 * 职责：
 * 1. 监听 animation-agent 队列
 * 2. 自动执行 Agent 循环迭代
 * 3. 处理工具调用
 * 4. 在出错或完成时更新状态
 */

import { createQueue } from "../../infra/queue/queue-adapter.js";
import { prisma } from "../../prisma.js";
import { studioConfig } from "../studio/providers.js";
import { executeAnimationAgent, executeToolCall } from "../studio/animation-agent.js";

const queue = createQueue("animation-agent");

/**
 * 入队：启动新的 Agent 运行
 */
export async function enqueueAnimationRun(runId, userId) {
  await queue.enqueue({
    type: "agent-iteration",
    runId,
    userId,
    retries: 0
  });
}

/**
 * Worker 处理函数
 */
async function processAnimationJob(job) {
  const { type, runId, userId, userMessage, toolName, toolArgs, retries = 0 } = job;

  try {
    if (type === "agent-iteration") {
      const config = await studioConfig(undefined, undefined, "animation", null);
      if (!config.animationChannel) {
        await markRunFailed(runId, "ANIMATION_NOT_CONFIGURED");
        return;
      }

      const result = await executeAnimationAgent(runId, userId, config.animationChannel, userMessage);

      // 如果有工具调用，自动执行
      if (result.toolCalls && result.toolCalls.length > 0) {
        for (const toolCall of result.toolCalls) {
          const toolResult = await executeToolCall(runId, userId, toolCall.function.name, JSON.parse(toolCall.function.arguments || "{}"));

          // 如果工具返回 question，暂停运行等待用户输入
          if (toolResult.question) {
            await prisma.animationRun.update({
              where: { id: runId },
              data: { status: "waiting_input", pausedAt: new Date() }
            });
            return;
          }

          // 如果工具标记完成或失败，停止循环
          if (toolCall.function.name === "complete" || toolCall.function.name === "report_error") {
            return;
          }
        }

        // 所有工具执行完毕，继续下一轮迭代
        await queue.enqueue({
          type: "agent-iteration",
          runId,
          userId,
          retries: 0
        });
      }
    }

    if (type === "tool-call") {
      await executeToolCall(runId, userId, toolName, toolArgs);
    }

  } catch (error) {
    console.error(`[AnimationWorker] Job failed:`, error);

    if (retries < 3) {
      // 重试
      await queue.enqueue({
        ...job,
        retries: retries + 1
      }, { delay: Math.pow(2, retries) * 1000 });
    } else {
      // 标记失败
      await markRunFailed(runId, error.code || "AGENT_EXECUTION_FAILED");
    }
  }
}

async function markRunFailed(runId, errorCode) {
  await prisma.animationRun.update({
    where: { id: runId },
    data: {
      status: "failed",
      errorCode,
      completedAt: new Date()
    }
  });
}

// 启动 Worker
queue.process(processAnimationJob);

export { queue as animationQueue };
