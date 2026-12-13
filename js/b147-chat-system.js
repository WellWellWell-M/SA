import {offerJournal,offerCodeCopy} from './sentinel-log.mjs?v=prologue-4t';
import { opening } from './opening.mjs';
import { createConnection } from './connection.mjs?v=b147-voice-3';
import { transcriptWindow } from './b147-voice.mjs?v=b147-split-1';
import { displayBubbles, freshTurnState, validTurnState, turnPlan, readModelTurn, applyModelTurn, isReplyRevision, exportSessionMemory, applyConnectionCode, CODE_PLACEHOLDER } from './prologue-turn.mjs?v=prologue-4t';
import * as classicProtocol from './b147-turn.mjs';
const currentProtocol={turnPlan,readModelTurn,applyModelTurn,exportSessionMemory};
let protocol=currentProtocol;
const journalEnabled=()=>state.turnState.version===4;
const onPreviewPage=(location.pathname ?? '/model-preview/').split('/').includes('model-preview');

// ==================== 配置 ====================

const CONFIG = {
    typewriter: {
        charDelay: 60,
        punctuationDelay: 200,
        messageGap: 1000,
        punctuationMarks: ['。', '，', '！', '？', '…', '.', ',', '!', '?', ':', '：', '——', '—']
    },

    phase0Messages: [
        { text: opening[0], instant: true, delay: 0 },
        { text: opening[1], delay: 2000 },
        { text: opening[2], delay: 2000 },
        { text: opening[3], delay: 2000 }
    ],

    persistence: {
        storageKey: onPreviewPage || location.hostname==='127.0.0.1'
            ? (freshTurnState().version===4 ? 'b147_model_preview_v4' : 'b147_model_conversation')
            : 'b147_public_model_conversation',
        expiryMs: 86400000 // 24 小时
    }
};

// ==================== 全局状态 ====================

const state = {
    currentPhase: 0,
    flowVersion: 3,
    turnState: freshTurnState(),
    conversationHistory: [],
    userInputEnabled: false,
    dialogueEnded: false,
    isProcessing: false,
    phase0Interrupted: false,
    identity: null,
    connectionCode: null,
    connectionTicket: null,
    sentinelLog: '',
    logNotified: false,
    logRead: false,
    pendingClosing: null
};

// ==================== 对话持久化 ====================

const persistence = {
    save() {
        try {
            const data = {
                history: state.conversationHistory,
                phase: state.currentPhase,
                flowVersion: state.flowVersion,
                turnState: state.turnState,
                ended: state.dialogueEnded,
                identity: state.identity,
                connectionCode: state.connectionCode,
                connectionTicket: state.connectionTicket,
                pendingClosing: state.pendingClosing,
                ...(journalEnabled() ? {sentinelLog:state.sentinelLog,logNotified:state.logNotified,logRead:state.logRead} : {}),
                timestamp: Date.now()
            };
            localStorage.setItem(CONFIG.persistence.storageKey, JSON.stringify(data));
        } catch (e) {
            console.warn('💾 保存对话失败:', e);
        }
    },

    load() {
        try {
            const raw = localStorage.getItem(CONFIG.persistence.storageKey);
            if (!raw) return null;

            const data = JSON.parse(raw);

            // 检查是否过期
            if (Date.now() - data.timestamp > CONFIG.persistence.expiryMs) {
                this.clear();
                return null;
            }

            return data;
        } catch (e) {
            console.warn('💾 加载对话失败:', e);
            this.clear();
            return null;
        }
    },

    clear() {
        try {
            localStorage.removeItem(CONFIG.persistence.storageKey);
        } catch {
            // Storage may be unavailable in private browsing.
        }
    }
};

// ==================== DOM 元素 ====================

const elements = {
    chatbox: document.getElementById('chatbox'),
    userInput: document.getElementById('userInput'),
    sendBtn: document.getElementById('sendBtn'),
    form: document.getElementById('chatForm')
};

