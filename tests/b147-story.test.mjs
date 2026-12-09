import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, decodeConnection, planConnection, SNOW_REVEAL, NAME_QUESTION, MAX_CONNECTION_TURNS } from '../js/connection.mjs';
import { buildStoryPrompt, readB147Reply, readB147Closing } from '../js/b147-voice.mjs';
const op=text=>({role:'operator',text});
const b=text=>({role:'sentinel',text});
test('refusal still triggers a direct sight of snow; a grounded callsign ends in two turns',()=>{
    const history=[op('不给。我就是路过。')];
    let flow=planConnection(history);
    assert.equal(flow.end,false);
    assert.equal(flow.reveal,true);
    assert.equal(flow.askName,true);
    assert.match(SNOW_REVEAL,/精神图景里，直接看见了雪花/);
    history.push(b(SNOW_REVEAL),b(NAME_QUESTION),op('名字不报。我得走了。'));
    flow=planConnection(history);
    assert.equal(flow.end,true);
    assert.equal(flow.askName,false);
    assert.deepEqual(flow.identity,{name:'路过',source:'nickname'});
    const code=decodeConnection(createConnection(flow.identity,history,2));
    assert.equal(code.version,2);
    assert.equal(code.turns.length,2);
    assert.match(code.turns[0].effect,/精神图景/);
});
test('curiosity can continue past turn four, remembering the spoken name',()=>{
    const history=[];
    const utterances=['我这儿又没下雪。','你真看见了？','我还想问，你还能看到别的吗？','叫我小满。你找到路了吗？','好，下次别一个人喊那么久。'];
    utterances.forEach((line,index)=>{
        history.push(op(line));
        const flow=planConnection(history);
        assert.equal(flow.end,index===4);
        assert.equal(flow.reveal,index===0);
        history.push(b(index===0?SNOW_REVEAL:'我听清了。'));
    });
    const flow=planConnection(history);
    assert.equal(flow.identity.name,'小满');
    assert.equal(decodeConnection(createConnection(flow.identity,history,2)).turns.length,5);
});
test('a specific nickname refusal is honored; an uncued acknowledgement is not a name',()=>{
    let flow=planConnection([op('我就是路过。别给我起外号，我先走了。')]);
    assert.deepEqual(flow.identity,{name:'向导',source:'anonymous'});
    assert.equal(flow.end,true);
    assert.equal(decodeConnection(createConnection(flow.identity,[op('不留名。')],2)).source,'anonymous');
    flow=planConnection([op('住手。'),b('我听见了。'),op('好点没')]);
    assert.equal(flow.name,null);
});
test('old tickets still decode; a wandering conversation has a guardrail',()=>{
    const who={name:'小满',source:'player'};
    assert.equal(decodeConnection(createConnection(who,[op('叫我小满。'),op('好'),op('好'),op('再见')])).version,undefined);
    const inputs=Array.from({length:MAX_CONNECTION_TURNS},()=>op('为什么？'));
    assert.equal(planConnection(inputs.slice(0,-1)).end,false);
    assert.equal(planConnection(inputs).end,true);
});
test('model receives the direct vision rule, not secret lore or the actual code',()=>{
    const h=[op('我不给你雪。')];
    assert.match(buildStoryPrompt('ask',h),/直接在对方的精神图景里看见雪花/);
    assert.doesNotMatch(buildStoryPrompt('ask',h),/雪鸮/);
    assert.deepEqual(readB147Reply('我在你的精神图景里看见雪花了。',h,false,true),['我在你的精神图景里看见雪花了。']);
    assert.equal(readB147Reply('谢谢你送给我的雪。',h,false,true),null);
    assert.equal(readB147Closing('下次用这串：AB1129',h,false,true),null);
    assert.equal(readB147Closing('下次用这串。',h,false,true),'下次用这串');
    assert.equal(readB147Closing('记住B147。下回用这串。',h,false,true),'记住B147。下回用这串');
});
