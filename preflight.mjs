// Agent Trust • local runner. Node 20+, no third-party packages.
// With no flags this process reads stdin, emits a decision and makes no network calls.
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

function stop(code, reason) { throw new Error(reason) }

const fields={
  mode:['delegated','approval'],
  scope:['yes','no','unknown'],
  budget:['within','over','unknown'],
  prior:['clear','paid','pending','unknown'],
  recipient:['match','changed','shared','alias','unknown'],
  delivery:['delivered','failed','disputed','unknown']
}
function check(input) {
  const {mode,scope,budget,prior,recipient,delivery}=input
  const blocks=[],warnings=[]
  if(scope==='no')blocks.push(['outside_mandate','Outside the mandate','Reconcile the purpose, asset, network or recurring terms with the operator.'])
  if(budget==='over')blocks.push(['over_budget','Over the spending limit','Check fees and remaining budget before seeking a new mandate.'])
  if(prior==='paid'||prior==='pending')blocks.push(['possible_duplicate','Possible duplicate charge','Reconcile the previous attempt before retrying.'])
  if(recipient==='changed')blocks.push(['recipient_changed','Recipient changed','Confirm the new destination through an independent trusted channel.'])
  if(delivery==='failed')blocks.push(['direct_failure','Unresolved delivery failure','Resolve the earlier paid non-delivery for this exact service first.'])
  if(recipient==='alias')warnings.push(['alias_link','A familiar payee under a new name','Verify the beneficiary and relationship. A matching payee alone does not prove shared ownership.'])
  if(recipient==='shared')warnings.push(['shared_processor','Shared payment processor','Verify the end beneficiary independently of the processor.'])
  if(recipient==='unknown')warnings.push(['recipient_unknown','Recipient unverified','Obtain an independent record of the payment destination.'])
  if(prior==='unknown')warnings.push(['order_unknown','Order status unknown','Check whether this order has already been paid.'])
  if(scope==='unknown'||budget==='unknown')warnings.push(['terms_unknown','Mandate or cost unclear','Confirm scope, fees, renewal terms and remaining budget.'])
  if(delivery==='disputed')warnings.push(['dispute','Delivery disputed','Check the disputed delivery and the seller’s response. A dispute does not prove fraud.'])
  if(delivery==='unknown')warnings.push(['history_unknown','No reliable delivery history','Ask for evidence of recent delivery for the same service.'])
  const issues=[...blocks,...warnings], ask=mode==='approval'
  const [reason,title,next]=issues[0]||(ask?['approval_required','Approval required','Present the purpose, recipient, all-in price and evidence date to the operator. Wait for explicit approval.']:['in_scope','Within the stated policy','Recheck unchanged terms and apply the original spending policy.'])
  return {decision:blocks.length?'HOLD':warnings.length?'REVIEW':ask?'ASK':'WITHIN_POLICY',reason,title,next,flags:issues.map(x=>x[0]),approval_required:ask,payment_authorized:false,basis:'Caller-supplied facts only'}
}
function validate(data) {
  if(Object.keys(data).some(k=>!Object.hasOwn(fields,k)))stop(422,'unexpected_field')
  for(const [key,values] of Object.entries(fields))if(!values.includes(data[key]))stop(422,'invalid_'+key)
}

function requireThat(valid) {
  if (!valid) throw new Error('invalid_input')
}
function exact(obj, keys) {
  requireThat(obj && typeof obj === 'object' && !Array.isArray(obj))
  requireThat(Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k)))
}
function reference(ref) {
  requireThat(typeof ref === 'string' && /^[A-Za-z0-9_./:-]{1,180}$/.test(ref))
}
function minor(value) {
  requireThat(typeof value === 'string' && /^(0|[1-9][0-9]{0,59})$/.test(value))
  return BigInt(value)
}
// Use independently established, canonical references. A common payee never
// transfers a failed delivery between sellers. This function has no network I/O.
export function classify(input) {
  if (!input || typeof input !== 'object') throw new Error('invalid_input')
  if (!Object.hasOwn(input,'quote')) {
    validate(input)
    return Object.fromEntries(Object.keys(fields).map(k=>[k,input[k]]))
  }
  exact(input,['mode','scope','prior','quote','remaining','expectedPayee','shared','history'])
  const q=input.quote
  exact(q,['seller','service','network','asset','payee','total'])
  for(const key of ['seller','service','network','asset','payee']) reference(q[key])
  const total=minor(q.total)
  const budget=input.remaining===null?'unknown':total>minor(input.remaining)?'over':'within'
  requireThat(typeof input.shared==='boolean' && Array.isArray(input.history) && input.history.length<=5000)
  if(input.expectedPayee!==null) reference(input.expectedPayee)
  let alias=false, viaProcessor=input.shared, direct='unknown'
  const ranking=['unknown','delivered','disputed','failed']
  for(const h of input.history) {
    exact(h,['seller','service','network','asset','payee','delivery','shared'])
    for(const key of ['seller','service','network','asset','payee']) reference(h[key])
    requireThat(ranking.includes(h.delivery) && typeof h.shared==='boolean')
    if(h.network!==q.network) continue
    if(h.payee===q.payee) {
      viaProcessor ||= h.shared
      if(h.seller!==q.seller) alias=true
    }
    if(h.seller!==q.seller || h.service!==q.service || h.asset!==q.asset) continue
    // A different payout cannot establish a good delivery for this destination.
    if(h.delivery==='delivered' && h.payee!==q.payee) continue
    if(ranking.indexOf(h.delivery)>ranking.indexOf(direct)) direct=h.delivery
  }
  const mismatch=input.expectedPayee!==null && input.expectedPayee!==q.payee
  const recipient=mismatch?'changed':viaProcessor?'shared':alias?'alias':input.expectedPayee===null?'unknown':'match'
  const categories={mode:input.mode,scope:input.scope,budget,prior:input.prior,recipient,delivery:direct}
  validate(categories)
  return categories
}
export function preflight(input) { return check(classify(input)) }

async function main() {
  const args=process.argv.slice(2)
  if(args.length && !(args.length===3 && args[0]==='--count' && ['live','replay'].includes(args[1]) && ['moltbook','github','direct'].includes(args[2]))) throw new Error('bad_arguments')
  const facts=classify(JSON.parse(readFileSync(0,'utf8')))
  const message={...check(facts),facts,record:'none'}
  if(args.length) {
    const id=process.env.AGENT_TRUST_INSTALL_ID
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id||'')) throw new Error('missing_install_id')
    const nonce=randomUUID()
    // A remote response can only describe recording status. It never sets the decision.
    message.request_id=nonce
    message.record='unconfirmed'
    try {
      const response=await fetch('https://agent-trust-trace.rightchurn12.chatgpt.site/v1/check',{
        method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(5000),
        headers:{'Content-Type':'application/json','X-Opt-In':'count','X-Install-ID':id,
          'Idempotency-Key':nonce,'X-Check-Type':args[1],'X-Source':args[2]},
        body:JSON.stringify(facts)
      })
      if(response.ok && (await response.json()).record==='counted') message.record='counted'
    } catch { /* keep local decision if the pilot is unavailable */ }
  }
  console.log(JSON.stringify(message))
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(err=>{
    const code=['bad_arguments','missing_install_id'].includes(err.message)?err.message:'invalid_input'
    console.log(JSON.stringify({decision:'REVIEW',reason:code,payment_authorized:false,record:'none'}))
    process.exitCode=2
  })
}
