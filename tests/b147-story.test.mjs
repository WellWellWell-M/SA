import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, decodeConnection, planConnection, SNOW_REQUEST, HEAL_NOTICE, SNOW_REVEAL, NAME_QUESTION } from '../js/connection.mjs';
import { buildStoryPrompt, readB147Reply, readB147Closing } from '../js/b147-voice.mjs';
const op=text=>({role:'operator',text});
const b=text=>({role:'sentinel',text});
function route() {
    const history=[];
    const send=text=>{
        history.push(op(text));
        const step=planConnection(history);
        if(step.requestSnow) history.push(b(SNOW_REQUEST));
        if(step.reveal) history.push(b(HEAL_NOTICE),b(SNOW_REVEAL));
        if(step.askName) history.push(b(NAME_QUESTION));
        if(step.retryName) history.push(b(step.retryName));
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
    assert.equal(third.end,true);
    assert.equal(third.retryName,null);
    assert.deepEqual(third.identity,{name:'路过',source:'nickname'});
    assert.equal(decodeConnection(createConnection(third.identity,r.history,2)).turns.length,3);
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
    assert.equal(done.end,true);
    assert.equal(done.identity.name,'路过');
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
test('even a sustained question route has time for two nudges and ends by seven',()=>{
    const r=route();
    for (let i=1;i<=6;i++) assert.equal(r.send('为什么？').end,false,`turn ${i}`);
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
