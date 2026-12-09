"use client";

import { useState, useEffect } from "react";

export default function AnimationSessions() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/animation/agent");
        if (!res.ok) throw new Error("加载失败");

        const data = await res.json();
        setSessions(data.sessions || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  if (loading) {
    return <div className="loading">加载中...</div>;
  }

  return (
    <div className="sessions-list">
      <h2>我的动画作品</h2>

      {sessions.length === 0 ? (
        <div className="empty-state">
          <p>还没有创作任何动画</p>
          <a href="/animation" className="btn-create">
            开始创作
          </a>
        </div>
      ) : (
        <div className="sessions-grid">
          {sessions.map((session) => (
            <a
              key={session.id}
              href={`/animation/player?runId=${session.id}`}
              className="session-card"
            >
              <div className="session-kind">
                {session.kind === "html" ? "HTML 视频" : "SVG 动画"}
              </div>
              <h3>{session.name}</h3>
              <div className="session-meta">
                <span>版本 {session.currentVersion}</span>
                <span>{new Date(session.createdAt).toLocaleDateString()}</span>
              </div>
            </a>
          ))}
        </div>
      )}

      <style jsx>{`
        .sessions-list {
          max-width: 1200px;
          margin: 0 auto;
          padding: 48px 24px;
        }

        h2 {
          font-size: 24px;
          font-weight: 700;
          margin-bottom: 32px;
        }

        .loading {
          text-align: center;
          padding: 48px;
          color: #666;
        }

        .empty-state {
          text-align: center;
          padding: 64px 24px;
        }

        .empty-state p {
          color: #666;
          margin-bottom: 24px;
        }

        .btn-create {
          display: inline-block;
          padding: 12px 24px;
          background: #3b82f6;
          color: #fff;
          text-decoration: none;
          border-radius: 8px;
          font-weight: 600;
          transition: background 0.2s;
        }

        .btn-create:hover {
          background: #2563eb;
        }

        .sessions-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 24px;
        }

        .session-card {
          display: block;
          padding: 24px;
          background: #fff;
          border: 1px solid #e0e0e0;
          border-radius: 12px;
          text-decoration: none;
          color: inherit;
          transition: all 0.2s;
        }

        .session-card:hover {
          border-color: #3b82f6;
          box-shadow: 0 4px 12px rgba(59, 130, 246, 0.15);
        }

        .session-kind {
          display: inline-block;
          padding: 4px 12px;
          background: #eff6ff;
          color: #3b82f6;
          border-radius: 4px;
          font-size: 12px;
          font-weight: 600;
          margin-bottom: 12px;
        }

        .session-card h3 {
          font-size: 18px;
          font-weight: 600;
          margin-bottom: 12px;
        }

        .session-meta {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          color: #666;
        }
      `}</style>
    </div>
  );
}
