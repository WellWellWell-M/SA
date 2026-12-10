import test from 'node:test';
import assert from 'node:assert/strict';
import {
    freshTurnState,
    validTurnState,
    turnPlan,
    buildTurnPrompt,
    readModelTurn,
    applyModelTurn,
    exportSessionMemory,
    applyConnectionCode
} from '../js/b147-turn.mjs';
import { transcriptWindow } from '../js/b147-voice.mjs';
import { createConnection, decodeConnection } from '../js/connection.mjs';

const op = text => ({ role: 'operator', text });
const b = text => ({ role: 'sentinel', text });

function makeSession() {
    const history = [
        b('哨兵B147，请求与向导连接。'),
        b('重复，哨兵B147，请求与向导连接。'),
        b('……有人吗？'),
        b('没有的话算了，我也就试试')
    ];
    let state = freshTurnState();
    return {
        history,
        state: () => state,
        send(text) {
            history.push(op(text));
            // Mirror frontend windowing + Worker 40-message / 16KB contract
            const recent = transcriptWindow(history, 36, 15);
            assert.ok(recent.length <= 40, `window exceeded Worker max 40: ${recent.length}`);
            const bytes = new TextEncoder().encode(JSON.stringify({ phase: 1, turn: state, history: recent })).byteLength;
            assert.ok(bytes <= 16384, `payload exceeded Worker 16KB limit: ${bytes}`);
            return { plan: turnPlan(state, history), recent };
        },
        reply(plan, advance, messages, label = '') {
            const parsed = readModelTurn({ advance, messages, label }, plan);
            assert.ok(parsed, `readModelTurn rejected ${JSON.stringify({ advance, messages, label, allowed: plan.allowed })}`);
            state = applyModelTurn(state, parsed);
            assert.ok(validTurnState(state), `invalid turn state: ${JSON.stringify(state)}`);
            for (const m of parsed.messages) history.push(b(m));
            return parsed;
        }
    };
}

// ==================== 1. 长对话记忆不丢失（前端窗口 + Worker 契约） ====================
test('Group 1: long multi-turn conversation retains early turns and confirmed callsign inside transcriptWindow', () => {
    const s = makeSession();
    let { plan } = s.send('你到底想不想连接');
    s.reply(plan, 'ask_snow', ['当然想啊', '信号不太稳', '你能不能送我一片雪花？', '就是突然想看雪']);

    ({ plan } = s.send('不行'));
    assert.equal(plan.kind, 'snow_refusal');
    s.reply(plan, 'heal_ask', ['不给也没关系', '我在你的精神图景里看见雪花了', '外面的麻烦突然不算什么了', '怎么称呼你？']);

    ({ plan } = s.send('你怎么称呼'));
    assert.equal(plan.kind, 'question');
    s.reply(plan, 'hold', ['我叫B147', '那你呢？总不能一直对着空白屏幕说话吧']);

    // Bare numeric callsign 148 registers cleanly and advances to farewell
    ({ plan } = s.send('148'));
    assert.equal(plan.offered, '148');
    assert.ok(plan.allowed.includes('set_name'));
    s.reply(plan, 'set_name', ['148？排在我后面啊', '那以后我就叫你148了'], '148');
    assert.equal(s.state().stage, 'farewell');
    assert.equal(s.state().identity.name, '148');

    // Multiple follow-up questions & reactions keep 148 and early turns in window
    for (const [playerLine, botLines] of [
        ['你还在别的频道？', ['没有，就你这一个', '只是这边信号不太稳']],
        ['你有其他向导吗', ['没有，真就你一个', '平时出任务都是自己扛着']],
        ['你到底在哪儿？', ['具体位置现在没法说', '等信号稳一点再聊']]
    ]) {
        const turn = s.send(playerLine);
        assert.ok(turn.recent.some(m => m.role === 'operator' && m.text === '148'), '148 dropped from window');
        assert.ok(turn.recent.some(m => m.role === 'operator' && m.text === '你到底想不想连接'), 'Turn 1 dropped from window');
        s.reply(turn.plan, 'hold', botLines);
    }

    const finalTurn = s.send('好吧');
    assert.ok(finalTurn.plan.allowed.includes('end'));
    assert.ok(finalTurn.recent.some(m => m.role === 'operator' && m.text === '148'));
    s.reply(finalTurn.plan, 'end', ['信号开始衰减了，得先断开', '记住我，我是哨兵B147', '以后想找我可以用这个连接代号：']);

    const memory = exportSessionMemory(s.state(), s.history);
    assert.equal(memory.identity.name, '148');
    assert.equal(memory.facts.refusedSnow, true);
    const ticket = createConnection(s.state().identity, s.history, 2);
    assert.equal(decodeConnection(ticket).name, '148');
});

