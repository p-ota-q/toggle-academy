// 1枚の絵。左にあなたの PC、右にもう1台(友だちのスマホ、あなたのスマホ)、下にインターネット。
// 同じ絵をどの場面でも同じ場所に置き、場面ごとに中身だけを変える(W37)。
// 文字列を返すだけの関数にしてあるので、テストで中身を確かめられる(model.test.ts)。
// 枠(rect)と文字(text)を同じ <g> に入れるときは、最初の rect を枠にして、文字はその中に収める(W19 の確認がそう読む)

export type Page = 'blank' | 'loading' | 'app' | 'refused' | 'offline'
/** 3000番の様子。hidden は、まだ頼みが届いていないので描かない(先に答えを見せない。W17) */
export type Slot = 'hidden' | 'dev' | 'empty' | 'stopped'
/** 線を引いたのはだれか。pc は PC のブラウザ、phone は右の機械、chat はチャット、deploy はアプリを置きに行った線 */
export type Kind = 'pc' | 'phone' | 'chat' | 'deploy'

export interface Side {
  title: string
  /** 題名の右の小さな札(昼、夜、別のブラウザ など)。空なら出さない */
  chip: string
  url: string
  page: Page
  slot: Slot
  /** 下の札(localhost がどの機械を指したか)。空なら出さない */
  tag: string
}
export interface Trail {
  route: RouteName
  kind: Kind
}
export interface Picture {
  left: Side
  right: Side | null
  /** PC を閉じてスリープしている */
  asleep: boolean
  /** PC にトンネル(外から届く入口)を付けた */
  tunnel: boolean
  /** 公開用のサーバー。none は出さない、empty はまだ空、app はアプリが動いている */
  server: 'none' | 'empty' | 'app'
  trails: Trail[]
  glow: '' | 'left-url' | 'right'
}

export const side = (title: string, s: Partial<Side> = {}): Side => ({ title, chip: '', url: '', page: 'blank', slot: 'hidden', tag: '', ...s })
export const blank = (): Picture => ({ left: side('あなたの PC', { slot: 'dev' }), right: null, asleep: false, tunnel: false, server: 'none', trails: [], glow: '' })

/* ---- 置き場所(viewBox 0 0 360 256) ---- */
const LEFT_X = 4
const RIGHT_X = 188
/** ブラウザと 3000番の枠の左端。左の PC は外側(右)に、右の機械は外側(左)に、localhost の輪を描く場所を空けておく */
const bx = (who: 'left' | 'right') => (who === 'left' ? LEFT_X + 6 : RIGHT_X + 30)

/** 頼みの通り道。どれも本当の行き先どおりに引く */
export const ROUTES = {
  /** PC の中の localhost。URL の欄から出て、PC の外へ出ずに、同じ PC の 3000番へ戻る */
  loopLeft: 'M142 41 C 168 41, 168 141, 144 141',
  /** 右の機械の中の localhost。右の機械の外へ出ずに、その機械の 3000番へ戻る */
  loopRight: 'M218 41 C 192 41, 192 141, 216 141',
  /** チャットで URL の文字を送る。インターネットを通る */
  chat: 'M88 196 V 214 H 272 V 196',
  /** 友だちのスマホから、トンネルの入口を通って、PC の 3000番へ */
  tunnel: 'M272 196 V 214 H 88 V 162',
  /** 友だちのスマホから、トンネルの入口まで(その先の PC が止まっているとき) */
  tunnelGate: 'M272 196 V 214 H 88 V 192',
  /** PC から、公開用のサーバーへアプリを置きに行く */
  deploy: 'M76 162 V 214 H 180 V 222',
  /** 友だちのスマホから、公開用のサーバーへ */
  toPublic: 'M272 196 V 214 H 180 V 222',
} as const
export type RouteName = keyof typeof ROUTES

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function urlBar(x: number, url: string, glow: boolean) {
  // URL の中の localhost を色で示す。どの機械を指したかの札と同じ色
  const shown = url.startsWith('localhost') ? `<tspan class="lh">localhost</tspan>${esc(url.slice(9))}` : esc(url)
  return `<g class="urlbar${glow ? ' glowing' : ''}"><rect x="${x + 4}" y="32" width="124" height="18" rx="9"/>` +
    (url ? `<text class="url left" x="${x + 11}" y="45">${shown}</text>` : `<text class="url left empty" x="${x + 11}" y="45">URL</text>`) + '</g>'
}

