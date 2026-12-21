"use client";

import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";


const VARIABLES = ["{{gender}}", "{{garmentDesc}}", "{{sceneDesc}}", "{{modelDesc}}"];

export default function AdminPrompts() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // 正在编辑的模板
  const [draft, setDraft] = useState("");

  const load = useCallback(() => {
    fetch("/api/admin/prompts")
      .then(r => r.json())
      .then(setTemplates)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(id, payload) {
    const res = await fetch("/api/admin/prompts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    if (res.ok) {
      toast.success("已保存，新配置已生效");
      setEditing(null);
      load();
    } else toast.error("保存失败");
  }

  if (loading) return <div className="ac-empty" role="status">正在加载模板</div>;

  return (
    <div className="ac-page ac-settings">
      <div className="ac-heading">
        <h1 className="text-lg font-black tracking-tight">Prompt 模板</h1>
        <p className="text-xs text-secondary-text mt-1">
          保存后立即生效。模板支持以下变量
          {VARIABLES.map(v => <code key={v} className="mx-1 px-1 bg-bg-page rounded text-primary">{v}</code>)}
        </p>
      </div>

      {!templates.length && <div className="ac-empty">暂无模板</div>}
      <div className="space-y-4">
        {templates.map(t => (
          <div key={t.id} className="ac-panel space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-sm font-black">{t.name}</span>
                <span className="text-xs font-black uppercase bg-primary/10 text-primary px-2 py-0.5 rounded-full">{t.category}</span>
                {!t.isActive && (
                  <span className="text-xs font-black uppercase bg-danger/15 text-danger px-2 py-0.5 rounded-full">已停用</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  aria-pressed={t.isActive}
                  onClick={() => save(t.id, { isActive: !t.isActive })}
                  className="ac-btn"
                >
                  {t.isActive ? "停用" : "启用"}
                </button>
                <button
                  onClick={() => { setEditing(editing === t.id ? null : t.id); setDraft(t.template); }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-primary/10 border border-primary/30 text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                >
                  {editing === t.id ? "取消编辑" : "编辑模板"}
                </button>
              </div>
            </div>

            {editing === t.id ? (
              <div className="space-y-2.5">
                <textarea
                  aria-label="模板内容"
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  rows={6}
                  className="w-full bg-bg-page border border-divider rounded-lg px-3 py-2.5 text-xs font-medium leading-relaxed focus:outline-none focus:border-primary transition-colors"
                />
                <div className="flex items-center justify-between">
                  <p className="text-xs text-secondary-text">
                    启用时优先使用当前模板，停用后使用内置模板。
                  </p>
                  <button
                    onClick={() => save(t.id, { template: draft })}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-primary text-primary-btn-text hover:bg-primary-hover transition-colors cursor-pointer"
                  >
                    保存模板
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-secondary-text bg-bg-page/50 rounded-lg p-3 leading-relaxed line-clamp-3">
                {t.template}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