// ==================== 2. 主线推进 & 怪招输入（不跳步、不卡死） ====================
test('Group 2: system-error roleplay completes all 4 stages smoothly without deadlock', () => {
    const s = makeSession();
    let { plan } = s.send('连接成功。');
    s.reply(plan, 'ask_snow', ['居然真连上了？', '能不能送我一片雪花？']);

    ({ plan } = s.send('赠送失败。'));
    s.reply(plan, 'heal_ask', ['失败也没关系，我在你精神图景里看见雪花了', '我该怎么称呼你？']);

    ({ plan } = s.send('取名失败。'));
    s.reply(plan, 'nudge', ['连称呼都要报错啊？', '那我拿「取名失败」当你的代号怎么样？']);

    ({ plan } = s.send('代号有误。'));
    assert.ok(plan.allowed.includes('set_alias'));
    s.reply(plan, 'set_alias', ['有误也没法改了，我就叫你取名失败了'], '取名失败');
    assert.equal(s.state().stage, 'farewell');

    ({ plan } = s.send('。'));
    assert.ok(plan.allowed.includes('end'));
    s.reply(plan, 'end', ['信号开始衰减了', '我是哨兵B147', '下次联系可以用这个连接代号：']);
});

// ==================== 3. 称呼与代号全边界 ====================
test('Group 3: bare callsigns (Han/numeric/alphanumeric/English) register while non-names are blocked', () => {
    const st = { ...freshTurnState(), stage: 'name', nameAsked: true };
    for (const valid of ['小满', '148', 'K7', 'Alice', 'A-09']) {
        const p = turnPlan(st, [b('怎么称呼你？'), op(valid)]);
        assert.equal(p.offered, valid, `expected ${valid} to register as offered`);
        assert.ok(p.allowed.includes('set_name'));
    }
    for (const nonName of ['就不', '不给', '不想说', '你说吧', '随便', '哼哼', '诶', '哈哈', '完了', '嗯', '算了']) {
        const p = turnPlan(st, [b('怎么称呼你？'), op(nonName)]);
        assert.equal(p.offered, null, `expected ${nonName} NOT to register as offered`);
        assert.ok(!p.allowed.includes('set_name'));
    }

    const noAliasPlan = turnPlan(st, [b('留个代号吧？'), op('不要给我起任何代号')]);
    assert.equal(noAliasPlan.kind, 'no_alias');
    assert.ok(noAliasPlan.allowed.includes('set_alias'));
    assert.equal(readModelTurn({ advance: 'set_alias', messages: ['那叫你雪影'], label: '雪影' }, noAliasPlan).advance, 'hold');
    const neutral = readModelTurn({ advance: 'set_alias', messages: ['好，那就叫你向导'], label: '向导' }, noAliasPlan);
    assert.deepEqual(neutral.identity, { name: '向导', source: 'anonymous' });
});

// ==================== 4. 拒绝、纠错、困惑与质疑路由 ====================
test('Group 4: contextual refusal, repair (even with profanity), confusion, contradiction, and continuation', () => {
    // Same "不给" routes differently in heal vs name
    const healRefusal = turnPlan({ ...freshTurnState(), stage: 'heal' }, [b('送我一片雪花？'), op('不给')]);
    assert.equal(healRefusal.kind, 'snow_refusal');
    const nameRefusal = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('不给')]);
    assert.equal(nameRefusal.kind, 'name_refusal');

    // Mild profanity inside a repair complaint still routes to repair, NOT hostile
    const repairPlan = turnPlan({ ...freshTurnState(), stage: 'heal' }, [op('向导是什么'), b('送我一片雪花？'), op('你他妈看到我的问题了吗')]);
    assert.equal(repairPlan.kind, 'repair');
    assert.deepEqual(repairPlan.allowed, ['hold']);
    assert.match(buildTurnPrompt(repairPlan), /向导是什么/);

    // Contradiction / confusion / continuation block farewell before stalling cap
    const fwState = { ...freshTurnState(), stage: 'farewell', identity: { name: '小满', source: 'player' } };
    for (const msg of ['刚才不是说没信号吗', '什么意思', '等等，我还想聊几句']) {
        const p = turnPlan(fwState, [b('小满，记住了。'), op(msg)]);
        assert.deepEqual(p.allowed, ['hold'], `expected hold for: ${msg}`);
    }
});

