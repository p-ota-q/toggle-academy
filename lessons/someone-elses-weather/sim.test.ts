import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer, clock, countAt, dayOpens, forecastReply, limitReachedAt, missing, ON_OPEN, weatherText } from './sim.ts'

test('形が同じなら、アプリはそのまま読める', () => {
  assert.deepEqual(weatherText(forecastReply('old')), { weather: '雨', temp: '18℃', rain: '60%' })
  assert.deepEqual(missing(forecastReply('old')), [])
})

test('名前が変わると、アプリが読む気温は undefined になる。ほかの名前は読める', () => {
  const shown = weatherText(forecastReply('new'))
  assert.equal(shown.temp, 'undefined℃')
  assert.equal(shown.weather, '雨')
  assert.equal(shown.rain, '60%')
  assert.deepEqual(missing(forecastReply('new')), ['temp'])
  // 届いたレスポンスには、気温そのものは入っている
  assert.equal(forecastReply('new').temperature, 18)
})

test('止まった相手だけが答えない', () => {
  assert.equal(answer('map', { down: 'map' }), 'silent')
  assert.equal(answer('weather', { down: 'map' }), 'reply')
  assert.equal(answer('own', { down: 'map' }), 'reply')
})

test('開くときには、支払いの会社にリクエストを送らない', () => {
  assert.ok(!ON_OPEN.includes('pay'))
  assert.deepEqual(ON_OPEN, ['weather', 'map', 'own'])
})

test('上限まで使い切ると、天気の会社だけが断る', () => {
  assert.equal(answer('weather', { limit: 100, used: 99 }), 'reply')
  assert.equal(answer('weather', { limit: 100, used: 100 }), 'refused')
  assert.equal(answer('map', { limit: 100, used: 100 }), 'reply')
})

test('1日に300回開かれると、昼前に100回を使い切り、夕方は断られる', () => {
  const opens = dayOpens()
  assert.equal(opens.length, 300)
  const reached = limitReachedAt(100, opens)
  assert.ok(reached !== undefined && reached > 9 * 60 && reached < 13 * 60, `上限に届いた時刻 ${reached}`)
  const evening = countAt(18 * 60, 100, opens)
  assert.equal(evening.used, 100)
  assert.ok(evening.refused > 100)
  assert.equal(countAt(6 * 60, 100, opens).used, 0)
})

test('時刻の書き方', () => {
  assert.equal(clock(6 * 60), '6:00')
  assert.equal(clock(11 * 60 + 5), '11:05')
})
