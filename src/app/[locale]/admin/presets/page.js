"use client";

import { useState } from "react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import toast from "react-hot-toast";
import { modelDescription } from "@/components/admin/AdminUI";

export default function AdminPresets() {
  const [tab, setTab] = useState("scenes"); // models | scenes
  const { data: items, loading, error, reload: load } = useRemoteResource(`/api/admin/presets?type=${tab}`);

  async function toggleActive(item) {
    const res = await fetch("/api/admin/presets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, type: tab, isActive: !item.isActive }),
    });
    if (res.ok) { toast.success("已保存"); load(); } else toast.error("操作失败");
  }

  async function remove(item) {
    if (!confirm(`删除「${item.name}」？`)) return;
    const res = await fetch(`/api/admin/presets?type=${tab}&id=${item.id}`, { method: "DELETE" });
    if (res.ok) { toast.success("已删除"); load(); } else toast.error("操作失败");
  }

  return (
    <div className="ac-page ac-settings">
      <div className="ac-heading">
        <h1 className="text-lg font-black tracking-tight">预设管理</h1>
        <p className="text-xs text-secondary-text mt-1">管理用户生成图片时可选的场景与模特。</p>
      </div>

      <div className="ac-tabs" role="group" aria-label="预设类型">
        {[
          { id: "models", label: `模特预设` },
          { id: "scenes", label: `场景预设` },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="ac-empty" role="alert">加载失败，请重试。<button className="ac-btn" onClick={load}>重新加载</button></div>
      ) : loading ? (
        <div className="ac-empty" role="status">正在加载预设</div>
      ) : !items?.length ? <div className="ac-empty">暂无预设</div> : (
        <div className="ac-catalog">
          {items.map(item => (
            <div key={item.id} className="ac-panel ac-preset">
              <div className="flex items-start gap-3">
                {tab === "models" && item.referenceImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.referenceImage} alt={item.name} className="w-12 h-16 object-cover rounded-md border border-divider flex-shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold truncate">{item.name}</div>
                  <div className="text-xs text-secondary-text mt-0.5">
                    {tab === "models"
                      ? modelDescription(item)
                      : item.category}
                  </div>
                  {tab === "scenes" && item.promptSnippet && (
                    <div className="text-xs text-secondary-text mt-1 line-clamp-2">{item.promptSnippet}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => toggleActive(item)}
                  className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    item.isActive
                      ? "bg-success/10 border-success/30 text-success"
                      : "bg-bg-page border-divider text-secondary-text"
                  }`}
                >
                  {item.isActive ? "上架中" : "已下架"}
                </button>
                <button
                  onClick={() => remove(item)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-danger/10 border border-danger/20 text-danger hover:bg-danger/20 transition-colors cursor-pointer"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