// ==================== 5. 玩家骂人 & 顾左右而言他防无限拖延 ====================
test('Group 5a: 1st hostile message holds calmly; 2nd hostile message or direct dismissal exits cleanly with valid ticket', () => {
    const s = makeSession();
    // 1st curse -> calm hold, no snow/name push
    let { plan } = s.send('傻逼');
    assert.equal(plan.kind, 'hostile');
    assert.deepEqual(plan.allowed, ['hold']);
    assert.match(buildTurnPrompt(plan), /不卑不亢/);
    s.reply(plan, 'hold', ['听出来了，你现在不想聊', '那我不打扰你']);

    // 2nd curse -> forced dignified end, safe anonymous identity assigned automatically
    ({ plan } = s.send('有病吧你'));
    assert.equal(plan.kind, 'hostile_exit');
    assert.equal(plan.hostileExit, true);
    assert.deepEqual(plan.allowed, ['end']);
    assert.match(buildTurnPrompt(plan), /信号.*衰减/);
    s.reply(plan, 'end', ['信号开始衰减了，先断开', '我是哨兵B147', '以后真想聊再找我：']);
    assert.deepEqual(s.state().identity, { name: '向导', source: 'anonymous' });
    const ticket = createConnection(s.state().identity, s.history, 2);
    assert.equal(decodeConnection(ticket).name, '向导');

    // Direct dismissal ("滚") immediately exits cleanly even on Turn 1
    const s2 = makeSession();
    const dismiss = s2.send('滚');
    assert.equal(dismiss.plan.kind, 'hostile_exit');
    assert.deepEqual(dismiss.plan.allowed, ['end']);
    s2.reply(dismiss.plan, 'end', ['行，信号也在衰减，我先断开', '哨兵B147', '连接代号：']);
    const ticket2 = createConnection(s2.state().identity, s2.history, 2);
    assert.equal(decodeConnection(ticket2).source, 'anonymous');
});

test('Group 5b: off-topic stalling relaxes progress after 3 turns; turn 9 warns and turn 10 forces signal-attenuation exit', () => {
    const s = makeSession();
    let { plan } = s.send('我在');
    s.reply(plan, 'ask_snow', ['送我一片雪花？']);
    ({ plan } = s.send('好'));
    s.reply(plan, 'heal', ['我在你精神图景里看见雪花了']);

    // 3 consecutive off-topic questions in `name` stage -> stalling unlocks ask_name
    ({ plan } = s.send('你午饭吃什么？'));
    assert.equal(plan.stalling, false);
    assert.deepEqual(plan.allowed, ['hold']);
    s.reply(plan, 'hold', ['还没顾上吃']);

    ({ plan } = s.send('外面下雨吗？'));
    assert.equal(plan.stalling, false);
    assert.deepEqual(plan.allowed, ['hold']);
    s.reply(plan, 'hold', ['没注意天气']);

    ({ plan } = s.send('你多大了？'));
    assert.equal(plan.stalling, true);
    assert.ok(plan.allowed.includes('ask_name'), '3rd consecutive off-topic turn should unlock progression');
    assert.match(buildTurnPrompt(plan), /岔开话题/);
    s.reply(plan, 'ask_name', ['这不重要', '先告诉我怎么称呼你？']);

    // Keep chatting off-topic through turn 9 (warning) and turn 10 (hard cap)
    // Currently at 5 player turns; push to turn 8
    for (let i = 6; i <= 8; i++) {
        ({ plan } = s.send(`还有个问题${i}？`));
        assert.equal(plan.signalLow, false);
        assert.equal(plan.signalCritical, false);
        s.reply(plan, 'hold', [`先回答第${i}个`]);
    }

    // Turn 9 -> soft warning
    ({ plan } = s.send('等等，我还想聊'));
    assert.equal(plan.turnCount, 9);
    assert.equal(plan.signalLow, true);
    assert.equal(plan.signalCritical, false);
    assert.match(buildTurnPrompt(plan), /最后一轮/);
    s.reply(plan, 'hold', ['信号似乎不太稳定，大概只剩最后一两句了']);

    // Turn 10 -> hard cap forces ['end'] even if player begs to keep talking
    ({ plan } = s.send('别挂，我还有话要说'));
    assert.equal(plan.turnCount, 10);
    assert.equal(plan.signalCritical, true);
    assert.deepEqual(plan.allowed, ['end']);
    assert.match(buildTurnPrompt(plan), /撑到极限/);
    s.reply(plan, 'end', ['真撑不住了，信号已经衰减到极限', '记住哨兵B147', '下次用这个连接代号找我：']);
    assert.deepEqual(s.state().identity, { name: '向导', source: 'anonymous' });
    const ticket = createConnection(s.state().identity, s.history, 2);
    assert.equal(decodeConnection(ticket).name, '向导');
});

