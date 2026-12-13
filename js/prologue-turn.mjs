// Candidate protocol. Narrative interpretation lives in the model. Both peers
// derive the same legal fields from previously committed turns, not player words.
import {validLabel, CODE_PLACEHOLDER, readModelTurn as parseLines,
    freshTurnState as baseState, exportSessionMemory as archive} from './b147-turn.mjs';
import {opening} from './opening.mjs';
export {displayBubbles, applyConnectionCode, CODE_PLACEHOLDER, isReplyRevision} from './b147-turn.mjs';

export const freshTurnState=()=>({...baseState(),version:4,pending:null,warning:false,justAsked:false});
const labelOK=s=>validLabel(s) && !CODE_PLACEHOLDER.test(s) && !/^[A-Z]{2}\d{4}$/.test(s);
export function validTurnState(s) {
    const id=s?.identity;
    return s?.version===4 && ['snow','heal','name','farewell'].includes(s.stage) &&
        [s.nameAsked,s.justAsked,s.warning].every(b=>typeof b==='boolean') &&
        (s.pending===null || (!id && labelOK(s.pending))) &&
        (id===null || (labelOK(id?.name) && ['anonymous','player','nickname'].includes(id.source))) &&
        s.facts && Object.keys(baseState().facts).every(k=>typeof s.facts[k]==='boolean') &&
        (s.snowReplyTurn===undefined || (s.facts.healed && Number.isInteger(s.snowReplyTurn) &&
            s.snowReplyTurn>=2 && s.snowReplyTurn<=10)) &&
        (s.stage!=='heal' || (s.facts.snowAsked && !s.facts.healed)) &&
        (s.stage!=='snow' || (!s.facts.snowAsked && !s.facts.healed)) &&
        (s.stage!=='name' || s.facts.healed);
}
export function validHistory(h) {
    if (!Array.isArray(h) || h.length>86 || h.at(-1)?.role!=='operator' ||
        !opening.every((line,i)=>h[i]?.role==='sentinel' && h[i].text===line)) return false;
    let count=0, replies=0;
    for(const m of h.slice(4)){
        if(typeof m?.text!=='string' || !m.text.trim()) return false;
        if(m.role==='operator'){
            if((count && !replies) || ++count>10 || [...m.text].length>50) return false;
            replies=0;
        } else if(m.role!=='sentinel' || !count || ++replies>8 || m.text.length>160) return false;
    }
    return true;
}
export function turnPlan(state,history) {
    const inputs=history.filter(m=>m.role==='operator').map(m=>m.text);
    const turnCount=inputs.length;
    const receivedSnowReply=state.stage==='heal' && history.at(-1)?.role==='operator';
    const healed=state.facts.healed || receivedSnowReply;
    // Older v4 saves have no index. Never infer it from the wording of a reply.
    const index=receivedSnowReply ? turnCount : state.snowReplyTurn;
    const snowReplyTurn=healed && Number.isInteger(index) && index>=2 &&
        (receivedSnowReply || index<turnCount) ? index : null;
    const signalCritical=state.warning || turnCount>=10;
    const signalLow=!signalCritical && turnCount===9;
    const seek=healed && !state.identity && !state.pending && !signalCritical && !signalLow;
    const allowed=[],events=['nameGiven','anonymous'];
    if(!signalCritical){
        if(!signalLow || healed) allowed.push('hold');
        if(!healed) allowed.push('ask_snow');
        if(seek && !state.nameAsked) allowed.push('ask_name');
        if(seek || (state.pending && !signalLow)) events.push('aliasProposed');
    }
    allowed.push('end');
    if(state.pending) events.push('aliasAccepted');
    if(state.pending || state.identity) events.push('aliasRejected');
    if(healed) events.push('sentSnow','refusedSnow','snowDisclosed');
    if(!signalCritical) events.push('signalWarning');
    events.push('noContact');
    return {state,inputs,turnCount,receivedSnowReply,snowReplyTurn,healed,signalCritical,signalLow,seek,allowed,events};
}
export function readModelTurn(raw,plan,report=()=>{},blocked) {
    const invalid=k=>{report(k);return null;};
    let r=raw;
    if(typeof r==='string'){
        try { r=JSON.parse(r.trim().replace(/^```(?:json)?\s*|\s*```$/giu,'')); }
        catch {return invalid('json');}
    }
    if(!r || !plan.allowed.includes(r.advance) || !Array.isArray(r.events) || typeof r.label!=='string')
        return invalid('shape_or_advance');
    const {advance,label}=r, end=advance==='end';
    // Reuse only the display and code-slot checks, never the original story mapping.
    const lines=parseLines({messages:r.messages,advance:end?'end':'hold',label:''},
        {allowed:['hold','end'],state:plan.state},report,blocked);
    if(!lines) return null;
    const events=[...new Set(r.events)];
    const has=k=>events.includes(k);
    if(events.some(e=>!plan.events.includes(e)) ||
       ['nameGiven','aliasProposed','aliasAccepted','anonymous'].filter(has).length>1 ||
       (has('aliasAccepted') && has('aliasRejected')) ||
       (has('sentSnow') && has('refusedSnow')) ||
       (has('signalWarning') && (end || (!plan.healed && advance!=='ask_snow'))) ||
       (plan.signalLow && !end && !has('signalWarning')) ||
       (end && has('aliasProposed'))) return invalid('event_state');
    const given=has('nameGiven'), proposal=has('aliasProposed');
    if((given||proposal) ? !labelOK(label) : label!=='') return invalid('invalid_label');
    if(given && !plan.inputs.some(input=>input.includes(label))) return invalid('name_mismatch');
    if(proposal && !lines.messages.some(m=>m.includes(label))) return invalid('invalid_label');
    // A missing journal never costs another generation of an otherwise valid goodbye.
    // The provider returns paragraphs. Keep the browser wire format and old saves as text.
    let log='';
    if(end && plan.healed){
        const journal=r.sentinelLog;
        if(typeof journal==='string') log=journal.trim();
        else if(Array.isArray(journal) && journal.every(p=>typeof p==='string'))
            log=journal.map(p=>p.trim()).filter(Boolean).join('\n\n');
    }
    const sentinelLog=journalText(log);
    return {advance,label,events,messages:lines.messages,sentinelLog,
        meta:{healed:plan.receivedSnowReply,snowReplyTurn:plan.snowReplyTurn}};
}
export function applyModelTurn(state,r) {
    const facts={...state.facts}, next={...state,facts,justAsked:r.advance==='ask_name'};
    const has=e=>r.events.includes(e);
    for(const key of r.events) if(Object.hasOwn(facts,key)) facts[key]=true;
    if(r.advance==='ask_snow'){facts.snowAsked=true;next.stage='heal';}
    if(r.meta.healed){
        facts.healed=true;
        next.stage='name';
        if(r.meta.snowReplyTurn) next.snowReplyTurn=r.meta.snowReplyTurn;
    }
    if(next.justAsked) next.nameAsked=true;
    if(has('aliasRejected')){next.pending=null;next.identity=null;}
    if(has('aliasProposed')) next.pending=r.label;
    if(has('aliasAccepted')) next.identity={name:state.pending,source:'nickname'};
    if(has('nameGiven')) next.identity={name:r.label,source:'player'};
    if(has('anonymous') || next.identity?.name==='向导' || (r.advance==='end' && !next.identity))
        next.identity={name:'向导',source:'anonymous'};
    if(next.identity) next.pending=null;
    next.warning=has('signalWarning');
    if(r.advance==='end') next.stage='farewell';
    return next;
}
// The record is plain text, never another dialogue turn or a public ticket field.
export function journalText(log) {
    return typeof log==='string' && log.length<=6000 && log.trim() && !CODE_PLACEHOLDER.test(log) &&
        !/\b[A-Z]{2}\d{4}\b|SA1-|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(log) ? log : '';
}
export function exportSessionMemory(state,history,log) {
    const memory=archive(state,history,94);
    const sentinelLog=journalText(log);
    if(sentinelLog) memory.sentinelLog=sentinelLog;
    return memory;
}
