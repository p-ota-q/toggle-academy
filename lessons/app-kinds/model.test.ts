import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PEOPLE, STAY, WEB_DAY, fits, grants, openApp, storeAt, tryUpdate, usingOld, webStart } from './model.ts'

test('Web アプリは、開いた人から直した版を受け取り、開いたままの人も読み込み直すと届く', () => {
  let phones = webStart()
  assert.equal(usingOld(phones), 2, '朝から開いたままの2人だけが、古い版を使っている')
  assert.ok(phones.filter((p) => !p.open).every((p) => p.version === undefined), '閉じている端末には、何も入っていない')
  for (const e of WEB_DAY) phones = openApp(phones, e.who, '1.1')
  assert.equal(usingOld(phones), 0)
  assert.equal(phones.filter((p) => p.version === '1.1').length, 6)
  assert.equal(phones.filter((p) => !p.open).length, 2, '今日開かなかった2人は、次に開いたときに受け取る')
  assert.ok(WEB_DAY.some((e) => e.reload && e.who === 4), '開いたままの人は、読み込み直したときに受け取る')
})

test('ストアのアプリは、審査のあと、更新した人から入れかわり、1か月たっても2人に残る', () => {
  assert.equal(storeAt('review').store, '1.0', '審査の間、ストアは古い版を配る')
  assert.equal(storeAt('review').review, '1.1')
  assert.equal(usingOld(storeAt('review').phones.map((version) => ({ version }))), PEOPLE)
  const counts = (['morning', 'week', 'month'] as const).map((s) => storeAt(s).phones.filter((v) => v === '1.1').length)
  assert.deepEqual(counts, [3, 5, 6])
  const month = storeAt('month').phones
  assert.deepEqual(month.flatMap((v, i) => (v === '1.0' ? [i] : [])), Object.keys(STAY).map(Number))
})

test('端末の中の版を入れかえられるのは、持ち主の更新だけ', () => {
  const month = storeAt('month').phones
  assert.deepEqual(tryUpdate(month, 'maker'), month)
  assert.deepEqual(tryUpdate(month, 'store'), month)
  assert.ok(tryUpdate(month, 'owner').every((v) => v === '1.1'))
})

test('願いに合う作り方は、毎日の直しと通知なら PWA、Bluetooth ならストアのアプリだけ', () => {
  const daily = ['fast-fix', 'notify'] as const
  assert.deepEqual((['web', 'pwa', 'store'] as const).filter((k) => fits(k, [...daily])), ['pwa'])
  const printer = ['bluetooth', 'monthly-fix'] as const
  assert.deepEqual((['web', 'pwa', 'store'] as const).filter((k) => fits(k, [...printer])), ['store'])
  assert.equal(grants('store', 'fast-fix'), false)
})