// ==================== 6. 告别发码防抢跑 & 硬红线兜底 ====================
test('Group 6: premature code-lead stripped in name stage; omitted end auto-promoted in farewell', () => {
    // Premature code-lead in name stage is stripped
    const namePlan = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('叫我林昼')]);
    const named = readModelTurn({ advance: 'set_name', messages: ['林昼，记下了', '最后把连接代号留给你：'], label: '林昼' }, namePlan);
    assert.equal(named.advance, 'set_name');
    assert.deepEqual(named.messages, ['林昼，记下了']);

    // Farewell turn that writes a code-lead but marks hold is auto-promoted to end
    const fwPlan = turnPlan({ ...freshTurnState(), stage: 'farewell', identity: { name: '林昼', source: 'player' } }, [b('林昼，记下了'), op('嗯')]);
    const promoted = readModelTurn({ advance: 'hold', messages: ['信号开始衰减了', '我是哨兵B147', '下次联系用这个连接代号：'], label: '' }, fwPlan);
    assert.equal(promoted.advance, 'end');
});

test('Group 7: farewell rename syncs identity; lazy single-char acks (1/6/666/ok) are blocked from bare names', () => {
    // Lazy acks are NOT treated as bare callsigns
    const nameState = { ...freshTurnState(), stage: 'name', nameAsked: true };
    for (const ack of ['1', '6', '666', '233', 'a', 'ok', 'no', 'hi']) {
        const p = turnPlan(nameState, [b('怎么称呼你？'), op(ack)]);
        assert.equal(p.offered, null, `expected lazy ack "${ack}" to be ignored`);
        assert.ok(!p.allowed.includes('set_name'));
    }

    // Renaming during farewell unlocks set_name, blocks end on that turn, and updates identity
    const fwState = { ...freshTurnState(), stage: 'farewell', identity: { name: '冷空气', source: 'nickname' } };
    const renamePlan = turnPlan(fwState, [b('就叫你冷空气吧'), op('别叫我冷空气，叫我林昼')]);
    assert.equal(renamePlan.offered, '林昼');
    assert.deepEqual(renamePlan.allowed, ['hold', 'set_name']);
    assert.match(buildTurnPrompt(renamePlan), /林昼/);
    const renamed = readModelTurn({ advance: 'set_name', messages: ['好，改叫你林昼'], label: '林昼' }, renamePlan);
    const updated = applyModelTurn(fwState, renamed);
    assert.equal(updated.stage, 'farewell');
    assert.deepEqual(updated.identity, { name: '林昼', source: 'player' });

    // Refusing current alias (e.g. "不行" / "别叫我冷空气") blocks end and unlocks set_alias to pick a replacement or neutral 向导
    const rejectOnly = turnPlan(fwState, [b('就叫你冷空气吧'), op('别叫我冷空气')]);
    assert.deepEqual(rejectOnly.allowed, ['hold', 'set_alias']);
    const shortReject = turnPlan(fwState, [b('那我暂时把你记成「冷空气」，可以吗？'), op('不行')]);
    assert.deepEqual(shortReject.allowed, ['hold', 'set_alias']);
    const midReject = turnPlan({ ...fwState, identity: { name: '北风', source: 'nickname' } }, [b('那我叫你北风，不介意的话，我就这么记下了'), op('北风这代号不行，听着像西北风')]);
    assert.deepEqual(midReject.allowed, ['hold', 'set_alias']);
    assert.equal(midReject.rejectingAlias, true);
    assert.equal(shortReject.rejectingAlias, true);
    assert.match(buildTurnPrompt(shortReject), /绝不告别/);
    // Keeping the rejected alias is silently degraded to hold AND clears the rejected alias back to neutral 向导
    const heldReject = readModelTurn({ advance: 'set_alias', messages: ['那还是叫冷空气吧'], label: '冷空气' }, shortReject);
    assert.equal(heldReject.advance, 'hold');
    assert.deepEqual(applyModelTurn(fwState, heldReject).identity, { name: '向导', source: 'anonymous' });
    const pureHoldReject = readModelTurn({ advance: 'hold', messages: ['好，听你的，不这么叫', '那直接叫你向导，可以吗？'], label: '' }, shortReject);
    assert.deepEqual(applyModelTurn(fwState, pureHoldReject).identity, { name: '向导', source: 'anonymous' });
    const neutralReset = readModelTurn({ advance: 'set_alias', messages: ['好，听你的，那还是直接叫你向导吧'], label: '向导' }, shortReject);
    assert.deepEqual(neutralReset.identity, { name: '向导', source: 'anonymous' });

    // Internal Chinese periods automatically split into separate bubbles so no bubble has a mid-period and bare ending
    const snowPlan = turnPlan(freshTurnState(), [b('有人吗？'), op('我在')]);
    const splitRes = readModelTurn({ advance: 'ask_snow', messages: ['送我一片雪花吧。没别的意思，就是突然有点想看雪了'], label: '' }, snowPlan);
    assert.deepEqual(splitRes.messages, ['送我一片雪花吧', '没别的意思，就是突然有点想看雪了']);
});

