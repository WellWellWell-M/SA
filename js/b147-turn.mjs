// The model interprets both speakers. The client and Worker only agree on
// stage transitions, structural validation, time limits and credential slots.
const LIVE_STAGES=['snow','heal','name','farewell'];
export const EVENTS=Object.freeze(['askedGuide','refusedSnow','sentSnow','snowDisclosed',
    'refusedRealName','delegatedAlias','aliasRejected','aliasAccepted','noContact']);
const revisions=new Set(['json','shape_or_advance','dialogue_line','invalid_label','name_mismatch','code_slot','event_state']);
export const isReplyRevision=key=>revisions.has(key);
export const validLabel=s=>typeof s==='string' && /^[\p{L}\p{N}][\p{L}\p{N} ·・_'\-]{0,15}$/u.test(s) && s===s.trim();
export const CODE_PLACEHOLDER=/XXXXXX|\{\{\s*CODE\s*\}\}/iu;
const allSlots=new RegExp(CODE_PLACEHOLDER.source,'giu');
const fakeCode=/\b(?:[A-Z]{2}\d{4}|SA1-[A-Za-z0-9_-]+)\b/u;

function freshFacts() {
    return {askedGuide:false,refusedSnow:false,refusedRealName:false,delegatedAlias:false,
        snowAsked:false,healed:false,sentSnow:false,snowDisclosed:false,noContact:false};
}

export function freshTurnState() {
    return {stage:'snow',nameAsked:false,nudges:0,identity:null,facts:freshFacts()};
}

export function validTurnState(s) {
    const id=s?.identity;
    const validIdentity=validLabel(id?.name) && ['player','nickname','anonymous'].includes(id.source) &&
        (id.confirmed===undefined || typeof id.confirmed==='boolean');
    return !!s && LIVE_STAGES.includes(s.stage) && typeof s.nameAsked==='boolean' &&
        Number.isInteger(s.nudges) && s.nudges>=0 && s.nudges<=2 &&
        (s.stage==='farewell' ? validIdentity : id===null) &&
        (s.facts===undefined || (!!s.facts && typeof s.facts==='object' && !Array.isArray(s.facts) &&
            Object.keys(freshFacts()).every(key=>s.facts[key]===undefined || typeof s.facts[key]==='boolean')));
}

export function turnPlan(state,history) {
    const inputs=history.filter(m=>m.role==='operator').map(m=>m.text);
    const turnCount=inputs.length;
    const receivedSnowReply=state.stage==='heal' && history.at(-1)?.role==='operator' && !!inputs.at(-1)?.trim();
    const signalCritical=turnCount>=10;
    const allowed=['hold'];
    if (state.stage==='snow') allowed.push('ask_snow');
    else {
        if (receivedSnowReply) allowed.push('heal','heal_ask');
        if (state.stage==='name' && !state.nameAsked) allowed.push('ask_name');
        if (state.stage==='name' && state.nameAsked && state.nudges<2) allowed.push('nudge');
        allowed.push('set_name','set_alias');
    }
    if (signalCritical) allowed.length=0;
    allowed.push('end');
    return {state,inputs,allowed,turnCount,receivedSnowReply,signalLow:turnCount===9,signalCritical};
}

const MAX_BUBBLE_CHARS = 30;
const MAX_BUBBLES = 8;

function splitLongLine(line, limit = MAX_BUBBLE_CHARS) {
    if ([...line].length <= limit) return [line];
    const sentences = line.match(/[^。！？…；]+[。！？…；]*/gu) ?? [line];
    const pieces = [];
    for (const sentence of sentences) {
        const trimmed = sentence.trim();
        if (!trimmed) continue;
        if ([...trimmed].length <= limit) {
            pieces.push(trimmed);
        } else {
            const clauses = trimmed.match(/[^，、—]+[，、—]*/gu) ?? [trimmed];
            for (const c of clauses) {
                const ct = c.trim();
                if (ct) pieces.push(ct);
            }
        }
    }
    if (!pieces.length) return [line];
    const chunks = [];
    let current = '';
    for (const piece of pieces) {
        if (!current) {
            current = piece;
        } else if ([...current].length + [...piece].length <= limit) {
            current += piece;
        } else {
            chunks.push(current);
            current = piece;
        }
    }
    if (current) chunks.push(current);
    if (chunks.length >= 2 && [...chunks.at(-1)].length <= 4 &&
        [...chunks.at(-2)].length + [...chunks.at(-1)].length <= limit + 6) {
        chunks[chunks.length - 2] += chunks.pop();
    }
    return chunks.length ? chunks : [line];
}

// Keep the wire messages intact. Reapply the original 7a5c692 terminal
// formatting only to model dialogue, never player text or the four opening lines.
export function displayBubbles(rawMessages) {
    const seen = new Set();
    const out = [];
    for (const item of rawMessages) {
        if (typeof item !== 'string') continue;
        const normalized = item
            .replace(/[\r\n]+/gu, ' ')
            .replace(/[（(][^）)]{0,24}[）)]/gu, '')
            .trim()
            .replace(/^(?:B147|哨兵|玩家|向导)[：:]\s*/u, '')
            .replace(/([。！？…])\.$/u, '$1')
            .trim();
        if (!normalized) continue;
        for (const byPeriod of normalized.split(/。+/u).map(s => s.trim()).filter(Boolean)) {
            for (const rawLine of splitLongLine(byPeriod)) {
                const line = rawLine.trim().replace(/[，、；。,;]+$/u, '').trim();
                const key = line.replace(/[。，！？,.!?\s]/gu, '');
                if (!line || !key || seen.has(key)) continue;
                seen.add(key);
                out.push(line);
            }
        }
    }
    // The old slice at eight could lose the connection code. Preserve every
    // remaining sentence in the final bubble instead of discarding the tail.
    if (out.length>MAX_BUBBLES) {
        return [...out.slice(0,MAX_BUBBLES-1),out.slice(MAX_BUBBLES-1).join('。')];
    }
    return out;
}

