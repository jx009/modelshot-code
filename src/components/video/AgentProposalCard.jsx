"use client";
import { useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import VideoParameterFields from "./VideoParameterFields";
import { videoModelOffer } from "@/lib/video/model-choice";
import { videoMessage } from "@/lib/video/messages";

/**
 * 智能导演方案卡片：展示语言模型给出的视频生成方案，用户可以改提示词、改参数，然后点"生成视频"。
 * - 最新的方案是可编辑的 live 卡片；旧方案只读。
 * - 提示词可展开编辑（用 textarea 双向绑定到消息的 proposal.prompt）。
 * - 参数胶囊绑定到 draft.content.video（与主输入框下方的参数区共享同一状态）。
 * - "先生成首帧"按钮调用现有的 generateFrame 逻辑。
 * - "生成视频"按钮调用 project.submit，传 record: false 不再追加用户消息（提示词已在方案里）。
 */
export default function AgentProposalCard({ message, isLatest, project, caps, offer, onGenerate, onSubmit, disabled, zh }) {
  const text = (cn, en) => zh ? cn : en;
  const [expanded, setExpanded] = useState(false);
  const p = message.proposal;
  if (!p) return null;

  const video = project.draft.content.video;
  const patchPrompt = prompt => {
    project.change(current => ({
      ...current,
      content: {
        ...current.content,
        messages: current.content.messages.map(msg =>
          msg.id === message.id ? { ...msg, proposal: { ...msg.proposal, prompt } } : msg
        ),
      },
    }));
  };

  const patchVideo = values => {
    project.change(current => ({
      ...current,
      content: { ...current.content, video: { ...current.content.video, ...values } },
    }));
  };

  const frameOffer = caps?.tools?.find(tool => tool.id === "generate");
  const canSubmit = isLatest && offer?.available && !disabled && p.prompt.trim();
  const canGenerateFrame = isLatest && p.firstFrame && frameOffer?.available && !disabled && p.prompt.trim();

  return (
    <div className={`vm-proposal ${isLatest ? "is-latest" : "is-old"}`}>
      <p className="vm-proposal-understanding">{message.text}</p>

      {isLatest ? (
        <div className="vm-proposal-prompt">
          <label>
            <span>{text("提示词", "Prompt")}</span>
            {!expanded && <button type="button" onClick={() => setExpanded(true)}>{text("展开编辑", "Edit")}</button>}
          </label>
          {expanded ? (
            <textarea
              value={p.prompt}
              onChange={e => patchPrompt(e.target.value)}
              maxLength={4000}
              rows={6}
              disabled={disabled}
            />
          ) : (
            <p onClick={() => setExpanded(true)}>{p.prompt}</p>
          )}
        </div>
      ) : (
        <details className="vm-proposal-prompt">
          <summary>{text("提示词", "Prompt")}</summary>
          <p>{p.prompt}</p>
        </details>
      )}

      {isLatest && (
        <VideoParameterFields
          caps={caps}
          video={video}
          offer={offer}
          onChange={patchVideo}
          disabled={disabled}
          zh={zh}
          showModel={true}
          showTiming={true}
          showResolution={true}
        />
      )}

      {!isLatest && (
        <div className="vm-proposal-params-readonly">
          <small>
            {p.provider || text("默认模型", "Default model")} · {p.ratio} · {p.duration}s
            {p.resolution ? ` · ${p.resolution}` : ""}
          </small>
        </div>
      )}

      {p.reason && (
        <p className="vm-proposal-reason">
          <strong>{text("推荐理由", "Why")}:</strong> {p.reason}
        </p>
      )}

      {p.changes && (
        <p className="vm-proposal-changes">
          <strong>{text("相比上一版", "Changes")}:</strong> {p.changes}
        </p>
      )}

      {isLatest && (
        <div className="vm-proposal-actions">
          {canGenerateFrame && (
            <button
              type="button"
              className="vm-proposal-frame"
              disabled={!canGenerateFrame}
              onClick={() => onGenerate(p.prompt)}
            >
              {text(`先生成首帧 · ${frameOffer.cost}`, `First frame · ${frameOffer.cost}`)}
            </button>
          )}
          <button
            type="button"
            className="vm-proposal-submit"
            disabled={!canSubmit}
            onClick={() => onSubmit(p.prompt)}
            title={offer?.available ? undefined : videoMessage(offer?.reason, zh)}
          >
            {text(`生成视频 · ${offer?.cost || 0} 积分`, `Generate · ${offer?.cost || 0} credits`)}
            <ArrowUpRight size={14} />
          </button>
        </div>
      )}

      {isLatest && !offer?.available && offer?.reason && (
        <p className="vm-proposal-unavailable" role="alert">
          {videoMessage(offer.reason, zh)}
        </p>
      )}
    </div>
  );
}

/**
 * 追问卡片：1 到 2 个问题，每个问题有 2 到 5 个可点选的选项。
 * 单个问题点一下直接回答；两个问题需要先选再点"继续"。
 */
export function AgentQuestionsCard({ message, onAnswer, disabled, zh }) {
  const text = (cn, en) => zh ? cn : en;
  const questions = message.questions || [];
  const [selections, setSelections] = useState({});

  if (!questions.length) return null;

  const isSingleQuestion = questions.length === 1;
  const allAnswered = questions.every((_, index) => selections[index] !== undefined);

  function selectOption(questionIndex, option) {
    if (isSingleQuestion) {
      onAnswer(option);
    } else {
      setSelections(prev => ({ ...prev, [questionIndex]: option }));
    }
  }

  function submit() {
    const answers = questions.map((q, i) => `${q.question} ${selections[i]}`).join("；");
    onAnswer(answers);
  }

  return (
    <div className="vm-questions">
      {questions.map((q, qIndex) => (
        <div key={qIndex} className="vm-question">
          <p>{q.question}</p>
          <div className="vm-question-options">
            {q.options.map((option, oIndex) => (
              <button
                key={oIndex}
                type="button"
                className={selections[qIndex] === option ? "is-selected" : ""}
                disabled={disabled}
                onClick={() => selectOption(qIndex, option)}
              >
                {selections[qIndex] === option && <Check size={14} />}
                {option}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!isSingleQuestion && (
        <button
          type="button"
          className="vm-questions-submit"
          disabled={disabled || !allAnswered}
          onClick={submit}
        >
          {text("继续", "Continue")}
        </button>
      )}
    </div>
  );
}