// 手机和电脑共用一份对话。切换宽度只改变显示，不重新初始化通讯。
const compact = window.matchMedia('(max-width: 48rem)');
function updateComposer() {
    elements.sendBtn.textContent = compact.matches ? '[发送]' : '[EXECUTE]';
    elements.userInput.placeholder = elements.userInput.disabled
        ? (compact.matches ? '等待信号…' : 'Awaiting Transmission...')
        : (compact.matches ? '输入回复…' : 'Inject Command Protocol...');
}
compact.addEventListener?.('change', updateComposer);

let followLatest = true;
elements.chatbox.addEventListener('scroll', () => {
    const log = elements.chatbox;
    followLatest = log.scrollHeight - log.scrollTop - log.clientHeight < 32;
});

// 软键盘可能只改变可视区域。仅在输入框聚焦时调整页面位置。
function revealComposer() {
    requestAnimationFrame(() => {
        const view = window.visualViewport;
        if (!compact.matches || document.activeElement !== elements.userInput || (view && view.scale !== 1)) return;
        const top = view?.offsetTop ?? 0;
        const height = view?.height ?? window.innerHeight;
        const receiver = document.getElementById('receiver');
        receiver.style.setProperty('--visible-height', height + 'px');
        // 浏览器可能将输入框自动滚到屏幕中央，把前面的消息推到屏幕外。
        const delta = Math.max(receiver.getBoundingClientRect().top - top - 8,
            elements.form.getBoundingClientRect().bottom + 10 - top - height);
        window.scrollBy(0, delta);
        if (followLatest) elements.chatbox.scrollTop = elements.chatbox.scrollHeight;
    });
}
elements.userInput.addEventListener('focus', revealComposer);
elements.userInput.addEventListener('blur', () => {
    document.getElementById('receiver').style.removeProperty('--visible-height');
});
window.visualViewport?.addEventListener('resize', revealComposer);

// ==================== 加载指示器 ====================

const loadingIndicator = {
    element: null,
    intervalId: null,
    frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
    frameIndex: 0,

    show() {
        this.hide(); // 确保没有残留

        const row = document.createElement('div');
        row.className = 'message-row message-sentinel loading-indicator-row';
        row.id = 'loading-indicator';
        row.innerHTML = `
            <div class="message-meta">
                <span class="text-xl">⚔️</span>
                <span>[SENTINEL_B147] // CONNECTING...</span>
            </div>
            <div class="message-bubble loading-bubble">
                <p class="text-[var(--accent)] text-sm mono loading-text">
                    ${this.frames[0]} 正在捕获哨兵回传信号...
                </p>
            </div>
        `;

        elements.chatbox.appendChild(row);
        this.element = row;
        messageQueue.scrollToBottom();

        // 动画循环
        this.frameIndex = 0;
        const messages = [
            '正在捕获哨兵回传信号...',
            '精神链路存在衰减，正在解析频段...',
            '同步哨兵—向导意识波段...'
        ];
        let msgIndex = 0;

        this.intervalId = setInterval(() => {
            this.frameIndex = (this.frameIndex + 1) % this.frames.length;
            if (this.frameIndex === 0) {
                msgIndex = (msgIndex + 1) % messages.length;
            }
            const textEl = this.element?.querySelector('.loading-text');
            if (textEl) {
                textEl.textContent = `${this.frames[this.frameIndex]} ${messages[msgIndex]}`;
            }
        }, 100);
    },

    hide() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        const el = document.getElementById('loading-indicator');
        if (el) el.remove();
        this.element = null;
    }
};

// ==================== 信号纯度动态读数 ====================

const PHASE0_PURITIES = [19, 17, 15, 12];

function signalFooterState(purity, surge = false, decay = false) {
    const value = Math.max(1, Math.min(99, Math.round(Number.isFinite(purity) ? purity : 94)));
    if (surge) return { value, text: `SIGNAL PURITY: ${value}% // LINK STABILIZED`, cls: 'signal-surge' };
    if (decay) return { value, text: `SIGNAL PURITY: ${value}% // SIGNAL DECAY`, cls: 'signal-decay' };
    if (value <= 25) return { value, text: `SIGNAL PURITY: ${value}% // CRITICAL`, cls: 'signal-critical' };
    if (value <= 59) return { value, text: `SIGNAL PURITY: ${value}% // UNSTABLE`, cls: 'signal-warning' };
    return { value, text: `SIGNAL PURITY: ${value}%`, cls: 'signal-stable' };
}

