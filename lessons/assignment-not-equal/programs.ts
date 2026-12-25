// レッスンで読むコード。どれも架空の、お店の例
import { add, name, num, put, same, str, type Line } from './sim.ts'

/** かごの合計。算数では成り立たない1行が、まん中にある */
export const total: Line[] = [
  {
    stmt: { kind: 'let', name: 'total', value: num(0) },
    explain: `let で total という名前の箱を作り、0 を入れます。合計を数え始める前の、からっぽの状態です。`,
  },
  {
    stmt: { kind: 'set', name: 'total', value: add(name('total'), num(100)) },
    explain: '右側を先に計算します。右側の total は、今の箱の中身(0)に置きかわり、0 + 100 で 100。その答えを、左の total の箱に入れ直します。前の 0 は消えます。',
  },
  {
    stmt: { kind: 'set', name: 'total', value: add(name('total'), num(250)) },
    explain: '右側の total は、このときの中身(100)に置きかわります。100 + 250 で 350 を、total に入れ直します。同じ書き方でも、いつ実行したかで答えが変わります。',
  },
]

/** スタンプカード。10個たまったら、プレゼント */
export const stampCard = (stamps: number, typo = false): Line[] => [
  {
    stmt: { kind: 'let', name: 'stamps', value: num(stamps) },
    explain: `stamps という箱を作り、このお客さんのスタンプの数(${stamps})を入れます。`,
  },
  typo
    ? {
        stmt: { kind: 'if', test: put('stamps', num(10)) },
        explain: '= が1つなので、比べていません。stamps の箱に 10 を入れてしまいます。入れた 10 が、そのまま if の答えになり、0 以外の数は「はい」として扱われるので、{ } の中へ進みます。',
      }
    : {
        stmt: { kind: 'if', test: same(name('stamps'), num(10)) },
        explain: '=== で、stamps の中身が 10 と等しいかを比べます。中身を見るだけで、箱は変えません。等しければ true(はい)で、{ } の中へ進みます。',
      },
  {
    stmt: { kind: 'call', name: 'プレゼントを渡す' },
    explain: 'プレゼントを渡す命令です。上の if が「はい」のときだけ、ここまで来ます。',
  },
  { stmt: { kind: 'close' }, explain: 'if の { } は、ここまでです。' },
]

/** ポイント。比べるつもりの if の中に、= が1つだけ */
export const points = (fixed = false): Line[] => [
  {
    stmt: { kind: 'let', name: 'points', value: num(120) },
    explain: 'points という箱を作り、お客さんのポイント 120 を入れます。入れたい場所なので、= で合っています。',
  },
  {
    stmt: { kind: 'let', name: 'message', value: str('ようこそ') },
    explain: 'message という箱を作り、画面に出す文「ようこそ」を入れます。ここも入れたい場所です。',
  },
  fixed
    ? {
        stmt: { kind: 'if', test: same(name('points'), num(0)) },
        explain: '=== で、points が 0 かを比べるだけです。120 は 0 ではないので「いいえ」。箱は 120 のままです。',
      }
    : {
        stmt: { kind: 'if', test: put('points', num(0)) },
        explain: 'ポイントが 0 かを比べたい場所なのに、= が1つです。points の箱に 0 を入れてしまい、120 は消えます。入れた 0 が if の答えになり、0 は「いいえ」として扱われるので、{ } の中は飛ばされます。',
      },
  {
    stmt: { kind: 'set', name: 'message', value: str('ポイントがありません') },
    explain: 'ポイントが 0 のときに、message の箱へ別の文を入れ直す場所です。入れたい場所なので、= で合っています。',
  },
  { stmt: { kind: 'close' }, explain: 'if の { } は、ここまでです。' },
]
