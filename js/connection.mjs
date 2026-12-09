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

export const MAX_CONNECTION_TURNS = 7;
export const SNOW_REVEAL = '我在你的精神图景里，直接看见了雪花。';
export const NAME_QUESTION = '你怎么称呼？';
export const nameQuestion = text => /怎么称呼|叫什么名字|能叫你什么|可以叫你什么/u.test(text);

export function planConnection(history) {
    const inputs = history.filter(m => m.role === 'operator');
    const last = inputs.at(-1)?.text.trim() ?? '';
    const round = inputs.length;
    const d = dialogueContext(history);
    const asked = history.some(m => m.role === 'sentinel' && nameQuestion(m.text));
    let name = introducedName(history);
    if (!name && !d.nameDeclined) {
        for (let i = history.length - 1; i > 0; i--) {
            if (history[i].role !== 'operator' || history[i-1].role !== 'sentinel' ||
                !nameQuestion(history[i-1].text)) continue;
            const candidate = rememberName(history.slice(0, i+1));
            if (candidate.source === 'player') name = candidate.name;
            break;
        }
    }
    const leadText = inputs.map(m => m.text).join('。');
    const noAlias = /(?:别|不要)给我起(?:名字|外号|代号)|别叫我任何名字/u.test(leadText);
    const refusesName = noAlias || d.nameDeclined || /不报(?:名|名字)|名字不报|不留名/u.test(leadText);
    const asksMore = /[?？]|为什么|怎么(?:会|能|看到|做到)|什么原理|然后呢|你(?:真|也)能|你(?:还|能)看见什么/u.test(last);
    const leaving = d.goodbye || /(?:^|[。！，,；])\s*(?:我)?(?:得|该|要|先)走了|下次再(?:聊|见)|先(?:挂|断)了/u.test(last);
    const settled = Boolean(name || refusesName);
    const end = round >= MAX_CONNECTION_TURNS || leaving || (round >= 2 && settled && !asksMore);
    const askName = !end && !settled && !asked && !asksMore && (round > 1 || !/没(?:有)?(?:下)?雪/u.test(last));
    const identity = name && !refusesName ? { name, source: 'player' }
        : noAlias ? { name: '向导', source: 'anonymous' }
        : { name: contextualCallsign(leadText), source: 'nickname' };
    return { round, reveal: round === 1, end, askName, name, refusesName, identity,
        story: end ? 'close' : askName ? 'ask' : round === 1 ? 'reveal' : 'continue' };
}

function contextualCallsign(text) {
    if (/路过|路人/u.test(text)) return '路过';
    if (/灯罩裂|灯罩破|裂.*灯罩/u.test(text)) return '裂灯';
    if (/绿灯/u.test(text)) return '绿灯';
    if (/(?:盏|提着|手里有).*灯/u.test(text)) return '提灯';
    if (/风声/u.test(text)) return '听风';
    return '向导';
}

export function helpAt(phase) {
    return HELP[phase - 1];
}

export function createConnection(identity, history, version = 1) {
    const interaction = history.filter(({ role }) => role === 'operator')
        .map(({ text }) => {
            const index = NICKNAMES.findIndex(([pattern]) => pattern.test(text));
            return index < 0 ? 'x' : String(index);
        }).slice(0, version === 2 ? MAX_CONNECTION_TURNS : 4).join('');
    const random = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
    const payload = new TextEncoder().encode(JSON.stringify([id, identity.name, identity.source, interaction, ...(version === 2 ? [2] : [])]));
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
        const validName = typeof name === 'string' && (cleanName(name) === name ||
            (extended && name === '向导' && source !== 'player'));
        const validTurns = typeof interaction === 'string' &&
            (extended ? /^[x0-4]{1,7}$/.test(interaction) : /^[x0-4]{0,4}$/.test(interaction));
        if (extra.length || (version !== undefined && !extended) || typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) ||
            !validName || !(extended ? ['player', 'nickname', 'anonymous'] : ['player', 'nickname']).includes(source) ||
            !validTurns) throw new Error();
        const themes = ['冰雪', '灯光或温暖', '抗拒', '关心或援助', '追问信息'];
        const turns = Array.from(interaction, (tag, index) => ({
            theme: themes[tag] ?? '其他回应',
            effect: extended ? (index === 0 ? '在向导的精神图景中直接看见雪花。' : null) : HELP[index]
        }));
        return { id, name, source, npc: 'B147', helped: true, outcome: extended ? '向导的回信传来了雪花意象，接线结束。' : HELP.at(-1), turns, ...(extended ? { version: 2 } : {}) };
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