function turnPurities(prevStage, reply, plan, count) {
    const n = Math.max(1, count);
    if (reply.advance === 'end') {
        const start = plan.signalLow || plan.signalCritical ? 36 : 52;
        const end = 7;
        return Array.from({ length: n }, (_, i) => ({
            purity: n === 1 ? end : Math.round(start - ((start - end) * i) / (n - 1)),
            surgeFrom: null,
            decay: true
        }));
    }
    if (plan.receivedSnowReply) {
        return Array.from({ length: n }, (_, i) => ({
            purity: i === 0 ? 94 : (i % 2 === 1 ? 95 : 94),
            surgeFrom: i === 0 ? 28 : null,
            decay: false
        }));
    }
    if (prevStage === 'snow' || prevStage === 'heal') {
        return Array.from({ length: n }, (_, i) => ({
            purity: Math.min(28, 22 + i * 2),
            surgeFrom: null,
            decay: false
        }));
    }
    if (plan.signalLow) {
        return Array.from({ length: n }, (_, i) => ({
            purity: Math.max(34, 48 - i * 4),
            surgeFrom: null,
            decay: false
        }));
    }
    const base = Math.max(76, 94 - Math.max(0, (plan.turnCount || 3) - 3) * 3);
    return Array.from({ length: n }, (_, i) => ({
        purity: Math.max(72, base - (i % 2)),
        surgeFrom: null,
        decay: false
    }));
}

