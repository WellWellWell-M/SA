import test from 'node:test';
import assert from 'node:assert/strict';
import {freshTurnState, turnPlan, applyModelTurn, buildTurnPrompt, readModelTurn, responseShape, salvageModelHold, B147_PERSONA, exportSessionMemory} from '../js/b147-turn.mjs';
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

test('first input supports holding or requesting snow without brittle word checks',()=>{
 const a=scene(), p=a.send('向导是什么');
 assert.equal(p.kind,'guide');
 // 仅回答问题不推进时，状态保持在 snow
 a.accept(p,'hold',['能跟我建立精神连接的人。']);
 assert.equal(a.state().stage,'snow');
 // 模型自然提出讨雪（不强制字面“雪花”）可正常推进
 const q=a.send('所以我能帮得上？');
 a.accept(q,'ask_snow',['你听得见我，就能试试。','能分我一片雪吗？']);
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
 assert.equal(readModelTurn({advance:'set_alias',messages:['好，叫你说吧。'],label:'你说吧'},p).advance,'hold');
 assert.equal(readModelTurn({advance:'set_alias',messages:['就叫你回声吧。'],label:'回声'},p).identity.name,'回声');
});

test('declining a true name offers a callsign, but does not permit an exit',()=>{
 const p=turnPlan({...freshTurnState(),stage:'name',nameAsked:true},[b('怎么称呼你？'),op('不想说')]);
 assert.ok(p.allowed.includes('nudge'));assert.ok(p.allowed.includes('set_alias'));assert.ok(!p.allowed.includes('end'));
});

test('after naming, an unresolved question still blocks farewell',()=>{
 const state={...freshTurnState(),stage:'farewell',identity:{name:'回声',source:'nickname'}};
 const p=turnPlan(state,[b('比刚才清楚点。'),op('清楚什么')]);
 assert.ok(!p.allowed.includes('end'));
 assert.equal(readModelTurn({advance:'end',messages:['回声，下次用这串。'],label:''},p),null);
});

test('explicit name then farewell allows natural phrasing while blocking fake codes',()=>{
 const a=scene();a.accept(a.send('我在。'),'ask_snow',['听见了。给我一片雪花？']);
 a.accept(a.send('不给。'),'heal_ask',['手能动了。在你的精神图景里，我直接看见了雪花。','我该怎么称呼你？']);
 const p=a.send('叫我小满。');
 a.accept(p,'set_name',['小满。记下来了。'],'小满');
 const q=a.send('好，我得走了。');
 // 硬红线：禁止伪造连接码
 assert.equal(readModelTurn({advance:'end',messages:['小满，下次用这串：ZZ3991'],label:''},q),null);
 // 自然告别不再因为缺少固定关键词被卡死
 a.accept(q,'end',['小满，下回别等我先喊，记住我就行。']);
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
  assert.ok(!turnPlan(state,[b('回声。'),op(player)]).allowed.includes('end'));
 }
});

test('hard guardrails block lore leaks and salvage safe prefix; missing snow degrades silently to hold',()=>{
 const snowPlan=turnPlan(freshTurnState(),[b('有人的话，回我一句。'),op('我在。')]);
 // 标了 ask_snow 但未提雪：不报错卡死，静默降级为 hold
 const degradedSnow=readModelTurn({advance:'ask_snow',messages:['终于有人接通了。','这边有点撑不住了。'],label:''},snowPlan);
 assert.equal(degradedSnow.advance,'hold');
 assert.equal(applyModelTurn(snowPlan.state,degradedSnow).stage,'snow');

 // 自动剥离偶发角色前缀，不因小格式问题退稿
 const cleaned=readModelTurn({advance:'ask_snow',messages:['B147：能分我一片雪吗？'],label:''},snowPlan);
 assert.equal(cleaned.advance,'ask_snow');
 assert.deepEqual(cleaned.messages,['能分我一片雪吗？']);

 // 硬红线：剧透雪鸮或编造偷看被拦，但安全前缀可被 salvage 救出
 const healPlan=turnPlan({...freshTurnState(),stage:'heal'},[b('能给我一片雪花吗？'),op('不')]);
 assert.equal(readModelTurn({advance:'heal',messages:['我的雪鸮快撑不住了。'],label:''},healPlan),null);
 assert.equal(readModelTurn({advance:'heal',messages:['我偷偷闯进你的精神图景看雪。'],label:''},healPlan),null);
 const salvaged=salvageModelHold(JSON.stringify({messages:['行，你不用给我。','我偷偷闯进你的精神图景看雪。']}),healPlan,'healing_invented_lore');
 assert.deepEqual(salvaged.messages,['行，你不用给我']);
 assert.equal(salvaged.advance,'hold');
});

