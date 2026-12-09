import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, decodeConnection, planConnection, identityNote, addressFarewell, ALIAS_OFFER, SNOW_REQUEST, HEAL_NOTICE, SNOW_REVEAL, NAME_QUESTION } from '../js/connection.mjs';
import { buildStoryPrompt, readB147Reply, readB147Closing, formatB147Closing } from '../js/b147-voice.mjs';
const op=text=>({role:'operator',text});
const b=text=>({role:'sentinel',text});
function route() {
    const history=[];
    let identity=null;
    const send=text=>{
        history.push(op(text));
        const step=planConnection(history, identity);
        if(step.requestSnow) history.push(b(SNOW_REQUEST));
        if(step.reveal) history.push(b(HEAL_NOTICE),b(SNOW_REVEAL));
        if(step.askName) history.push(b(NAME_QUESTION));
        if(step.retryName) history.push(b(step.retryName));
        if(step.establish) { identity=step.identity; history.push(b(identityNote(identity))); }
        return step;
    };
    return {history,send};
}
test('first reply requests snow; only the next reply heals, then shows the vision and asks the name',()=>{
    const r=route();
    const first=r.send('我在。');
    assert.equal(first.requestSnow,true);
    assert.equal(first.reveal,false);
    assert.equal(first.askName,false);
    assert.equal(first.end,false);
    const second=r.send('不给。我就是路过。');
    assert.equal(second.reveal,true);
    assert.equal(second.askName,true);
    assert.equal(second.end,false);
    assert.deepEqual(r.history.slice(-3),[b(HEAL_NOTICE),b(SNOW_REVEAL),b(NAME_QUESTION)]);
    const third=r.send('名字不报。我得走了。');
    assert.equal(third.end,false);
    assert.equal(third.establish,true);
    assert.equal(third.retryName,null);
    assert.deepEqual(third.identity,{name:'路过',source:'nickname'});
    assert.equal(r.send('好，再见。').end,true);
    assert.equal(decodeConnection(createConnection(third.identity,r.history,2)).turns.length,4);
});
test('a conversation with follow-up does not finish before the name beat',()=>{
    const r=route();
    r.send('我在。');
    assert.equal(r.send('你为什么要雪花？').askName,false);
    assert.equal(r.send('你真能看到我的精神图景吗？').askName,false);
    let step=r.send('你还能看到别的吗？');
    assert.equal(step.end,false);
    assert.equal(step.askName,true);
    step=r.send('小满。你找到路了吗？');
    assert.equal(step.name,'小满');
    assert.equal(step.end,false);
    assert.equal(r.send('好，下次再见。').end,true);
});
test('two ambiguous replies get distinct nudges before a grounded callsign',()=>{
    const r=route();
    r.send('有人。我在路上。');
    r.send('不给，我就是路过。');
    const one=r.send('你猜。');
    const two=r.send('怎么还猜不着？');
    assert.ok(one.retryName && two.retryName && one.retryName!==two.retryName);
    assert.equal(one.end,false);
    assert.equal(two.end,false);
    const done=r.send('少打听。');
    assert.equal(done.end,false);
    assert.equal(done.establish,true);
    assert.equal(done.identity.name,'路过');
    assert.equal(r.send('行。').end,true);
});
test('trying to leave on the first reply cannot skip the snow and identity turns',()=>{
    const r=route();
    assert.equal(r.send('我先走了。').end,false);
    const second=r.send('不了，我得走了。');
    assert.equal(second.end,false);
    assert.equal(second.reveal,true);
    assert.equal(second.askName,true);
    assert.equal(r.send('不要给我起外号，我得走了。').identity.source,'anonymous');
});
test('even a sustained question route has time for two nudges and ends on eight after reconfirming the callsign',()=>{
    const r=route();
    for (let i=1;i<=7;i++) assert.equal(r.send('为什么？').end,false,`turn ${i}`);
    assert.equal(r.send('为什么？').end,true);
});
test('old tickets and the model guard still work',()=>{
    const h=[op('我不给你雪。'),op('好'),op('再见'),op('晚安')];
    assert.equal(decodeConnection(createConnection({name:'小满',source:'player'},h)).version,undefined);
    assert.match(buildStoryPrompt('ask',h),/直接在对方的精神图景里看见雪花/);
    assert.doesNotMatch(buildStoryPrompt('ask',h),/雪鸮/);
    assert.equal(readB147Reply('谢谢你送给我的雪。',h,false,true),null);
    assert.equal(readB147Closing('下次用这串：AB1129',h,false,true),null);
    assert.equal(readB147Closing('记住B147。下回用这串。',h,false,true),'记住B147。下回用这串');
});

test('the exact user report never starts a farewell until a real callsign is chosen',()=>{
    const r=route();
    r.send('我在。');
    r.send('不给。我就是路过。');
    const refused=r.send('不想说');
    assert.equal(refused.end,false);
    assert.equal(refused.establish,false);
    assert.equal(refused.retryName,ALIAS_OFFER);
    const chosen=r.send('你定吧。');
    assert.equal(chosen.establish,true);
    assert.equal(chosen.end,false);
    assert.equal(chosen.identity.name,'路过');
    assert.equal(r.history.at(-1).text,'那我记你作「路过」。');
    assert.equal(r.send('好。').end,true);
});
test('a player may choose a callsign after declining the real name',()=>{
    const r=route();
    r.send('我在。');
    r.send('没有雪。');
    r.send('不想说。');
    const chosen=r.send('叫我小满。');
    assert.deepEqual(chosen.identity,{name:'小满',source:'player'});
    assert.equal(chosen.establish,true);
    assert.equal(chosen.end,false);
    assert.equal(r.send('回头见。').end,true);
});

test('farewell directly addresses the confirmed callsign and never asks for a name again',()=>{
    const who={name:'回声',source:'nickname'};
    const fromReport='不用报名。想找我就留着这串';
    assert.equal(formatB147Closing(addressFarewell(fromReport,who),'ZZ4816'),
        '回声，信号快断了。下回想找我，就用这串：ZZ4816');
    assert.equal(addressFarewell(null,who),'回声，信号快断了。下回想找我，就用这串');
    assert.equal(addressFarewell('「回声」，替我留着灯。下回用这串',who),'回声，替我留着灯。下回用这串');
    assert.equal(addressFarewell('灯还亮着。下回找我用这串',{name:'小满',source:'player'}),'小满，灯还亮着。下回找我用这串');
    assert.equal(addressFarewell('灯还亮着。下回用这串',{name:'匿名向导',source:'anonymous'}),'灯还亮着。下回用这串');
});
