import { validLabel } from './b147-turn.mjs?v=b147-voice-3';
import { dialogueContext } from './b147-voice.mjs';

const HELP = [
    '你的回信给了我方向，我抓住信号了。',
    '信号稳了一点，这回听清了。',
    '借着你的信号，我已经能自己站起来了。',
    '我找到撤离的路了。你帮到我了。'
];

const NICKNAMES = [
    [/雪|冷|冰/, '拾雪人'],
    [/灯|光|火|暖/, '点灯人'],
    [/滚|走开|不帮|拒绝|闭嘴/, '逆风'],
    [/安全|伤|痛|救|帮|撑住|别怕/, '守望者'],
    [/[?？]|怎么|为什么|哪里/, '探路人']
];

function cleanName(value) {
    const name = value.trim().replace(/^[「『“"《]+|[」』”"》]+$/gu, '').trim();
    if (/^[\p{L}\p{N}][\p{L}\p{N} ·・_'-]{0,15}$/u.test(name) &&
        !/^(?:我是)?(?:向导|不知道|随便|无名|匿名|拒绝|不告诉你|不想说|不用了|不想告诉你|不告诉|不能说|不说|你好|再见|好的|没有)$/iu.test(name)) {
        return name;
    }
    return null;
}

export function introducedName(history) {
    const inputs = history.filter(({ role }) => role === 'operator').map(({ text }) => text);
    return inputs.map(input => {
        if (/^(?:别叫我|别问|不想|不能|不告诉|不说|拒绝)/u.test(input.trim())) return null;
        const intro = input.match(/(?:我叫|我的名字(?:是|叫)|(?:请)?叫我|my name is\s+|call me\s+)[：:\s]*([^，。！？、,!?\n；;]+)/iu);
        return intro ? cleanName(intro[1]) : null;
    }).filter(Boolean).at(-1) ?? null;
}

export function rememberName(history) {
    const givenName = introducedName(history);
    const inputs = history.filter(({ role }) => role === 'operator').map(({ text }) => text);
    const last = inputs.at(-1)?.trim() ?? '';
    const bare = cleanName(last.replace(/[。.]$/u, ''));
    const likelyBareName = bare && (/^[\p{Script=Han}]{1,4}$/u.test(bare) ||
        /^[A-Z][a-z]+(?: [A-Z][a-z]+)?$/.test(bare)) &&
        !/^(?:嗯|好|啊|哦|喂|行|哈|在吗|你呢|随你|无所谓|你猜|算了|没事|不用|不必|不行|不告诉|为什么|不必知道|什么|走开|滚|收到|抱歉|离开|救命|我在|还好吗)$/u.test(bare);
    const refused = /^(?:我)?(?:不[想愿能]|不告诉|不说|不必|别问|拒绝|免了|随便|你猜|算了)/u.test(last);
    const d = dialogueContext(history);
    const asked = history.slice(0, -1).reverse().find(entry => entry.role === 'sentinel')?.text ?? '';
    const wantsName = /叫什么|怎么称呼|名字|叫你什么/u.test(asked);
    if (givenName || (likelyBareName && !refused && wantsName && !d.goodbye && !d.nameDeclined)) {
        return { name: givenName ?? bare, source: 'player' };
    }
    const recent = inputs.slice().reverse();
    for (const input of recent) {
        const match = NICKNAMES.find(([pattern]) => pattern.test(input));
        if (match) return { name: match[1], source: 'nickname' };
    }
    return { name: recent.some(input => /[\p{L}\p{N}]/u.test(input)) ? '回声' : '微光', source: 'nickname' };
}

export const MAX_CONNECTION_TURNS = 8;
// Old connection codes carry at most seven short theme tags, not the transcript.
const MAX_SAVED_TURNS = 7;
export const SNOW_REQUEST = '向导，能给我一片雪花吗？';
export const HEAL_NOTICE = '刚才手指还弯不了。现在能握紧了。';
export const SNOW_REVEAL = '我在你的精神图景里，直接看见了雪花。';
export const NAME_QUESTION = '刚才是你救了我。我怎么称呼你？';
const NAME_RETRIES = ['真名不说也行。我怎么称呼你？', '留个代号也行。下回叫你什么？'];
export const ALIAS_OFFER = '真名不用说。留个代号，下回我叫你什么？';
const namePrompts = new Set([NAME_QUESTION, ...NAME_RETRIES, ALIAS_OFFER, '你怎么称呼？']);
export function identityNote(identity) {
    if (identity.source === 'player') return `「${identity.name}」。好，我记住了。`;
    if (identity.source === 'anonymous') return '好，不另起名。我把这次记作「匿名向导」。';
    return `那我记你作「${identity.name}」。`;
}
export const nameQuestion = text => /怎么称呼|叫什么(?:名字)?|(?:能|可以|下回)叫你什么|告诉我.{0,3}名字/u.test(text);

export function addressFarewell(lead, identity) {
    const fallback = '信号快断了。下回想找我，就用这串';
    let text = lead?.trim() || fallback;
    // The name beat is already complete. Never reopen it on the way out.
    if (/报名|报(?:个|了|你的)?名字|真名|(?:再|还|不用|别)问.{0,5}(?:名字|称呼)|怎么称呼|叫什么名字|代号(?:叫|是什么|叫什么)/u.test(text)) text = fallback;
    if (!identity?.name || identity.source === 'anonymous') return text;
    const name = identity.name;
    const unquoted = text.replace(/^[「『“"]/u, '');
    if (unquoted.startsWith(name)) {
        const rest = unquoted.slice(name.length);
        if (/^[」』”"]?(?:[，、。！？…：,.:!\s]|$)/u.test(rest)) {
            text = rest.replace(/^[」』”"。，、！？…：,.:!\s]+/u, '') || fallback;
        }
    }
    return `${name}，${text}`;
}

export function planConnection(history, established = null) {
    const inputs = history.filter(m => m.role === 'operator');
    const last = inputs.at(-1)?.text.trim() ?? '';
    const round = inputs.length;
    const d = dialogueContext(history);
    const requestAt = history.findIndex(m => m.role === 'sentinel' && m.text === SNOW_REQUEST);
    const revealAt = history.findIndex(m => m.role === 'sentinel' && m.text === SNOW_REVEAL);
    const firstAsk = history.findIndex(m => m.role === 'sentinel' && namePrompts.has(m.text));
    const aliasAt = history.findIndex(m => m.role === 'sentinel' && m.text === ALIAS_OFFER);
    const identityAt = established ? history.map(m => m.role === 'sentinel' && m.text === identityNote(established)).lastIndexOf(true) : -1;
    const since = index => history.slice(index + 1).filter(m => m.role === 'operator').length;
    const requestSnow = requestAt < 0 && revealAt < 0;
    const reveal = !requestSnow && revealAt < 0 && since(requestAt) > 0;
    let name = introducedName(history);
    let aliasChoice = aliasAt >= 0 ? introducedName(history.slice(aliasAt + 1)) : null;
    if ((!name || (aliasAt >= 0 && !aliasChoice)) && firstAsk >= 0 && (!d.nameDeclined || aliasAt >= 0)) {
        for (let i = history.length - 1; i > firstAsk; i--) {
            if (history[i].role !== 'operator' || history[i-1].role !== 'sentinel' ||
                !namePrompts.has(history[i-1].text)) continue;
            const entry = history[i];
            const firstClause = entry.text.split(/[。！？，,；;!?]/u)[0].trim();
            const looksLikeUtterance = /^(?:少打听|别打听|不方便|明白了?|知道了?|懂了|好吧|行吧|谢谢|不用谢|听见了|我在|我先走|我得走|你猜|猜猜|真的吗|不告诉|不说|不报|名字|我是谁|为什么|改天见|回头见|再联系)/u;
            if (looksLikeUtterance.test(firstClause)) continue;
            const candidate = rememberName([...history.slice(0, i), { ...entry, text: firstClause }]);
            if (candidate.source === 'player') {
                name = candidate.name;
                if (i > aliasAt && aliasAt >= 0) aliasChoice = candidate.name;
                break;
            }
        }
    }
    const leadText = inputs.map(m => m.text).join('。');
    const noAlias = /(?:别|不要)给我起(?:名字|外号|代号)|别叫我任何名字/u.test(leadText);
    const refusesName = noAlias || d.nameDeclined ||
        /不报(?:名|名字)|名字不报|不留名|少打听|别打听|不(?:说|告诉)(?:你)?(?:我的)?名字/u.test(leadText);
    const leaving = d.goodbye || /(?:^|[。！，,；])\s*(?:我)?(?:得|该|要|先)走了|下次再(?:聊|见)|先(?:挂|断)了/u.test(last);
    const wantsToChat = !leaving && (/[?？]|为什么|怎么(?:会|能|看到|做到)|什么原理|然后呢|你(?:真|也)能|你(?:还|能)看见什么|说说|再讲|我想问/u.test(last) ||
        (last.length >= 10 && !/^(?:不(?:给|帮|用了|必了|报)|算了|嗯[。！ ]|没什么|不用谢|谢谢)/u.test(last)));
    const chosenName = aliasChoice || (!refusesName ? name : null);
    const healed = reveal || revealAt >= 0;
    const nameAttempts = firstAsk >= 0 ? since(firstAsk) : 0;
    const aliasAnswered = aliasAt >= 0 && since(aliasAt) > 0;
    const hasIdentity = Boolean(established && identityAt >= 0);
    const changedName = hasIdentity && established.name !== chosenName && chosenName &&
        Boolean(introducedName([inputs.at(-1)])) && round < MAX_CONNECTION_TURNS;
    const askName = healed && !hasIdentity && !chosenName && !refusesName && firstAsk < 0 &&
        (!wantsToChat || (revealAt >= 0 && since(revealAt) >= 2));
    const offerAlias = healed && !hasIdentity && !chosenName && refusesName && !noAlias &&
        !leaving && aliasAt < 0 && nameAttempts <= NAME_RETRIES.length;
    const retryName = offerAlias ? ALIAS_OFFER :
        !hasIdentity && !chosenName && !refusesName && nameAttempts >= 1 && nameAttempts <= NAME_RETRIES.length
            ? NAME_RETRIES[nameAttempts - 1] : null;
    const resolved = Boolean(chosenName || noAlias || (refusesName && (aliasAnswered || leaving)) ||
        nameAttempts > NAME_RETRIES.length);
    const establish = healed && (changedName || (!hasIdentity && resolved && !retryName));
    const suggested = chosenName ? { name: chosenName, source: 'player' }
        : noAlias ? { name: '匿名向导', source: 'anonymous' }
        : { name: contextualCallsign(leadText), source: 'nickname' };
    // Recognition must be sent as a real conversation turn, followed by a player reply.
    // A refusal, even a final one, is never itself authorization to jump to the closing turn.
    const end = round >= 3 && revealAt >= 0 && hasIdentity && !establish && since(identityAt) > 0 &&
        (!wantsToChat || round >= MAX_CONNECTION_TURNS);
    return { round, requestSnow, reveal, end, establish, askName, retryName, wantsToChat, name: chosenName,
        refusesName, identity: establish ? suggested : established,
        story: end ? 'close' : askName || retryName ? 'ask' : reveal ? 'reveal' : 'continue' };
}

function contextualCallsign(text) {
    if (/路过|路人/u.test(text)) return '路过';
    if (/灯罩裂|灯罩破|裂.*灯罩/u.test(text)) return '裂灯';
    if (/绿灯/u.test(text)) return '绿灯';
    if (/(?:盏|提着|手里有).*灯/u.test(text)) return '提灯';
    if (/风声/u.test(text)) return '听风';
    return '回声';
}

export function helpAt(phase) {
    return HELP[phase - 1];
}

export function createConnection(identity, history, version = 1, options = {}) {
    const interaction = history.filter(({ role }) => role === 'operator')
        .map(({ text }) => {
            if (version===2) return 'x';
            const index = NICKNAMES.findIndex(([pattern]) => pattern.test(text));
            return index < 0 ? 'x' : String(index);
        }).slice(0, version === 2 ? MAX_SAVED_TURNS : 4).join('');
    const random = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
    const tail = version === 2 ? (options.helped === false ? [2, 0] : [2]) : [];
    const payload = new TextEncoder().encode(JSON.stringify([id, identity.name, identity.source, interaction, ...tail]));
    return 'SA1-' + btoa(String.fromCharCode(...payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeConnection(code) {
    const normalized = code.trim();
    if (!/^SA1-[A-Za-z0-9_-]{1,180}$/.test(normalized)) throw new Error('无效的连接代码');
    try {
        const encoded = normalized.slice(4).replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
        const [id, name, source, interaction, version, ...extra] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        const extended = version === 2;
        const validName = extended ? validLabel(name) && (name!=='向导' || source!=='player')
            : typeof name==='string' && cleanName(name)===name;
        const validTurns = typeof interaction === 'string' &&
            (extended ? /^[x0-4]{1,7}$/.test(interaction) : /^[x0-4]{0,4}$/.test(interaction));
        const unhelped = extended && extra.length === 1 && extra[0] === 0;
        if ((extra.length && !unhelped) || (version !== undefined && !extended) || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) ||
            !validName || !(extended ? ['player', 'nickname', 'anonymous'] : ['player', 'nickname']).includes(source) ||
            !validTurns) throw new Error();
        const helped = !unhelped;
        const themes = ['冰雪', '灯光或温暖', '抗拒', '关心或援助', '追问信息'];
        const turns = Array.from(interaction, (tag, index) => ({
            theme: themes[tag] ?? '其他回应',
            effect: unhelped ? null : (extended ? (index === 0 ? '在向导的精神图景中直接看见雪花。' : null) : HELP[index])
        }));
        const outcome = unhelped ? '双方尚未完成精神疏导，接线提前结束。' : (extended ? '向导的回信传来了雪花意象，接线结束。' : HELP.at(-1));
        return { id, name, source, npc: 'B147', helped, outcome, turns, ...(extended ? { version: 2 } : {}) };
    } catch {
        throw new Error('无效的连接代码');
    }
}

export async function resolveConnection(code, endpoint) {
    const normalized = code.trim().toUpperCase();
    if (/^[A-Z]{2}[0-9]{4}$/.test(normalized)) {
        const url = new URL('/connections/' + normalized, endpoint);
        const response = await fetch(url, { redirect: 'error' });
        if (!response.ok) throw new Error('连接代码不可用');
        return response.json();
    }
    return decodeConnection(code);
}
