import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {transcriptWindow} from '../js/b147-voice.mjs';
import {freshTurnState,turnPlan,readModelTurn,buildTurnPrompt,isReplyRevision,replyRevisionNote} from '../js/b147-turn.mjs';
const op=text=>({role:'operator',text}), b=text=>({role:'sentinel',text});
const history=[op('在。'),b('回什么都行，能出个声就挺好了。'),b('不过……要是方便的话，能顺着连接分我一片雪花么？就一片。'),op('不')];
const state={...freshTurnState(),stage:'heal'};
const reply={messages:['好，不用递给我。','手能动了。我是在你的精神图景里直接看见雪花的。'],advance:'heal',label:''};
const src=readFileSync(new URL('../js/b147-chat-system.js',import.meta.url),'utf8');
const begin=src.indexOf('async function fetchModelTurn(');
const end=src.indexOf('let retryRow',begin);
function fetchHarness(results,onPreviewPage=true) {
 const calls=[];
 const context={Date,URL,AbortSignal,location:{origin:'https://wellwellwell-m.github.io',pathname:'/SA/model-preview/'},
  document:{querySelector:()=>({content:'https://fixture.invalid/reply'})},state:{turnState:state},onPreviewPage,
  transcriptWindow,readModelTurn,buildTurnPrompt,isReplyRevision,replyRevisionNote,
  fetch:async (_url,options)=>{calls.push(JSON.parse(options.body));return results.shift();}};
 vm.createContext(context);vm.runInContext(src.slice(begin,end),context);
 return {calls,send:(plan=turnPlan(state,history))=>context.fetchModelTurn(plan,history)};
}
test('one character gets passed verbatim; the snow request, not the word alone, supplies the context',()=>{
 const plan=turnPlan(state,history);
 assert.equal(plan.last,'不');
 assert.equal(plan.kind,'snow_refusal');
 assert.deepEqual(plan.allowed,['hold','heal','heal_ask']);
 assert.match(buildTurnPrompt(plan),/这句拒绝的是送雪/);
 assert.ok(readModelTurn(reply,plan));
 assert.equal(turnPlan({...freshTurnState(),stage:'name',nameAsked:true},[b('我怎么称呼你？'),op('不')]).kind,'name_refusal');
});
test('only the model draft is corrected, once, with exactly the same player history',async()=>{
 const rejected=Response.json({error:'invalid_dialogue',reason:'healing_sight'},{status:502});
 const rebuilt=Response.json({turn:reply});
 const run=fetchHarness([rejected,rebuilt]);
 const result=await run.send();
 assert.equal(result.advance,'heal');
 assert.equal(run.calls.length,2);
 assert.equal(run.calls[1].revision,'healing_sight');
 assert.deepEqual(run.calls[0].history,run.calls[1].history);
 assert.equal(run.calls[1].history.at(-1).text,'不');
 assert.equal(history.filter(x=>x.text==='不').length,1);
 assert.match(replyRevisionNote(run.calls[1].revision),/改自己的回复策略/);
});
test('a network failure and a budget limit are not a rejected model draft and do not trigger paid rewrites',async()=>{
 const timeout=fetchHarness([Response.json({error:'model_unavailable'},{status:503})]);
 await assert.rejects(timeout.send(),/unavailable/);assert.equal(timeout.calls.length,1);
 const empty=fetchHarness([new Response(null,{status:429})]);
 await assert.rejects(empty.send(),/budget/);assert.equal(empty.calls.length,1);
 const rejected=()=>Response.json({error:'invalid_dialogue',reason:'healing_sight'},{status:502});
 const twice=fetchHarness([rejected(),rejected()]);
 await assert.rejects(twice.send(),/draft/);assert.equal(twice.calls.length,2);
});

test('healing trusts natural positive phrasing and degrades explicit negation to hold',()=>{
 const plan=turnPlan(state,history);
 const sample=messages=>readModelTurn({messages,advance:'heal',label:''},plan);
 assert.equal(sample(['不用递过来。雪就在你的精神图景里，我直接看见了。','手现在能动了。']).advance,'heal');
 assert.equal(sample(['其实在你回复的那一刻，我就已经在你的精神图景里看见它了。','我已经很久没有接受过疏导了。']).advance,'heal');
 assert.equal(sample(['我没看到你精神图景里的雪。']).advance,'hold');
});

test('public browser does not multiply the retries already performed by the server',async()=>{
 const run=fetchHarness([Response.json({error:'invalid_dialogue',reason:'healing_sight'},{status:502})],false);
 await assert.rejects(run.send(),/draft/);
 assert.equal(run.calls.length,1);
 assert.equal(run.calls[0].lane,'public');
});
