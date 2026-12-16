import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {preflight,classify} from './preflight.mjs'
const fixture=()=>JSON.parse(readFileSync(new URL('example.json',import.meta.url),'utf8'))
const success=()=>{
  const x=fixture()
  x.history[0].seller=x.quote.seller
  x.history[0].delivery='delivered'
  return x
}
test('another seller cannot inherit the original delivery failure',()=>{
  const x=fixture()
  assert.equal(classify(x).delivery,'unknown')
  assert.equal(preflight(x).reason,'alias_link')
  assert.equal(preflight(x).decision,'REVIEW')
  assert.ok(!JSON.stringify(preflight(x)).includes(x.quote.seller))
})
test('an intermediary is not identity evidence',()=>{
  const x=fixture()
  x.history[0].shared=true
  assert.equal(preflight(x).reason,'shared_processor')
})
test('a different network breaks a match',()=>{
  const x=fixture()
  x.history[0].network='other'
  assert.deepEqual(preflight(x).flags,['history_unknown'])
})
test('direct verified non-delivery blocks this service',()=>{
  const x=success()
  x.history[0].delivery='failed'
  assert.equal(preflight(x).reason,'direct_failure')
  x.history[0].service='another-service'
  assert.equal(preflight(x).decision,'REVIEW')
})
test('a changed recipient blocks even if there is history',()=>{
  const x=success()
  x.quote.payee='new-destination'
  assert.equal(preflight(x).reason,'recipient_changed')
})
test('a valid prior delivery needs an independent destination',()=>{
  const x=success()
  x.expectedPayee=null
  assert.equal(preflight(x).decision,'REVIEW')
})
test('approval is preserved across all outcomes',()=>{
  const x=success()
  assert.equal(preflight(x).decision,'WITHIN_POLICY')
  assert.equal(preflight(x).payment_authorized,false)
  x.mode='approval'
  assert.equal(preflight(x).decision,'ASK')
  x.prior='pending'
  assert.equal(preflight(x).decision,'HOLD')
  assert.equal(preflight(x).approval_required,true)
})
test('large integer amounts remain exact',()=>{
  const x=success()
  x.remaining='9007199254740992'
  x.quote.total='9007199254740993'
  assert.equal(preflight(x).reason,'over_budget')
  x.quote.total='1.5'
  assert.throws(()=>preflight(x))
})
test('extra or malformed input is rejected',()=>{
  assert.throws(()=>classify({...fixture(),url:'unexpected'}))
  assert.throws(()=>classify({...classify(success()),mode:'other'}))
  assert.throws(()=>classify({...classify(success()),payee:'extra'}))
})
test('every combination keeps authorization false',()=>{
  for(const mode of ['delegated','approval'])
  for(const scope of ['yes','no','unknown'])
  for(const budget of ['within','over','unknown'])
  for(const prior of ['clear','paid','pending','unknown'])
  for(const recipient of ['match','changed','shared','alias','unknown'])
  for(const delivery of ['delivered','failed','unknown','disputed']) {
    const v=preflight({mode,scope,budget,prior,recipient,delivery})
    assert.equal(v.payment_authorized,false)
    if(mode==='approval') assert.notEqual(v.decision,'WITHIN_POLICY')
    if(v.decision==='WITHIN_POLICY') assert.deepEqual([mode,scope,budget,prior,recipient,delivery],['delegated','yes','within','clear','match','delivered'])
  }
})