function pageArea(x: number, page: Page) {
  const c = x + 66
  if (page === 'loading') return `<text class="dim" x="${c}" y="88">読み込み中…</text>`
  if (page === 'app')
    return `<text class="left app-title" x="${x + 10}" y="72">買い物メモ</text>` +
      `<rect class="check" x="${x + 10}" y="81" width="9" height="9" rx="2"/><text class="left item" x="${x + 25}" y="90">牛乳</text>` +
      `<rect class="check" x="${x + 10}" y="97" width="9" height="9" rx="2"/><text class="left item" x="${x + 25}" y="106">パン</text>`
  if (page === 'refused' || page === 'offline')
    return `<circle class="err-mark" cx="${c}" cy="66" r="8"/><text class="err-x" x="${c}" y="70">!</text>` +
      `<text class="err" x="${c}" y="91">ページを開けません</text>` +
      `<text class="err-why" x="${c}" y="106">${page === 'refused' ? '接続が拒否されました' : 'つなぐ先がオフライン'}</text>`
  return ''
}

const SLOT_TEXT: Record<Exclude<Slot, 'hidden'>, [string, string]> = {
  dev: ['開発サーバー', `3000番で待っています`],
  empty: ['3000番', '待つプログラムなし'],
  stopped: ['開発サーバー', '止まっています'],
}
/** 読み上げで言う、3000番のようす。絵の札は「3000番」を見出しにしているので、読み上げでは「3000番」を重ねて言わない */
const SLOT_SPOKEN: Record<Exclude<Slot, 'hidden'>, string> = {
  dev: 'では、開発サーバーが待っています',
  empty: 'では、待っているプログラムがありません',
  stopped: 'の開発サーバーは止まっています',
}
function slot(x: number, s: Slot) {
  if (s === 'hidden') return ''
  const [a, b] = SLOT_TEXT[s]
  return `<g class="slot ${s}"><rect x="${x}" y="122" width="132" height="40" rx="6"/><text class="slot-name" x="${x + 66}" y="138">${a}</text><text class="slot-state" x="${x + 66}" y="155">${b}</text></g>`
}

function panel(who: 'left' | 'right', s: Side, p: Picture) {
  const x0 = who === 'left' ? LEFT_X : RIGHT_X
  const x = bx(who)
  const glowUrl = who === 'left' && p.glow === 'left-url'
  return `<g class="device ${who}${who === 'right' && p.glow === 'right' ? ' glowing' : ''}">` +
    `<g class="frame"><rect x="${x0}" y="4" width="168" height="192" rx="14"/><text class="title left" x="${x0 + 10}" y="21">${esc(s.title)}</text></g>` +
    (s.chip ? `<g class="chip"><rect x="${x0 + 168 - 6 - chipWidth(s.chip)}" y="9" width="${chipWidth(s.chip)}" height="17" rx="8.5"/><text x="${x0 + 168 - 6 - chipWidth(s.chip) / 2}" y="21.5">${esc(s.chip)}</text></g>` : '') +
    `<g class="browser"><rect x="${x}" y="28" width="132" height="86" rx="6"/>${urlBar(x, s.url, glowUrl)}${pageArea(x, s.page)}</g>` +
    slot(x, s.slot) +
    (s.tag ? `<g class="tag ${who}"><rect x="${x0 + 6}" y="168" width="156" height="22" rx="11"/><text x="${x0 + 84}" y="183">${tagText(s.tag)}</text></g>` : '') +
    '</g>'
}
/** 札の幅。文字は 9.5px なので、日本語は1字 9.5px、英数字は 5.5px として、前後に余白を足す */
function chipWidth(text: string) {
  const w = [...text].reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 5.5 : 9.5), 0)
  return Math.ceil(w + 12)
}
const tagText = (tag: string) => (tag.startsWith('localhost') ? `<tspan class="lh">localhost</tspan>${esc(tag.slice(9))}` : esc(tag))