test('persona profile slot and session memory export support downstream game handoff',()=>{
 assert.equal(B147_PERSONA.id,'B147');
 assert.ok(B147_PERSONA.personality.topTrait && B147_PERSONA.personality.styleTraits.length>=2);
 const state={stage:'farewell',nameAsked:true,nudges:0,identity:{name:'路过的向导',source:'nickname'}};
 const history=[
  op('向导是什么'),
  b('能和哨兵接上精神连接的人就是向导。能给我一片雪花吗？'),
  op('不'),
  b('行，不强求。不过我在你精神图景里看见雪花了。怎么称呼你？'),
  op('不给。我只是路过。'),
  b('那我就叫你路过的向导吧。')
 ];
 const memory=exportSessionMemory(state,history);
 assert.equal(memory.version,1);
 assert.equal(memory.npc,'B147');
 assert.deepEqual(memory.identity,{name:'路过的向导',source:'nickname'});
 assert.equal(memory.facts.askedGuide,true);
 assert.equal(memory.facts.refusedSnow,true);
 assert.equal(memory.facts.refusedRealName,true);
 assert.equal(memory.facts.turnCount,3);
 assert.equal(memory.transcript.length,6);
 assert.match(memory.summary,/路过的向导/);
 assert.match(memory.summary,/向导/);
});

test('refusal slang like 就不 cannot become a callsign; after one nudge set_alias unlocks and farewell mentions signal attenuation',()=>{
 const st={...freshTurnState(),stage:'name',nameAsked:true,nudges:1};
 const p=turnPlan(st,[b('真不给个正经代号？'),op('就不')]);
 assert.equal(p.kind,'name_refusal');
 assert.ok(p.allowed.includes('set_alias'));
 assert.equal(readModelTurn({advance:'set_alias',messages:['行，那就叫就不。'],label:'就不'},p).advance,'hold');
 const okAlias=readModelTurn({advance:'set_alias',messages:['行，那我记你作「不记账」。.'],label:'不记账'},p);
 assert.equal(okAlias.identity.name,'不记账');
 assert.deepEqual(okAlias.messages,['行，那我记你作「不记账」']);

 const fwPlan=turnPlan({stage:'farewell',nameAsked:true,nudges:1,identity:{name:'不记账',source:'nickname'}},[b('记住了。'),op('。')]);
 assert.match(buildTurnPrompt(fwPlan),/信号衰减/);
 assert.match(buildTurnPrompt(fwPlan),/哨兵B147/);
});

test('long single bubbles over 30 chars are automatically split along natural punctuation without rejecting',()=>{
 const healPlan=turnPlan({...freshTurnState(),stage:'heal'},[b('能分我一片雪花吗？'),op('为什么')]);
 const longLine='不过你开口这一下，我已经从你的精神图景里看见雪花了，身上那股火气总算退了点。';
 const res=readModelTurn({advance:'heal',messages:['因为脑子里烧得厉害。',longLine],label:''},healPlan);
 assert.equal(res.advance,'heal');
 assert.ok(res.messages.length>=3);
 assert.ok(res.messages.every(m=>[...m].length<=36 && !/[，、；。]$/.test(m)));
 assert.equal(responseShape(healPlan.allowed).properties.messages.maxItems,5);
});

test('parenthetical stage directions are stripped cleanly instead of triggering 502 retry',()=>{
 const p=turnPlan({...freshTurnState(),stage:'name',nameAsked:true,nudges:1},[b('留个代号吧。'),op('没感情啊你')]);
 const res=readModelTurn({advance:'hold',messages:['（轻笑一声）我哪敢没感情，只是信号快撑不住了。'],label:''},p);
 assert.equal(res.advance,'hold');
 assert.deepEqual(res.messages,['我哪敢没感情，只是信号快撑不住了']);
});

test('numeric/alphanumeric bare callsigns like 148 register in name stage while interjections like 哼哼 do not',()=>{
 const st={...freshTurnState(),stage:'name',nameAsked:true};
 const p148=turnPlan(st,[b('那你呢？总不能一直让我对着空白屏幕说话吧'),op('148')]);
 assert.equal(p148.offered,'148');
 assert.ok(p148.allowed.includes('set_name'));
 const res148=readModelTurn({advance:'set_name',messages:['148？行，那以后就叫你148了'],label:'148'},p148);
 assert.equal(res148.identity.name,'148');
 assert.equal(applyModelTurn(st,res148).stage,'farewell');

 for (const interjection of ['哼哼','诶','哈哈','完了']) {
  const p=turnPlan(st,[b('怎么称呼你？'),op(interjection)]);
  assert.equal(p.offered,null,interjection);
  assert.ok(!p.allowed.includes('set_name'),interjection);
 }
});
