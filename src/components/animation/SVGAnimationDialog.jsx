"use client";

import { useState } from "react";

export default function SVGAnimationDialog({ sessionId, onClose }) {
  const [loading, setLoading] = useState(false);
  const [userMessage, setUserMessage] = useState("");
  const [conversation, setConversation] = useState([]);

  const handleSend = async () => {
    if (!userMessage.trim()) return;

    const message = userMessage;
    setUserMessage("");
    setLoading(true);

    setConversation((prev) => [...prev, { role: "user", text: message }]);

    try {
      const res = await fetch(`/api/animation/agent?action=continue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId: sessionId,
          userMessage: message
        })
      });

      if (!res.ok) throw new Error("发送失败");

      const data = await res.json();
      setConversation((prev) => [
        ...prev,
        { role: "assistant", text: data.response, toolCalls: data.toolCalls }
      ]);
    } catch (err) {
      setConversation((prev) => [
        ...prev,
        { role: "error", text: err.message }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    try {
      const res = await fetch(`/api/animation/files?runId=${sessionId}&path=animation.svg`);
      if (!res.ok) throw new Error("下载失败");

      const svg = await res.text();
      const blob = new Blob([svg], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = `animation-${Date.now()}.svg`;
      a.click();

      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-content" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <h2>SVG 动画对话</h2>
          <button className="btn-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="conversation">
          {conversation.map((msg, i) => (
            <div key={i} className={`message message-${msg.role}`}>
              <div className="message-text">{msg.text}</div>
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="tool-calls">
                  {msg.toolCalls.map((call, j) => (
                    <div key={j} className="tool-call">
                      🔧 {call.function.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="input-area">
          <input
            type="text"
            value={userMessage}
            onChange={(e) => setUserMessage(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="输入修改需求..."
            disabled={loading}
          />
          <button onClick={handleSend} disabled={loading || !userMessage.trim()}>
            发送
          </button>
          <button onClick={handleDownload} className="btn-download">
            下载 SVG
          </button>
        </div>

        <style jsx>{`
          .dialog-overlay {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.5);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 1000;
          }

          .dialog-content {
            width: 90%;
            max-width: 800px;
            height: 80vh;
            background: #fff;
            border-radius: 12px;
            display: flex;
            flex-direction: column;
            overflow: hidden;
          }

          .dialog-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 20px 24px;
            border-bottom: 1px solid #e0e0e0;
          }

          .dialog-header h2 {
            font-size: 18px;
            font-weight: 600;
          }

          .btn-close {
            width: 32px;
            height: 32px;
            border: none;
            background: none;
            font-size: 24px;
            cursor: pointer;
            color: #666;
          }

          .conversation {
            flex: 1;
            overflow-y: auto;
            padding: 24px;
          }

          .message {
            margin-bottom: 16px;
            padding: 12px 16px;
            border-radius: 8px;
          }

          .message-user {
            background: #eff6ff;
            margin-left: 20%;
          }

          .message-assistant {
            background: #f5f5f5;
            margin-right: 20%;
          }

          .message-error {
            background: #fee;
            color: #c33;
          }

          .message-text {
            white-space: pre-wrap;
            word-break: break-word;
          }

          .tool-calls {
            margin-top: 8px;
            font-size: 12px;
            color: #666;
          }

          .tool-call {
            display: inline-block;
            margin-right: 8px;
            padding: 4px 8px;
            background: rgba(59, 130, 246, 0.1);
            border-radius: 4px;
          }

          .input-area {
            display: flex;
            gap: 8px;
            padding: 16px 24px;
            border-top: 1px solid #e0e0e0;
          }

          .input-area input {
            flex: 1;
            padding: 12px;
            border: 1px solid #e0e0e0;
            border-radius: 8px;
            font-size: 14px;
          }

          .input-area button {
            padding: 12px 24px;
            background: #3b82f6;
            color: #fff;
            border: none;
            border-radius: 8px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.2s;
          }

          .input-area button:hover:not(:disabled) {
            background: #2563eb;
          }

          .input-area button:disabled {
            background: #ccc;
            cursor: not-allowed;
          }

          .btn-download {
            background: #10b981 !important;
          }

          .btn-download:hover:not(:disabled) {
            background: #059669 !important;
          }
        `}</style>
      </div>
    </div>
  );
}