export function readModelTurn(value,plan,report=()=>{},blocked=null) {
    const invalid=key=>{report(key);return null;};
    let r=value;
    if (typeof r==='string') {
        try {r=JSON.parse(r.trim().replace(/^```(?:json)?\s*|\s*```$/giu,''));} catch {return invalid('json');}
    }
    if (!r || !plan.allowed.includes(r.advance) || !Array.isArray(r.messages) ||
        r.messages.length<1 || r.messages.length>5 || typeof r.label!=='string') return invalid('shape_or_advance');
    const {advance,label,events=[]}=r;
    if (!Array.isArray(events) || events.some(key=>!EVENTS.includes(key))) return invalid('event_state');
    if (r.messages.some(s=>typeof s!=='string' || !s.trim() || s.length>160 ||
        /[<>\u0000-\u001f]/u.test(s) || fakeCode.test(s) || blocked?.test(s))) return invalid('dialogue_line');
    const messages=r.messages.map(s=>s.replace(/^[（(][^）)]{0,24}[）)]/u,'').trim());
    if (messages.some(s=>!s)) return invalid('dialogue_line');
    const count=messages.join('\n').match(allSlots)?.length ?? 0;
    if (count!==(advance==='end'?1:0)) return invalid('code_slot');
    const bubbles=displayBubbles(messages);
    if (!bubbles.length || bubbles.some(s=>s.length>160 || fakeCode.test(s) || blocked?.test(s))) return invalid('dialogue_line');
    if ((bubbles.join('\n').match(allSlots)?.length ?? 0)!==count) return invalid('code_slot');
    const has=key=>events.includes(key);
    const pending=plan.state.identity?.confirmed===false;
    if ((has('aliasRejected') && !plan.state.identity) ||
        (has('aliasAccepted') && (!pending || has('aliasRejected'))) ||
        (has('noContact') && advance!=='end') || (has('sentSnow') && has('refusedSnow')) ||
        (has('snowDisclosed') && !(plan.receivedSnowReply || plan.state.facts?.healed))) return invalid('event_state');
    let identity=null;
    if (advance==='set_name' || advance==='set_alias') {
        if ((has('aliasRejected') && label===plan.state.identity.name) || !validLabel(label) || !bubbles.some(line=>line.includes(label)) || CODE_PLACEHOLDER.test(label))
            return invalid('invalid_label');
        if (advance==='set_name' && !plan.inputs.some(line=>line.includes(label))) return invalid('name_mismatch');
        identity=label==='向导' ? {name:label,source:'anonymous'} :
            advance==='set_name' ? {name:label,source:'player'} : {name:label,source:'nickname',confirmed:false};
    } else if (label!=='') return invalid('invalid_label');
    return {advance,messages,label,events:[...new Set(events)],identity,
        meta:{healed:plan.receivedSnowReply,snowAsked:advance==='ask_snow'}};
}

