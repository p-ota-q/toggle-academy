// ことばの補足の id を作る。ページの部品を読まないので、テストから呼べる

/** 補足の id。言葉の名前に空白や記号があっても、id として使える形にする(空白の入った id は、axe が止める)。
 *  文字と数字、-、_ のほかは「_」と、その文字の番号に置きかえる(別の言葉が同じ id にならないように) */
export const noteId = (key: string) => `ta-term-note-${[...key].map((c) => (/[\p{L}\p{N}_-]/u.test(c) ? c : `_${c.codePointAt(0)!.toString(16)}`)).join('')}`
