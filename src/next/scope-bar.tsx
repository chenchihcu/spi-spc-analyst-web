/* 展示層：分析範圍列（元件群組、位號、板序） */
import type { Run, Scope, View } from "./engine.mjs";
import { runFacts, compsOf, compLabel } from "./engine.mjs";

export function ScopeBar(props: { run: Run; scope: Scope; setScope: (s: Scope) => void; view: View | null }) {
  const { run, scope, setScope, view } = props;
  const facts = runFacts(run);
  const comps = compsOf(run, scope.group);
  // 計算中還沒有 view：板序範圍與 setScope 同一個換算
  const [from, to] = view ? view.boardRange : [Math.max(1, scope.from || 1), Math.min(facts.boards.length, scope.to || facts.boards.length)];
  const parts = [
    scope.group === "ALL" ? "全部元件群組" : scope.group,
    scope.comp ? `元件 ${compLabel(run, scope.comp)}` : null,
    from === 1 && to === facts.boards.length ? null : `第 ${from}–${to} 片`,
  ].filter(Boolean);
  const boardOpts = facts.boards.map((b, i) => (
    <option key={b} value={i + 1}>
      第 {i + 1} 片（{b}）
    </option>
  ));
  return (
    <div className="scope" aria-label="分析範圍">
      <label>
        元件群組
        <select value={scope.group} onChange={(e) => setScope({ ...scope, group: e.target.value, comp: null })}>
          <option value="ALL">全部</option>
          {facts.groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label>
        元件
        <select value={scope.comp ?? ""} onChange={(e) => setScope({ ...scope, comp: e.target.value || null })}>
          <option value="">全部</option>
          {comps.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
      </label>
      <label>
        板序
        <select value={from} onChange={(e) => setScope({ ...scope, from: Number(e.target.value), to: Math.max(Number(e.target.value), to) })}>
          {boardOpts}
        </select>
        到
        <select value={to} onChange={(e) => setScope({ ...scope, to: Number(e.target.value), from: Math.min(from, Number(e.target.value)) })}>
          {boardOpts}
        </select>
      </label>
      <span className="now">
        目前範圍：{parts.join(" ∩ ")}　·　{view ? `${view.overview.boards} 片板、${view.overview.pads.toLocaleString("zh-Hant")} 筆` : "計算中"}
      </span>
      <span className="mute small">區域框選、每 N 片一組、時間工單、自訂群組：之後的階段加入</span>
    </div>
  );
}