const KIND_CLASS: Record<Kind, string> = { pc: 'by-pc', phone: 'by-phone', chat: 'by-chat', deploy: 'by-deploy' }
function trails(list: Trail[]) {
  return list
    .map(({ route, kind }) => {
      const head = route === 'loopLeft' ? 'M144 141 l7 -5 v10 z' : route === 'loopRight' ? 'M216 141 l-7 -5 v10 z' : ''
      return `<path class="trail ${KIND_CLASS[kind]}" d="${ROUTES[route]}"/>${head ? `<path class="head ${KIND_CLASS[kind]}" d="${head}"/>` : ''}`
    })
    .join('')
}

/** 絵の全体。fresh は、今出てきたものを濃さだけでゆっくり出すためのしるし */
export function draw(p: Picture) {
  const net = `<path class="net" d="M88 196 V 214 H 352"/>${p.right ? '<path class="net" d="M272 214 V 196"/>' : ''}<text class="net-name left" x="12" y="240">インターネット</text>`
  const server =
    p.server === 'none'
      ? ''
      : `<path class="net" d="M180 214 V 222"/><g class="public ${p.server}"><rect x="110" y="222" width="140" height="31" rx="8"/><text class="public-name" x="180" y="235">公開用のサーバー</text><text class="public-state" x="180" y="248">${p.server === 'app' ? '買い物メモが動いています' : 'いつも動いています'}</text></g>`
  const gate = p.tunnel ? `<g class="gate"><rect x="10" y="168" width="156" height="22" rx="11"/><text x="88" y="183">トンネル(外からの入口)</text></g>` : ''
  const sleep = p.asleep ? `<g class="sleep"><rect x="6" y="28" width="164" height="166" rx="10"/><text x="88" y="106">閉じてスリープ中</text></g>` : ''
  // トンネルの入口は PC の外側の入口なので、閉じた PC の暗さより上に描く
  return net + server + panel('left', p.left, p) + (p.right ? panel('right', p.right, p) : '') + sleep + gate + trails(p.trails)
}

/** 読み上げのための、絵の説明 */
export function describe(p: Picture) {
  const say = (s: Side, machine: string) => {
    const parts = [`${s.title}。`]
    if (s.url) parts.push(`ブラウザの URL は ${s.url}。`)
    const page = { blank: '', loading: 'ページを読み込み中。', app: '買い物メモのアプリが出ています。', refused: '「ページを開けません。接続が拒否されました」と出ています。', offline: '「ページを開けません。つなぐ先がオフライン」と出ています。' }[s.page]
    if (page) parts.push(page)
    if (s.slot !== 'hidden') parts.push(`${machine === 'PC' ? 'PC の' : 'スマホの'}中の 3000番${SLOT_SPOKEN[s.slot]}。`)
    if (s.tag) parts.push(`${s.tag}。`)
    return parts.join('')
  }
  const out = [say(p.left, 'PC')]
  if (p.asleep) out.push('PC は閉じてスリープしています。')
  if (p.tunnel) out.push('PC にトンネル(外からの入口)が付いています。')
  if (p.right) out.push(say(p.right, 'スマホ'))
  if (p.server !== 'none') out.push(`インターネットの先に、公開用のサーバー。${p.server === 'app' ? '買い物メモが動いています' : 'いつも動いています'}。`)
  return out.join(' ')
}
