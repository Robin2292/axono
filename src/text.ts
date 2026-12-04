// 文字宽度估算：汉字等宽字符算 2，其余算 1。不依赖 Node，查看器（浏览器 / Worker）也能用
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{20000}-\u{3FFFD}]/u.test(ch) ? 2 : 1;
  return w;
}
