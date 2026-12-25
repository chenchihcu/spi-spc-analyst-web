/* 展示層：錯誤保護。一塊畫面在畫圖或計算時丟錯，只換掉那一塊並說明原因；頁首、其他頁與已載入的回合都保留。
   React 沒有錯誤邊界時，任何一個元件丟錯會移除整個網站的畫面（驗收第 1 項：稽核紀錄）。 */
import { Component, useMemo } from "react";
import type { DependencyList, ErrorInfo, ReactNode } from "react";
import { errText } from "../app/format.mts";

/** 出錯說明與重試 */
export function ErrorCard(props: { what: string; error: unknown; keep: string; retryLabel?: string; onRetry: () => void }) {
  return (
    <div className="card" role="alert" data-testid="error-boundary">
      <p className="err">「{props.what}」無法顯示：{errText(props.error)}</p>
      <p className="small">{props.keep}</p>
      <div className="charts">
        <button type="button" className="btn primary" onClick={props.onRetry}>{props.retryLabel || "重試"}</button>
      </div>
    </div>
  );
}

const KEEP = "已載入的資料與分析仍保留。";

interface Props {
  what: string;
  /** 改變時自動重試（換頁、換回合、換範圍） */
  resetKey?: string;
  /** 彈出視窗：出錯時仍以視窗呈現並可關閉 */
  onClose?: () => void;
  /** 最外層：已無法保留畫面，只能重新載入 */
  root?: boolean;
  children: ReactNode;
}

export class ErrorBoundary extends Component<Props, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`「${this.props.what}」顯示失敗`, error, info.componentStack);
  }
  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.retry();
  }
  retry = () => this.setState({ error: null, failed: false });
  render() {
    const { what, onClose, root, children } = this.props;
    if (!this.state.failed) return children;
    if (root) return <ErrorCard what={what} error={this.state.error} keep="請重新載入頁面；存在記錄庫的資料不受影響，本機檔案需要重新選取。" retryLabel="重新載入" onRetry={() => location.reload()} />;
    const card = <ErrorCard what={what} error={this.state.error} keep={KEEP} onRetry={this.retry} />;
    if (!onClose) return card;
    return (
      <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-error-modal">
        <div className="modal">
          <div className="modal-head">
            <h2 id="h-error-modal">{what}</h2>
            <button type="button" className="btn ghost" onClick={onClose} aria-label="關閉">關閉</button>
          </div>
          <div className="modal-body">{card}</div>
        </div>
      </div>
    );
  }
}

/** 分析計算用的 useMemo：丟錯時回傳錯誤、不往外丟，否則會連同已載入的回合一起消失。retry 改變時重算 */
export function useCalc<T>(fn: () => T | null, deps: DependencyList, retry: number): [T | null, unknown] {
  return useMemo<[T | null, unknown]>(() => {
    try {
      return [fn(), null];
    } catch (e) {
      console.error("分析計算失敗", e);
      return [null, e ?? new Error("未知錯誤")];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, retry]);
}