test('Group 8: XXXXXX placeholder can appear in any farewell bubble, gets replaced cleanly, and is stripped if premature', () => {
    const fwPlan = turnPlan({ ...freshTurnState(), stage: 'farewell', identity: { name: '林昼', source: 'player' } }, [b('林昼，记下了'), op('嗯')]);
    const raw = readModelTurn({
        advance: 'hold',
        messages: [
            '信号开始衰减了。这是我的连接代号：XXXXXX。',
            '虽然不知道下次找回信号是什么时候，但我应该会一直尝试。',
            '毕竟今天就成功了，不是吗？',
            '期待再次接收到你的频率，我的向导。'
        ],
        label: ''
    }, fwPlan);
    // Auto-promoted to end because XXXXXX appeared in farewell
    assert.equal(raw.advance, 'end');
    const replaced = applyConnectionCode(raw.messages, 'SU7067');
    assert.deepEqual(replaced, [
        '信号开始衰减了',
        '这是我的连接代号：SU7067',
        '虽然不知道下次找回信号是什么时候，但我应该会一直尝试',
        '毕竟今天就成功了，不是吗？',
        '期待再次接收到你的频率，我的向导'
    ]);

    // Fallback if model omitted XXXXXX on end turn
    assert.deepEqual(applyConnectionCode(['信号开始衰减了', '期待再会'], 'AB1234'), ['信号开始衰减了', '期待再会', '连接代号：AB1234']);

    // Premature XXXXXX in name stage is stripped
    const namePlan = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('叫我林昼')]);
    const named = readModelTurn({ advance: 'set_name', messages: ['林昼，记下了', '连接代号：XXXXXX'], label: '林昼' }, namePlan);
    assert.deepEqual(named.messages, ['林昼，记下了']);

    // Short "叫XXX" / "就叫XXX" (without 我) extracts the name cleanly without blocking set_name
    const shortCall = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('叫张老师')]);
    assert.equal(shortCall.offered, '张老师');
    assert.ok(shortCall.allowed.includes('set_name'));
    const confirmed = readModelTurn({ advance: 'set_name', messages: ['好，张老师'], label: '张老师' }, shortCall);
    assert.equal(confirmed.advance, 'set_name');
    assert.deepEqual(confirmed.identity, { name: '张老师', source: 'player' });

    const shortCall2 = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('就叫小满')]);
    assert.equal(shortCall2.offered, '小满');

    const nonCall = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('你叫什么')]);
    assert.equal(nonCall.offered, null);

    // Model-led pronoun adaptation & natural-sentence name extraction pass directly without exact regex match
    const pronounPlan = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('你的小学老师')]);
    assert.ok(pronounPlan.allowed.includes('set_name'));
    const pronounConfirmed = readModelTurn({ advance: 'set_name', messages: ['那就先记下我的小学老师了，不介意吧？'], label: '我的小学老师' }, pronounPlan);
    assert.equal(pronounConfirmed.advance, 'set_name');
    assert.deepEqual(pronounConfirmed.identity, { name: '我的小学老师', source: 'player' });

    const naturalSentencePlan = turnPlan({ ...freshTurnState(), stage: 'name', nameAsked: true }, [b('怎么称呼你？'), op('大家平时都喊我老张')]);
    assert.ok(naturalSentencePlan.allowed.includes('set_name'));
    const naturalConfirmed = readModelTurn({ advance: 'set_name', messages: ['好，老张，记住了'], label: '老张' }, naturalSentencePlan);
    assert.equal(naturalConfirmed.advance, 'set_name');
    assert.deepEqual(naturalConfirmed.identity, { name: '老张', source: 'player' });
});
