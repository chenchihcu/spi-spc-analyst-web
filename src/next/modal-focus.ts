/* F01：modal 焦點管理——開啟聚焦首個可聚焦元素、Tab 陷阱、Esc 關閉、關閉還原焦點。
   Esc 容易誤按：有未儲存內容或內層編輯框的視窗要傳 onEsc 自己決定，不可直接丟掉內容。 */
import { useEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { createElement } from "react";

const SEL = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 有未儲存內容時先詢問，確定後才執行 */
export function confirmDiscard(dirty: boolean, done: () => void) {
  if (!dirty || window.confirm("還有沒儲存的內容，確定要放棄嗎？")) done();
}

/** onEsc 省略時 Esc 等於 onClose */
export function useModalFocus(onClose: () => void, onEsc?: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null);
  const escRef = useRef(onClose);
  escRef.current = onEsc || onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const root = ref.current;
    const focusables = () => (root ? Array.from(root.querySelectorAll<HTMLElement>(SEL)).filter((e) => !e.hidden && (typeof e.checkVisibility !== "function" || e.checkVisibility())) : []);
    const first = focusables()[0];
    if (first) first.focus();
    else if (root) { root.tabIndex = -1; root.focus(); }
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return; // 輸入法選字中的 Esc／Tab 屬於輸入法
      if (e.key === "Escape") { e.preventDefault(); escRef.current(); return; }
      if (e.key !== "Tab" || !root) return;
      const items = focusables();
      if (!items.length) { e.preventDefault(); return; }
      const cur = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && cur <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && (cur < 0 || cur === items.length - 1)) { e.preventDefault(); items[0].focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (prev && document.contains(prev)) prev.focus();
    };
  }, []);
  return ref;
}

/** class 元件（ErrorBoundary）用的包裝 */
export function ModalFocus(props: { onClose: () => void; labelledBy: string; children: ReactNode }) {
  const ref = useModalFocus(props.onClose);
  return createElement("div", { ref, className: "modal-bg", role: "dialog", "aria-modal": "true", "aria-labelledby": props.labelledBy }, props.children);
}
