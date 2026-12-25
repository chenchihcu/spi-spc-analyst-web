/* next/dom.mjs */
const $=s=>(typeof document!=="undefined"&&document?document.querySelector(s):null),$$=s=>(typeof document!=="undefined"&&document?[...document.querySelectorAll(s)]:[]);
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export { $, $$, css };
