"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AnimationWorkspace() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [kind, setKind] = useState("html");
  const [name, setName] = useState("");
  const [ratio, setRatio] = useState("16:9");
  const [duration, setDuration] = useState(5);
  const [prompt, setPrompt] = useState("");

  const handleCreate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/animation/agent?action=create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          name: name || "未命名动画",
          ratio,
          duration,
          initialPrompt: prompt
        })
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "创建失败");
      }

      const data = await res.json();
      router.push(`/animation/player?runId=${data.runId}`);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="animation-workspace">
      <div className="workspace-header">
        <h1>AI 动画创作</h1>
        <p>使用 Agent 自动生成 HTML 视频或 SVG 动画</p>
      </div>

      <form className="creation-form" onSubmit={handleCreate}>
        <div className="form-group">
          <label>动画类型</label>
          <div className="radio-group">
            <label>
              <input
                type="radio"
                value="html"
                checked={kind === "html"}
                onChange={(e) => setKind(e.target.value)}
              />
              HTML 视频（27 工具）
            </label>
            <label>
              <input
                type="radio"
                value="svg"
                checked={kind === "svg"}
                onChange={(e) => setKind(e.target.value)}
              />
              SVG 动画（6 工具）
            </label>
          </div>
        </div>

        <div className="form-group">
          <label>名称</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="未命名动画"
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>画幅比例</label>
            <select value={ratio} onChange={(e) => setRatio(e.target.value)}>
              <option value="16:9">16:9（横屏）</option>
              <option value="9:16">9:16（竖屏）</option>
              <option value="1:1">1:1（方形）</option>
              <option value="4:3">4:3</option>
            </select>
          </div>

          <div className="form-group">
            <label>时长（秒）</label>
            <input
              type="number"
              min="1"
              max="120"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="form-group">
          <label>创作需求</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="描述你想要的动画效果，例如：制作一个蓝色圆球从左到右移动并淡出的动画"
            rows={6}
            required
          />
        </div>

        {error && <div className="error-message">{error}</div>}

        <button type="submit" disabled={loading || !prompt.trim()}>
          {loading ? "创建中..." : "开始创作"}
        </button>
      </form>

      <style jsx>{`
        .animation-workspace {
          max-width: 800px;
          margin: 0 auto;
          padding: 48px 24px;
        }

        .workspace-header {
          text-align: center;
          margin-bottom: 48px;
        }

        .workspace-header h1 {
          font-size: 32px;
          font-weight: 700;
          margin-bottom: 8px;
        }

        .workspace-header p {
          font-size: 16px;
          color: #666;
        }

        .creation-form {
          background: #fff;
          border-radius: 12px;
          padding: 32px;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
        }

        .form-group {
          margin-bottom: 24px;
        }

        .form-group label {
          display: block;
          font-weight: 600;
          margin-bottom: 8px;
          font-size: 14px;
        }

        .form-group input[type="text"],
        .form-group input[type="number"],
        .form-group select,
        .form-group textarea {
          width: 100%;
          padding: 12px;
          border: 1px solid #e0e0e0;
          border-radius: 8px;
          font-size: 14px;
          font-family: inherit;
          transition: border-color 0.2s;
        }

        .form-group input:focus,
        .form-group select:focus,
        .form-group textarea:focus {
          outline: none;
          border-color: #3b82f6;
        }

        .form-group textarea {
          resize: vertical;
        }

        .radio-group {
          display: flex;
          gap: 24px;
        }

        .radio-group label {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 400;
          cursor: pointer;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
        }

        .error-message {
          padding: 12px;
          background: #fee;
          border: 1px solid #fcc;
          border-radius: 8px;
          color: #c33;
          font-size: 14px;
          margin-bottom: 16px;
        }

        button[type="submit"] {
          width: 100%;
          padding: 16px;
          background: #3b82f6;
          color: #fff;
          border: none;
          border-radius: 8px;
          font-size: 16px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.2s;
        }

        button[type="submit"]:hover:not(:disabled) {
          background: #2563eb;
        }

        button[type="submit"]:disabled {
          background: #ccc;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
}
