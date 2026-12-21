import { ChevronLeft, ChevronRight, RefreshCw, Search } from "lucide-react";

export function PageHead({ title, description, refresh, busy, children }) {
  return <header className="ac-head">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {(refresh || children) && <div className="ac-actions">
      {children}
      {refresh && <button type="button" disabled={busy} onClick={refresh}>
        <RefreshCw size={14} className={busy ? "animate-spin" : ""} />刷新
      </button>}
    </div>}
  </header>;
}

export function Metric({ label, value, sub, icon: Icon, tone }) {
  return <div className="ac-stat">
    <span>{Icon && <Icon size={15} aria-hidden />}{label}</span>
    <strong data-tone={tone}>{value}</strong>
    {sub && <div>{sub}</div>}
  </div>;
}

const traits = {
  female: "女性", male: "男性", asian: "亚裔", caucasian: "白人", african: "非裔", latin: "拉丁裔",
  slim: "纤瘦", standard: "标准", plus: "大码",
};

export function modelTrait(value) {
  return traits[value] ?? value;
}

export function modelDescription(model) {
  return [model.gender, model.ethnicity, model.bodyType].filter(Boolean).map(modelTrait).join(" · ");
}

export function SearchForm({ value, onChange, onSubmit, placeholder }) {
  return <form className="ac-search-form" role="search" onSubmit={onSubmit}>
    <label className="ac-search">
      <Search size={15} aria-hidden />
      <input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </label>
    <button type="submit" className="ac-btn ac-primary">搜索</button>
  </form>;
}

export function Pagination({ total, page, size, setPage, unit = "条" }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return <div className="ac-pages">
    <span>共 {total} {unit}</span>
    <div className="ac-actions">
      <button disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} />上一页</button>
      <span>{page} / {pages}</span>
      <button disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页<ChevronRight size={14} /></button>
    </div>
  </div>;
}