export function applyConnectionCode(messages,code) {
    if (typeof code!=='string' || !/^[A-Z]{2}\d{4}$/.test(code))
        return messages.filter(line=>!CODE_PLACEHOLDER.test(line));
    return messages.map(line=>line.replace(allSlots,code));
}

export function applyModelTurn(state,reply) {
    const facts={...freshFacts(),...state.facts};
    const events=new Set(reply.events);
    for (const key of events) if (Object.hasOwn(facts,key)) facts[key]=true;
    const next={...state,facts};
    if (reply.advance==='ask_snow') {facts.snowAsked=true;next.stage='heal';}
    if (reply.meta?.healed) {facts.snowAsked=true;facts.healed=true;next.stage='name';}
    if (reply.advance==='heal') facts.snowDisclosed=true;
    if (['ask_name','heal_ask','nudge'].includes(reply.advance)) {
        if (state.nameAsked) next.nudges=Math.min(2,next.nudges+1);
        next.nameAsked=true;
    }
    if (events.has('aliasRejected')) {next.identity=null;next.stage='name';}
    if (events.has('aliasAccepted') && next.identity) next.identity={...next.identity,confirmed:true};
    if (reply.identity) {next.stage='farewell';next.identity=reply.identity;}
    if (reply.advance==='end') {
        next.stage='farewell';
        if (!next.identity || next.identity.confirmed===false) next.identity={name:'向导',source:'anonymous'};
    }
    return next;
}

export function exportSessionMemory(state, history = [], maxMessages = 64) {
    const allValid = history
        .filter(m => m && (m.role === 'operator' || m.role === 'sentinel') && typeof m.text === 'string' && m.text.trim())
        .map(({ role, text }) => ({ role, text: text.trim().slice(0, 160) }));
    const cleaned = allValid.slice(-maxMessages);
    const playerInputs = allValid.filter(m => m.role === 'operator').map(m => m.text);
    const facts = {...freshFacts(),...state?.facts,turnCount:playerInputs.length};
    const identity = state?.identity ? { name: state.identity.name, source: state.identity.source } : null;
    const identityText = !identity ? '尚未确认称呼'
        : identity.source === 'player' ? `对方自报称呼为「${identity.name}」`
        : identity.source === 'anonymous' ? (facts.refusedRealName ? `对方不愿留名或代号，记作「${identity.name}」` : `双方未交换称呼，记作「${identity.name}」`)
        : `B147 根据对话细节为对方取了代号「${identity.name}」`;
    const healingNote = !facts.healed
        ? '双方尚未完成精神疏导便提前断开了连接。'
        : facts.sentSnow
            ? (facts.refusedSnow ? '对方起初拒绝送雪，后来主动赠雪。B147 已完成疏导。' : '对方主动赠雪。B147 已完成疏导。')
        : facts.refusedSnow
            ? '讨雪时对方拒绝送雪，但雪花意象仍随回话浮现在对方精神图景中并稳住了 B147。'
            : 'B147 在对方精神图景里看见雪花后稳住了状态。';
    const notes = [
        '这是玩家与哨兵 B147 的第一次精神接线。',
        facts.askedGuide ? '对方曾询问过什么是向导。' : '',
        healingNote,
        facts.noContact ? '对方明确要求今后不再联系。' : '',
        `${identityText}。`
    ].filter(Boolean).join('');
    return {
        version: 1,
        npc: 'B147',
        identity,
        facts,
        transcript: cleaned,
        summary: notes
    };
}
