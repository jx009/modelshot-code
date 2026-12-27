"use client";

import { useState } from "react";
import { useRemoteResource } from "@/hooks/useRemoteResource";
import { ArrowRight, Ban, Check, LoaderCircle, RotateCcw, ShieldCheck, User } from "lucide-react";
import toast from "react-hot-toast";
import Modal from "@/components/ui/Modal";
import { requestKey } from "@/lib/client-api";
import { MAX_VIDEO_CONCURRENCY } from "@/lib/video/concurrency";

import { PageHead, SearchForm, Pagination } from "@/components/admin/AdminUI";

const roleNames = { user: "普通用户", agent: "流量手", admin: "管理员", root: "超级管理员" };
const ROLES = ["", "user", "agent", "admin", "root"];
const STATUSES = ["", "active", "banned"];
const SORTS = [
  { v: "newest", l: "最新注册" },
  { v: "credits", l: "积分最多" },
  { v: "tryons", l: "生成最多" },
];

const registrationDate = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
const registrationClock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

function RegistrationTime({ value }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return (
    <time dateTime={value} className="whitespace-nowrap tabular-nums">
      {registrationDate.format(date)}{" "}
      <span className="ac-note block max-[681px]:inline">{registrationClock.format(date)}</span>
    </time>
  );
}

const roleCls = {
  user: "text-secondary-text bg-bg-page border-divider",
  agent: "text-warning bg-warning/10 border-warning/30",
  admin: "text-primary bg-primary-muted border-primary/30",
  root: "text-danger bg-danger/10 border-danger/30",
};

const operationErrors = {
  ADMIN_SCOPE_DENIED: "当前账号无权操作该用户",
  ADMIN_ROLE_DENIED: "只有 ROOT 可以变更管理角色",
  CROSS_ORIGIN_REQUEST: "站点地址配置不一致，请检查 NEXTAUTH_URL",
  IDEMPOTENCY_CONFLICT: "操作请求冲突，请关闭弹窗后重试",
  IDEMPOTENCY_KEY_REQUIRED: "无法创建操作标识，请刷新页面后重试",
  INSUFFICIENT_CREDITS: "用户可用积分不足，无法完成扣减",
  USER_NOT_FOUND: "该账号已不存在，请刷新用户列表",
  INVALID_INPUT: "提交内容不合法，请检查积分和操作原因",
};

/**
 * 用户管理 — 搜索/筛选/排序/分页 + 行内操作（调积分/角色/封禁，全走后端审计）
 */
