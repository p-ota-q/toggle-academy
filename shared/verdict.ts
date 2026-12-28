// 答えたら、すぐに「正解か、不正解か」を同じ見た目で出す。理由は、このあとに続けて書く
export const verdict = (right: boolean) =>
  `<b class="ta-verdict ${right ? 'ta-verdict-right' : 'ta-verdict-wrong'}">${right ? '○ 正解' : '× 不正解'}</b>`
