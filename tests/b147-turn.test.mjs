import test from 'node:test';
import assert from 'node:assert/strict';
import {freshTurnState, turnPlan, applyModelTurn, buildTurnPrompt, readModelTurn, responseShape, salvageModelHold} from '../js/b147-turn.mjs';
const op=text=>({role:'operator',text}), b=text=>({role:'sentinel',text});
function scene(){
 const history=[b('有人的话，回我一句。')];
 let state=freshTurnState();
 return {
  send(text){history.push(op(text));return turnPlan(state,history);},
  accept(plan,advance,messages,label=''){const result=readModelTurn({advance,messages,label},plan);assert.ok(result,JSON.stringify({advance,messages,label,allowed:plan.allowed}));state=applyModelTurn(state,result);history.push(...messages.map(b));return result;},
  state:()=>state,
 };
}
test('first input receives an answer before the model requests snow; no transition if it only answers',()=>{
 const a=scene(), p=a.send('向导是什么');
 assert.equal(p.kind,'guide');
 assert.equal(readModelTurn({advance:'ask_snow',messages:['听见了。','能给我一片雪花吗？'],label:''},p),null);
 a.accept(p,'hold',['能跟我建立精神连接的人。']);
 assert.equal(a.state().stage,'snow');
 const q=a.send('所以我能帮得上？');
 a.accept(q,'ask_snow',['你听得见我，就能试试。','能给我一片雪花吗？']);
 assert.equal(a.state().stage,'heal');
});
test('repair delays progress, confusion invites an explanation not an imposed name question',()=>{
 const a=scene(); a.accept(a.send('向导是什么'),'ask_snow',['能跟我建立精神连接的人。','能给我一片雪花吗？']);
 const repair=a.send('你他妈看到我的问题了吗');
 assert.deepEqual(repair.allowed,['hold']);
 assert.match(buildTurnPrompt(repair),/向导是什么/);
 a.accept(repair,'hold',['看到了。我说的是能跟我接上精神连接的人。']);
 assert.equal(a.state().stage,'heal');
 const confused=a.send('什么鬼'); assert.deepEqual(confused.allowed,['hold','heal']);
 a.accept(confused,'heal',['手能动了。我在你的精神图景里直接看见了雪花。']);
 assert.equal(a.state().stage,'name');
});
test('delegating a nickname cannot become a literal name',()=>{
 const p=turnPlan({...freshTurnState(),stage:'name',nameAsked:true},[b('怎么称呼你？'),op('你说吧')]);
 assert.equal(p.kind,'delegate');assert.equal(p.offered,null);
 assert.equal(readModelTurn({advance:'set_name',messages:['好，叫你说吧。'],label:'你说吧'},p),null);
 assert.equal(readModelTurn({advance:'set_alias',messages:['好，叫你说吧。'],label:'你说吧'},p),null);
 assert.equal(readModelTurn({advance:'set_alias',messages:['就叫你回声吧。'],label:'回声'},p).identity.name,'回声');
});
test('declining a true name offers a callsign, but does not permit an exit',()=>{
 const p=turnPlan({...freshTurnState(),stage:'name',nameAsked:true},[b('怎么称呼你？'),op('不想说')]);
 assert.ok(p.allowed.includes('nudge'));assert.ok(!p.allowed.includes('end'));assert.ok(!p.allowed.includes('set_alias'));
});
test('after naming, an unresolved question still blocks farewell',()=>{
 const state={...freshTurnState(),stage:'farewell',identity:{name:'回声',source:'nickname'}};
 const p=turnPlan(state,[b('比刚才清楚点。'),op('清楚什么')]);
 assert.deepEqual(p.allowed,['hold']);
 assert.equal(readModelTurn({advance:'end',messages:['回声，下次用这串。'],label:''},p),null);
});
test('explicit name then farewell uses the name in the model line and no made-up code',()=>{
 const a=scene();a.accept(a.send('我在。'),'ask_snow',['听见了。给我一片雪花？']);
 a.accept(a.send('不给。'),'heal_ask',['手能动了。在你的精神图景里，我直接看见了雪花。','我该怎么称呼你？']);
 const p=a.send('叫我小满。');
 a.accept(p,'set_name',['小满。记下来了。'],'小满');
 const q=a.send('好，我得走了。');
 assert.equal(readModelTurn({advance:'end',messages:['下次用这串。'],label:''},q),null);
 assert.equal(readModelTurn({advance:'end',messages:['小满，下次用这串：ZZ3991'],label:''},q),null);
 a.accept(q,'end',['小满，下回别等我先喊。想接线就用这串。']);
 assert.ok(responseShape(q.allowed).properties.advance.enum.includes('end'));
});

test('the same refusal routes by what B147 last asked for',()=>{
 const phrase='不给。我只是路过。';
 const nicked={...freshTurnState(),stage:'name',nameAsked:true};
 const named=turnPlan(nicked,[b('我怎么称呼你？'),op(phrase)]);
 assert.equal(named.kind,'name_refusal');
 assert.deepEqual(named.allowed,['hold','nudge','set_alias']);
 assert.match(buildTurnPrompt(named),/是在拒绝留名，不是在谈雪/);
 assert.ok(readModelTurn({advance:'nudge',messages:['真的不给吗？','可我真的很想知道。'],label:''},named));
 assert.ok(readModelTurn({advance:'set_alias',messages:['不说也行。那就叫你路过的向导吧。'],label:'路过的向导'},named));
 const snow=turnPlan({...freshTurnState(),stage:'heal'},[b('能给我一片雪花吗？'),op(phrase)]);
 assert.notEqual(snow.kind,'name_refusal');
 assert.ok(!snow.allowed.includes('nudge')&&!snow.allowed.includes('set_alias'));
 assert.ok(readModelTurn({advance:'heal',messages:['不给也没关系。我直接在你的精神图景里瞥见了一片雪。'],label:''},snow));
});

test('an explicit desire to continue blocks farewell, even without a question mark',()=>{
 const state={...freshTurnState(),stage:'farewell',identity:{name:'回声',source:'nickname'}};
 for(const player of ['等等，我还有事要跟你说。','我还想聊。','先别挂。']) {
  assert.deepEqual(turnPlan(state,[b('回声。'),op(player)]).allowed,['hold']);
 }
});

test('equivalent descriptions of the mental image pass; a safe draft can speak without advancing',()=>{
 const plan=turnPlan({...freshTurnState(),stage:'heal'},[b('能给我一片雪花吗？'),op('不')]);
 assert.ok(readModelTurn({advance:'heal',messages:['我在你的意识里直接看见了雪。手现在能动了。'],label:''},plan));
 const draft=JSON.stringify({advance:'heal_ask',messages:['行，你不用给我。','我手现在能动了。','我怎么称呼你？'],label:''});
 const hold=salvageModelHold(draft,plan,'healing_scene');
 assert.deepEqual(hold.messages,['行，你不用给我。','我手现在能动了。']);
 assert.equal(hold.advance,'hold');
 assert.equal(applyModelTurn(plan.state,hold).stage,'heal');
 assert.equal(salvageModelHold(JSON.stringify({messages:['我偷偷闯进你的精神图景看雪。','下回接线用这串。']}),plan,'healing_invented_lore'),null);
});