export default function AdminUsers() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [acting, setActing] = useState(null);
  const [creditDeltas, setCreditDeltas] = useState({});
  const [operation, setOperation] = useState(null);
  const [reason, setReason] = useState("");

  const params = new URLSearchParams({ page: String(page), sort, q: query, role, status });
  const { data, loading, refreshing, error, reload: load } = useRemoteResource(`/api/admin/users?${params}`);

  const search = e => { e.preventDefault(); setPage(1); setQuery(q.trim()); load(); };

  const patch = (id, body, note, options = {}) => {
    try {
      setOperation({ id, body, note, key: requestKey(), ...options });
      setReason("");
    } catch {
      toast.error("无法创建操作请求，请刷新页面后重试");
    }
  };
  const confirm = async event => {
    event.preventDefault();
    const currentOperation = operation;
    const { id, body, note, key } = currentOperation;
    setActing(id);
    try {
      const videoLimit = body.videoConcurrency !== undefined;
      const res = await fetch(videoLimit ? "/api/admin/video-concurrency" : "/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ id, ...body, reason }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const code = payload?.code || payload?.error;
        const trace = payload?.traceId ? `（追踪号 ${payload.traceId}）` : "";
        toast.error(`${operationErrors[code] || "操作失败，请稍后重试"}${trace}`);
        return;
      }
      toast.success(videoLimit ? "视频并发设置已更新" : body.status ? (body.status === "banned" ? "已封禁" : "已解封") : note);
      if (currentOperation.clearCreditInput) {
        setCreditDeltas(values => {
          const next = { ...values };
          delete next[id];
          return next;
        });
      }
      setOperation(null);
      load();
    } catch (error) {
      toast.error(error instanceof TypeError ? "网络连接失败，请检查服务状态" : "操作失败，请稍后重试");
    } finally {
      setActing(null);
    }
  };

  const grantCredits = (u) => {
    const n = Number(creditDeltas[u.id]);
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 100000) {
      toast.error("请输入 -100000 到 100000 之间的非零整数");
      return;
    }
    patch(u.id, { creditsDelta: n }, `积分 ${n > 0 ? "+" : ""}${n}`, { clearCreditInput: true });
  };

  return (
    <div className="ac-page">
      <PageHead title="用户管理" description="积分、视频并发、角色和封禁变更均记录在审计日志中。" refresh={load} busy={refreshing} />
      <div className="ac-toolbar">
        <SearchForm value={q} onChange={setQ} onSubmit={search} placeholder="搜索邮箱或昵称" />
        <select aria-label="筛选角色" value={role} onChange={e => { setRole(e.target.value); setPage(1); }}>
          {ROLES.map(r => <option key={r} value={r}>{roleNames[r] || "全部角色"}</option>)}
        </select>
        <select aria-label="筛选状态" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          {STATUSES.map(s => <option key={s} value={s}>{s ? (s === "active" ? "正常" : "已封禁") : "全部状态"}</option>)}
        </select>
        <select aria-label="用户排序" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>
          {SORTS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
        </select>
        {(query || role || status || sort !== "newest") && <button type="button" className="ac-btn" onClick={() => {
          setQ(""); setQuery(""); setRole(""); setStatus(""); setSort("newest"); setPage(1);
        }}>重置</button>}
      </div>

      {/* 列表 */}
      {error ? <p role="alert" className="text-sm text-danger">加载失败，请重新搜索。</p> : loading ? (
        <div className="ac-empty" role="status"><LoaderCircle className="animate-spin" size={14} /> 正在加载用户</div>
      ) : !data || data.users.length === 0 ? (
        <p className="ac-empty">无匹配用户</p>
      ) : (
        <>
          <div className="ac-table ac-stack ac-users">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-bg-card/60 text-secondary-text">
                  <th className="text-left px-4 py-2.5 font-medium">用户</th>
                  <th className="text-left px-4 py-2.5 font-medium" title="按浏览器本地时间显示">注册时间</th>
                  <th className="text-left px-4 py-2.5 font-medium">角色</th>
                  <th className="text-left px-4 py-2.5 font-medium">状态</th>
                  <th className="text-left px-4 py-2.5 font-medium">套餐</th>
                  <th className="text-right px-4 py-2.5 font-medium">积分</th>
                  <th className="text-right px-4 py-2.5 font-medium">本月用量</th>
                  <th className="text-right px-4 py-2.5 font-medium">累计生成</th>
                  <th className="text-left px-4 py-2.5 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map(u => (
                  <tr key={u.id} className={`border-t border-divider/60 hover:bg-bg-card/40 ${u.status === "banned" ? "opacity-50" : ""}`}>
                    <td className="ac-wide px-4 py-2.5">
                      <div className="ac-account">
                        {u.image
                          ? // eslint-disable-next-line @next/next/no-img-element
                            <img src={u.image} alt="" className="w-6 h-6 rounded-full object-cover" />
                          : <span className="w-6 h-6 rounded-full bg-bg-page border border-divider flex items-center justify-center"><User size={11} className="text-secondary-text" /></span>}
                        <div>
                          <div className="text-primary-text">{u.name || "—"}</div>
                          <bdi>{u.email || u.id}</bdi>
                          {data.videoConcurrencyDefault != null && <button type="button" className="ac-video-limit"
                            disabled={acting === u.id || data.actor?.role !== "root"}
                            aria-label={`调整 ${u.name || u.email} 的视频并发`}
                            onClick={() => patch(u.id, { videoConcurrency: u.videoConcurrency ?? null }, "设置视频并发上限",
                              { originalLimit: u.videoConcurrency ?? null })}>
                            视频并发 {u.videoConcurrency ?? data.videoConcurrencyDefault} · {u.videoConcurrency == null ? "默认" : "单独设置"}
                          </button>}
                        </div>
                      </div>
                    </td>
                    <td data-label="注册时间" className="px-4 py-2.5 max-[681px]:col-span-2">
                      <RegistrationTime value={u.createdAt} />
                    </td>
                    <td data-label="角色" className="px-4 py-2.5">
                      <span className={`ac-tag ${roleCls[u.role]}`} title={u.role}>{roleNames[u.role] || u.role}</span>
                    </td>
                    <td data-label="状态" className="px-4 py-2.5">
                      {u.status === "banned"
                        ? <span className="text-danger font-medium">已封禁</span>
                        : <span className="text-success font-medium flex items-center gap-1"><Check size={11} />正常</span>}
                    </td>
                    <td data-label="套餐" className="px-4 py-2.5 text-secondary-text">{u.plan === "free" ? "免费" : u.plan}</td>
                    <td data-label="积分" className="px-4 py-2.5 text-right text-primary-text tabular-nums">{u.credits}</td>
                    <td data-label="本月用量" className="px-4 py-2.5 text-right text-secondary-text tabular-nums">{u.monthUsage}</td>
                    <td data-label="累计生成" className="px-4 py-2.5 text-right text-secondary-text tabular-nums">{u.tryonCount}</td>
                    <td data-label="操作" className="ac-full px-4 py-2.5">
                      <form className="ac-adjust" onSubmit={event => { event.preventDefault(); grantCredits(u); }} onClick={e => e.stopPropagation()}>
                        <input
                          type="number"
                          step="1"
                          min="-100000"
                          max="100000"
                          placeholder="±积分"
                          aria-label={`调整 ${u.name || u.email} 的积分`}
                          value={creditDeltas[u.id] ?? ""}
                          onChange={e => setCreditDeltas(values => ({ ...values, [u.id]: e.target.value }))}
                          className="w-16 bg-bg-page border border-divider rounded px-1.5 py-1 text-xs tabular-nums"
                        />
                        <button
                          type="submit"
                          disabled={acting === u.id}
                          aria-label={`提交 ${u.name || u.email} 的积分调整`}
                          title="提交积分调整"
                          className="px-2 py-1 rounded border border-primary/40 text-primary text-xs hover:bg-primary-muted cursor-pointer disabled:opacity-40"
                        >{acting === u.id ? <LoaderCircle size={12} className="animate-spin" /> : <ArrowRight size={12} />}</button>
                        <button
                          type="button"
                          onClick={() => patch(u.id, { role: u.role }, `变更 ${u.name || u.email} 的角色`, { originalRole: u.role })}
                          disabled={acting === u.id || data.actor?.role !== "root" || u.role === "root" || data.actor?.id === u.id}
                          aria-label={`修改 ${u.name || u.email} 的角色`}
                          title={data.actor?.role !== "root" ? "只有 root 可以设置角色" : u.role === "root" ? "不能修改同级 root 的角色" : "设置 user / agent / admin / root"}
                          className="px-2 py-1 rounded border border-divider text-secondary-text hover:text-primary-text text-xs cursor-pointer disabled:opacity-40"
                        ><ShieldCheck size={12} /></button>
                        <button
                          type="button"
                          onClick={() => patch(u.id, { status: u.status === "banned" ? "active" : "banned" }, u.status === "banned" ? "解封账号" : "封禁账号")}
                          disabled={acting === u.id}
                          aria-label={`${u.status === "banned" ? "解封" : "封禁"} ${u.name || u.email}`}
                          title={u.status === "banned" ? "解封" : "封禁"}
                          className={`px-2 py-1 rounded border text-xs cursor-pointer disabled:opacity-40 ${
                            u.status === "banned"
                              ? "border-success/40 text-success hover:bg-success/10"
                              : "border-danger/40 text-danger hover:bg-danger/10"
                          }`}
                        >{u.status === "banned" ? <RotateCcw size={12} /> : <Ban size={12} />}</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination total={data.total} size={data.limit} page={page} setPage={setPage} unit="人" />
        </>
      )}
      {operation && <Modal label="确认用户变更" onClose={() => { if (!acting) setOperation(null); }}><form className="ac-confirm" onSubmit={confirm}><h2>确认用户变更</h2>
        <p><bdi>{data?.users.find(u => u.id === operation.id)?.email || operation.id}</bdi></p><p>{operation.note}</p>
        {operation.body.videoConcurrency !== undefined && <>
          <label htmlFor="admin-video-limit">同时制作的视频数</label>
          <select id="admin-video-limit" disabled={!!acting} value={operation.body.videoConcurrency ?? ""}
            onChange={event => {
              const videoConcurrency = event.target.value ? Number(event.target.value) : null;
              setOperation(current => ({ ...current, body: { videoConcurrency } }));
            }}>
            <option value="">跟随全站默认（{data.videoConcurrencyDefault}）</option>
            {Array.from({length:MAX_VIDEO_CONCURRENCY}, (_,i) => <option key={i} value={i+1}>{i+1}</option>)}
          </select>
          <p>文案、画面和配音合计计算，仍受全站各项并发上限约束。降低上限不会中断正在执行的步骤。</p>
        </>}
        {operation.body.role !== undefined && <><label htmlFor="admin-user-role">用户角色</label><select id="admin-user-role" disabled={!!acting} value={operation.body.role} onChange={event => setOperation(current => ({ ...current, body: { ...current.body, role: event.target.value } }))}>{ROLES.filter(Boolean).map(value => <option key={value} value={value}>{value}</option>)}</select><p>当前：{operation.originalRole} → {operation.body.role}。{operation.body.role === "root" ? "root 拥有全部管理权限，包括配置密钥和授权其他管理员。" : "角色变更后，该用户需要重新登录。"}</p></>}
        <label htmlFor="admin-reason">操作原因</label><input id="admin-reason" required minLength={3} maxLength={500} autoFocus value={reason} onChange={e => setReason(e.target.value)} /><div className="dialog-actions"><button type="button" className="button" disabled={!!acting} onClick={() => setOperation(null)}>取消</button><button type="submit" className="button primary" disabled={!!acting || (operation.body.videoConcurrency !== undefined && operation.body.videoConcurrency === operation.originalLimit) || (operation.body.role !== undefined && operation.body.role === operation.originalRole)}>{acting && <LoaderCircle size={14} className="animate-spin" />}确认</button></div></form></Modal>}
    </div>
  );
}