function animateSignalSurge(footerEl, fromValue, toValue) {
    if (!footerEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const duration = 780;
    const start = performance.now();
    const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const current = Math.round(fromValue + (toValue - fromValue) * eased);
        footerEl.textContent = t < 1
            ? `SIGNAL PURITY: ${current}% // STABILIZING`
            : `SIGNAL PURITY: ${toValue}% // LINK STABILIZED`;
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}

// ==================== 消息队列系统 ====================

class MessageQueue {
    constructor() {
        this.queue = [];
        this.isProcessing = false;
    }

    add(text, isOperator = false, options = {}) {
        const finalOptions = {
            instant: isOperator,
            ...options
        };
        this.queue.push({ text, isOperator, options: finalOptions });
        if (!this.isProcessing) {
            this.process();
        }
    }

    async process() {
        if (this.queue.length === 0) {
            this.isProcessing = false;
            state.isProcessing = false;
            return;
        }

        this.isProcessing = true;
        state.isProcessing = true;

        const { text, isOperator, options } = this.queue.shift();

        if (options.preDelay) {
            await this.delay(options.preDelay);
        }

        const messageElement = this.createMessageElement(text, isOperator, options);
        elements.chatbox.appendChild(messageElement);
        const contentElement = messageElement.querySelector('p');
        if (!isOperator && Number.isFinite(options.surgeFrom)) {
            animateSignalSurge(messageElement.querySelector('.tech-footer'), options.surgeFrom, options.purity ?? 94);
        }

        if (options.instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            contentElement.textContent = text;
            this.scrollToBottom();
        } else {
            await this.typewriterEffect(contentElement, text);
            this.scrollToBottom();
        }

        await this.delay(CONFIG.typewriter.messageGap);
        this.process();
    }

    createMessageElement(text, isOperator, options = {}) {
        const row = document.createElement('div');
        row.className = `message-row ${isOperator ? 'message-operator' : 'message-sentinel'}`;
        // 实时显示和存档恢复共用分组标记。只有窄屏样式折叠重复信息。
        if (!isOperator) {
            const previous = elements.chatbox.lastElementChild;
            if (previous?.classList.contains('message-sentinel') && !previous.classList.contains('loading-indicator-row')) {
                previous.classList.add('compact-chain');
            }
            if (text === opening[2]) row.classList.add('pause');
        }

        const meta = isOperator ?
            `<span>[OPERATOR_UNKNOWN] // UPLINK</span> <span class="text-[var(--primary)]">>>></span>` :
            `<span class="text-xl">⚔️</span> <span>[SENTINEL_B147] // INCOMING STREAM</span>`;

        const colorClass = isOperator ? 'text-[var(--primary)]' : 'text-gray-300';
        const signal = isOperator ? null : signalFooterState(options.purity, Number.isFinite(options.surgeFrom), Boolean(options.decay));
        const techFooter = isOperator ? 'UPLOAD STATUS: SUCCESS' : signal.text;
        const footerClass = isOperator ? 'text-[var(--primary)]/70' : signal.cls;

        row.innerHTML = `
            <div class="message-meta">${meta}</div>
            <div class="message-bubble">
                <p class="${colorClass} text-lg"></p>
                <div class="tech-footer ${footerClass}">
                    ${techFooter}
                </div>
            </div>
        `;

        return row;
    }

    async typewriterEffect(element, text) {
        element.textContent = '';
        for (let i = 0; i < text.length; i++) {
            element.textContent += text[i];
            if (i % 5 === 0) this.scrollToBottom();

            const isPunctuation = CONFIG.typewriter.punctuationMarks.includes(text[i]);
            const delay = isPunctuation ?
                CONFIG.typewriter.charDelay + CONFIG.typewriter.punctuationDelay :
                CONFIG.typewriter.charDelay;

            await this.delay(delay);
        }
        this.scrollToBottom();
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    scrollToBottom() {
        requestAnimationFrame(() => {
            if (compact.matches && !followLatest) return;
            elements.chatbox.scrollTop = elements.chatbox.scrollHeight;
        });
    }

    clear() {
        this.queue = [];
    }
}

const messageQueue = new MessageQueue();

// ==================== Phase 0 自动播放 ====================

async function startPhase0() {
    followLatest = true;
    state.currentPhase = 0;
    disableUserInput();
    elements.chatbox.innerHTML = '';

    for (let i = 0; i < CONFIG.phase0Messages.length; i++) {
        if (state.phase0Interrupted) break;

        const msg = CONFIG.phase0Messages[i];
        const purity = PHASE0_PURITIES[i] ?? 12;
        messageQueue.add(msg.text, false, {
            instant: msg.instant,
            preDelay: msg.delay || 0,
            purity
        });

        await waitForQueueEmpty();
        if (state.phase0Interrupted) break;
        state.conversationHistory.push({ role: 'sentinel', text: msg.text, purity });
    }

    if (!state.phase0Interrupted) {
        enableUserInput();
    }
}

function waitForQueueEmpty() {
    return new Promise(resolve => {
        const checkInterval = setInterval(() => {
            if (!messageQueue.isProcessing && messageQueue.queue.length === 0) {
                clearInterval(checkInterval);
                resolve();
            }
        }, 100);
    });
}

function enableUserInput() {
    state.userInputEnabled = true;
    elements.userInput.disabled = false;
    updateComposer();
    elements.sendBtn.disabled = false;
    const inputArea = document.querySelector('.terminal-input-area');
    if (inputArea) inputArea.classList.add('input-active');
}

function disableUserInput() {
    state.userInputEnabled = false;
    elements.userInput.disabled = true;
    updateComposer();
    elements.sendBtn.disabled = true;
    const inputArea = document.querySelector('.terminal-input-area');
    if (inputArea) inputArea.classList.remove('input-active');
}

// ==================== PROMPT 系统 ====================

// The transcript and the eventual archive must go to the same trusted service.
function replyEndpoint() {
    const configured = document.querySelector('meta[name="sa-reply-endpoint"]')?.content.trim();
    if (!configured) throw new Error('unavailable');
    const url = new URL(configured);
    if (url.origin !== 'https://signal-attenuation-reply.wellwellwell-m-sa.workers.dev' ||
        url.username || url.password || url.pathname !== '/reply' || url.search || url.hash) {
        throw new Error('unavailable');
    }
    return url;
}

async function fetchModelTurn(plan, history, parseTurn=readModelTurn) {
    const local = location.origin === 'http://127.0.0.1:8787';
    const endpoint = local ? '/api/reply' : replyEndpoint();
    const fullSession=plan.state.version===4;
    const recent = (fullSession ? history : transcriptWindow(history, 36, 15)).map(({role,text})=>({role,text}));
    const started=Date.now();
    const limit=fullSession ? 46000 : local ? 9000 : onPreviewPage ? 20000 : 27500;
    async function request(revision='') {
        const payload = {phase:1, turn:state.turnState, lane:local || onPreviewPage ? 'preview' : 'public',
            history:recent, ...(revision ? {revision} : {})};
        const elapsed=Date.now()-started;
        const response=await fetch(endpoint,{
            method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify(payload),redirect:'error',
            signal:AbortSignal.timeout(Math.max(1,limit-elapsed))
        });
        const body=await response.json().catch(()=>null);
        if (!response.ok) {
            console.warn('[B147] reply error:', response.status, body);
            if (response.status===502 && body?.error==='invalid_dialogue') return {reason:body.reason};
            throw new Error(response.status===429 ? body?.error==='rate_limited'?'rate':'budget' : 'unavailable');
        }
        let reason;
        const turn=parseTurn(body?.turn,plan, code=>{reason=code;});
        // v5.5.57 counts an invitation to use an alias even before a first name request.
        if (!fullSession && !local && !onPreviewPage && turn?.advance==='ask_name' && body.turn.meta?.initialNudge===true)
            turn.meta.initialNudge=true;
        return {turn,reason};
    }
    const first=await request();
    if (first.turn) return first.turn;
    // One guided rewrite for a returned draft, within the same wall-clock limit.
    // Do not repeat the player message in the transcript or retry unknown-timeout charges.
    if (!fullSession && (local || onPreviewPage) && isReplyRevision(first.reason) && Date.now()-started < limit-5500) {
        const revised=await request(first.reason);
        if (revised.turn) return revised.turn;
    }
    throw new Error('draft');
}

let retryRow = null;
function showTurnRetry(reason, returnFocus) {
    retryRow?.remove();
    const row = document.createElement('div');
    row.className = 'dialogue-end-container';
    const status = document.createElement('p');
    status.setAttribute('role','status');
    status.textContent = reason === 'budget' ? '通讯链路能量耗尽，当前频段暂时关闭。'
        : reason === 'rate' ? '当前频段过载，请稍候重新发出指令。'
        : 'B147信号暂时中断，可尝试重新发出指令。';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'restart-btn';
    retry.textContent = '[RETRY TRANSMISSION // 重试]';
    retry.addEventListener('click', () => {
        row.remove();
        retryRow=null;
        void runModelTurn(returnFocus);
    }, {once:true});
    const restart = document.createElement('button');
    restart.type='button';
    restart.className='restart-btn';
    restart.textContent='[RECONNECT // 重新连接]';
    restart.addEventListener('click',restartConversation,{once:true});
    row.append(status,retry,restart);
    elements.chatbox.appendChild(row);
    retryRow=row;
    messageQueue.scrollToBottom();
    if (returnFocus) retry.focus();
}

async function runModelTurn(returnFocus) {
    const plan = protocol.turnPlan(state.turnState,state.conversationHistory);
    loadingIndicator.show();
    let reply;
    try {
        reply = await fetchModelTurn(plan,state.conversationHistory,protocol.readModelTurn);
    } catch (error) {
        loadingIndicator.hide();
        persistence.save();
        showTurnRetry(error.message,returnFocus);
        return;
    }
    const prevStage = state.turnState.stage;
    state.turnState = protocol.applyModelTurn(state.turnState,reply);
    if (reply.meta?.initialNudge) state.turnState.nudges=1;
    state.identity = state.turnState.identity;
    const bubbles=displayBubbles(reply.messages);
    let spoken = bubbles;
    if (reply.advance==='end') {
        state.dialogueEnded=true;
        if(journalEnabled()) state.sentinelLog=reply.sentinelLog;
        state.connectionTicket=createConnection(state.identity,state.conversationHistory,2,{ helped: Boolean(state.turnState.facts?.healed) });
        state.pendingClosing=null;
        if(journalEnabled()) {
            // A reload during issuance must reuse this ticket and journal.
            state.pendingClosing=bubbles;
            persistence.save();
        }
        const archiveHistory = [...state.conversationHistory, ...bubbles.map(text => ({ role: 'sentinel', text }))];
        // Retry the same ticket before rendering, preserving the model's message order.
        state.connectionCode = await issueConnectionCode(archiveHistory).catch(() => null);
        if (!state.connectionCode) {
            state.connectionCode = await issueConnectionCode(archiveHistory).catch(() => null);
        }
        if (!/^[A-Z]{2}\d{4}$/.test(state.connectionCode)) {
            // Keep everything from the missing code onward in order, even across reload.
            const at = bubbles.findIndex(line => CODE_PLACEHOLDER.test(line));
            state.pendingClosing = bubbles.slice(at);
            spoken = bubbles.slice(0,at);
        } else {
            state.pendingClosing=null;
            spoken = applyConnectionCode(bubbles, state.connectionCode);
        }
    }
    loadingIndicator.hide();
    if(journalEnabled() && state.turnState.warning) plan.signalLow=true;
    const purities = turnPurities(prevStage, reply, plan, spoken.length);
    for (let i = 0; i < spoken.length; i++) {
        const text = spoken[i];
        const { purity, surgeFrom, decay } = purities[i];
        state.conversationHistory.push({role:'sentinel',text,purity,...(decay ? {decay:true} : {})});
        messageQueue.add(text,false,{purity,surgeFrom,decay});
    }
    if(journalEnabled()) persistence.save();
    await waitForQueueEmpty();
    persistence.save();
    if (state.dialogueEnded) {
        await showDialogueEnd(true,true);
        return;
    }
    enableUserInput();
    if (returnFocus && document.activeElement===document.body) elements.userInput.focus();
}

async function handleSend() {
    const val=[...elements.userInput.value.trim()].slice(0,50).join('').trim();
    if (!val || !state.userInputEnabled || state.isProcessing) return;
    const returnFocus=elements.form.contains(document.activeElement);
    followLatest = true;
    disableUserInput();
    state.currentPhase++;
    state.conversationHistory.push({role:'operator',text:val});
    messageQueue.add(val,true,{instant:true});
    elements.userInput.value='';
    // Pick one of 2 × 3 × 2 combinations before saving the pending turn.
    if (journalEnabled()) {
        const slot=state.turnState.journalSet;
        if (!Number.isInteger(slot) || slot<0 || slot>=12)
            state.turnState.journalSet=Math.floor(Math.random()*12);
    }
    persistence.save();
    await runModelTurn(returnFocus);
}

async function issueConnectionCode(archiveHistory = state.conversationHistory) {
    if (location.origin === 'http://127.0.0.1:8787' && state.connectionTicket) {
        return state.connectionTicket;
    }
    const endpoint = replyEndpoint();
    const response = await fetch(new URL('/connections', endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...(journalEnabled() ? {turnVersion:4} : {}),
            ticket: state.connectionTicket,
            memory: journalEnabled() ? protocol.exportSessionMemory(state.turnState, archiveHistory, state.sentinelLog)
                                     : protocol.exportSessionMemory(state.turnState, archiveHistory)
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Connection service unavailable');
    const { code } = await response.json();
    if (!/^[A-Z]{2}\d{4}$/.test(code)) throw new Error('Invalid connection code');
    return code;
}

function openCodeDialog(trigger) {
    const dialog = document.createElement('dialog');
    dialog.className = 'connection-dialog mono';
    dialog.setAttribute('aria-labelledby', 'connection-title');
    dialog.innerHTML = `
        <div class="connection-header">
            <h2 id="connection-title"><span aria-hidden="true">//</span> CONNECTION CODE</h2>
            <form method="dialog"><button class="connection-icon" aria-label="Close">×</button></form>
        </div>
        <div class="connection-value">
            <code></code>
            <button type="button" class="connection-icon" aria-label="Copy code" title="Copy code" autofocus>
                <span class="connection-copy" aria-hidden="true"></span>
            </button>
        </div>
        <p class="sr-only" role="status"></p>
    `;
    const code = dialog.querySelector('code');
    code.textContent = state.connectionCode;
    const copyButton = dialog.querySelector('[aria-label="Copy code"]');
    copyButton.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(code.textContent);
            copyButton.classList.add('is-copied');
            copyButton.querySelector('span').textContent = '✓';
            dialog.querySelector('[role="status"]').textContent = 'Copied';
        } catch {
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(code);
            selection.removeAllRanges();
            selection.addRange(range);
            dialog.querySelector('[role="status"]').textContent = 'Code selected. Copy it manually.';
        }
    });
    dialog.addEventListener('close', () => {
        dialog.remove();
        trigger.focus();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
}

async function showDialogueEnd(openAutomatically = true, alreadyRetried = false) {
    state.dialogueEnded = true;
    disableUserInput();
    persistence.save();

    const endMessage = document.createElement('div');
    endMessage.className = 'dialogue-end-container';
    endMessage.innerHTML = `
        <div class="dialogue-end-signal">━━━━━ 信号丢失 ━━━━━</div>
        <div class="dialogue-end-status">SIGNAL LOST // CONNECTION TERMINATED</div>
        <button type="button" lang="en" class="restart-btn" data-connection hidden>[CONNECTION CODE]</button>
        <button type="button" lang="en" class="restart-btn" data-restart>[RECONNECT]</button>
    `;
    const codeButton = endMessage.querySelector('[data-connection]');
    const restartButton = endMessage.querySelector('[data-restart]');
    let logButton;
    if(journalEnabled() && state.sentinelLog) {
        logButton=document.createElement('button');
        logButton.className='restart-btn';
        logButton.type='button';
        logButton.lang='en';
        logButton.textContent='[SENTINEL LOG]';
        logButton.hidden=true;
        restartButton.before(logButton);
    }
    const showJournal=()=>{
        if(!logButton || !endMessage.isConnected) return;
        offerJournal(logButton,state.sentinelLog,{
            code: state.connectionCode,
            notify: !state.logNotified,
            firstRead: !state.logRead,
            onNotified(){ state.logNotified=true; persistence.save(); },
            onRead(){ state.logRead=true; persistence.save(); }
        });
        messageQueue.scrollToBottom();
    };
    restartButton.addEventListener('click', restartConversation);

    function offerCodeRetry() {
        codeButton.textContent = '[RETRY CODE]';
        codeButton.onclick = () => void displayCode(true);
        codeButton.hidden = false;
        elements.chatbox.appendChild(endMessage);
    }

    async function displayCode(open) {
        codeButton.disabled = true;
        restartButton.disabled = true;
        try {
            if (!state.connectionCode) {
                const pending = state.pendingClosing ?? [];
                const archive = [...state.conversationHistory,...pending.map(text=>({role:'sentinel',text}))];
                state.connectionCode = await issueConnectionCode(archive);
                if (pending.length) {
                    const lines = applyConnectionCode(pending, state.connectionCode);
                    for (const text of lines) {
                        state.conversationHistory.push({role:'sentinel',text});
                        messageQueue.add(text,false);
                    }
                    state.pendingClosing = null;
                    persistence.save();
                    await waitForQueueEmpty();
                } else {
                    persistence.save();
                }
            }
            codeButton.hidden = false;
            elements.chatbox.appendChild(endMessage);
            if (journalEnabled()) {
                offerCodeCopy(codeButton,state.connectionCode);
                showJournal();
            } else {
                codeButton.textContent = '[CONNECTION CODE]';
                codeButton.onclick = () => openCodeDialog(codeButton);
                if (open) openCodeDialog(codeButton);
            }
        } catch {
            offerCodeRetry();
        } finally {
            restartButton.disabled = false;
            codeButton.disabled = false;
            messageQueue.scrollToBottom();
        }
    }

    if (alreadyRetried && !state.connectionCode && state.pendingClosing) {
        offerCodeRetry();
        messageQueue.scrollToBottom();
    } else {
        await displayCode(openAutomatically);
    }
}

function restartConversation() {
    // 清除持久化数据
    persistence.clear();

    // 重置状态
    state.currentPhase = 0;
    protocol = currentProtocol;
    state.flowVersion = 3;
    state.turnState = freshTurnState();
    retryRow = null;
    state.conversationHistory = [];
    state.userInputEnabled = false;
    state.dialogueEnded = false;
    state.isProcessing = false;
    state.phase0Interrupted = false;
    state.identity = null;
    state.connectionCode = null;
    state.connectionTicket = null;
    state.sentinelLog = '';
    state.logNotified = false;
    state.logRead = false;
    state.pendingClosing = null;

    // 清空消息队列
    messageQueue.clear();

    // 重新开始
    startPhase0();
}

// ==================== 对话恢复 ====================

function restoreConversation() {
    const saved = persistence.load();
    if (!saved || !Array.isArray(saved.history) || !saved.history.length ||
        !Number.isInteger(saved.phase) || saved.phase < 1) return false;
    const ended=Boolean(saved.ended || (saved.flowVersion!==2 && saved.flowVersion!==3 && saved.phase===4));
    if (saved.flowVersion!==3 && !ended) return false;
    if (saved.flowVersion===3 && !validTurnState(saved.turnState)) {
        // Finish a saved public v3 conversation with its own rules until reconnect.
        if (onPreviewPage || saved.turnState?.version!==undefined || !classicProtocol.validTurnState(saved.turnState)) return false;
        protocol=classicProtocol;
    }

    state.conversationHistory = saved.history;
    state.currentPhase = saved.phase;
    state.flowVersion = saved.flowVersion ?? 1;
    state.turnState = saved.turnState ?? freshTurnState();
    state.dialogueEnded = ended;
    state.identity = saved.identity ?? null;
    state.sentinelLog = journalEnabled() && ended && typeof saved.sentinelLog==='string' ? saved.sentinelLog : '';
    state.logNotified = saved.logNotified===true;
    state.logRead = saved.logRead===true;
    state.connectionCode = saved.connectionCode ?? null;
    state.connectionTicket = saved.connectionTicket ?? null;
    state.pendingClosing = Array.isArray(saved.pendingClosing) && saved.pendingClosing.every(s=>typeof s==='string')
        ? saved.pendingClosing : typeof saved.closingLead==='string' ? [saved.closingLead] : null;
    state.phase0Interrupted = true; // 恢复的对话已经跳过了 Phase 0

    // 重新渲染所有消息（instant 模式）
    elements.chatbox.innerHTML = '';
    for (const msg of saved.history) {
        const isOperator = msg.role === 'operator';
        const row = messageQueue.createMessageElement(msg.text, isOperator, { purity: msg.purity, decay: msg.decay });
        const contentEl = row.querySelector('p');
        contentEl.textContent = msg.text;
        elements.chatbox.appendChild(row);
    }

    messageQueue.scrollToBottom();

    // 如果对话已结束，显示结束界面
    if (state.dialogueEnded) {
        void showDialogueEnd(false);
    } else if (state.conversationHistory.at(-1)?.role === 'operator') {
        showTurnRetry('unavailable', false);
    } else {
        enableUserInput();
    }


    return true;
}

// ==================== 事件监听 ====================

elements.form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});
elements.form.addEventListener('submit', event => {
    event.preventDefault();
    void handleSend();
});

try {
    localStorage.removeItem('b147_api_key');
} catch {
    // The dialogue remains usable when browser storage is blocked.
}

disableUserInput();
if (!restoreConversation()) void startPhase0();
