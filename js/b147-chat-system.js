import { createConnection, helpAt, introducedName, rememberName, planConnection, identityNote, addressFarewell, nameQuestion, SNOW_REQUEST, HEAL_NOTICE, SNOW_REVEAL, NAME_QUESTION, MAX_CONNECTION_TURNS } from './connection.mjs?v=b147-dialogue-v4.2';
import { buildB147Prompt, buildStoryPrompt, dialogueContext, fallbackB147, fallbackB147Closing, fallbackStory, formatB147Closing, readB147Closing, readB147Reply, transcriptWindow } from './b147-voice.mjs?v=b147-dialogue-v4';

// ==================== 配置 ====================

const CONFIG = {
    typewriter: {
        charDelay: 60,
        punctuationDelay: 200,
        messageGap: 1000,
        punctuationMarks: ['。', '，', '！', '？', '…', '.', ',', '!', '?', ':', '：', '——', '—']
    },

    phase0Messages: [
        { text: "哨兵B147，请求与向导连接。", instant: true, delay: 0 },
        { text: "重复：哨兵B147，请求与向导连接。", delay: 2000 },
        { text: "……有人吗？", delay: 2000 },
        { text: "有人的话，回我一句。", delay: 2000 }
    ],

    persistence: {
        storageKey: 'b147_conversation',
        expiryMs: 86400000 // 24 小时
    }
};

// ==================== 全局状态 ====================

const state = {
    currentPhase: 0,
    flowVersion: 2,
    conversationHistory: [],
    userInputEnabled: false,
    dialogueEnded: false,
    isProcessing: false,
    phase0Interrupted: false,
    identity: null,
    connectionCode: null,
    connectionTicket: null,
    closingLead: null
};

// ==================== 对话持久化 ====================

const persistence = {
    save() {
        try {
            const data = {
                history: state.conversationHistory,
                phase: state.currentPhase,
                flowVersion: state.flowVersion,
                ended: state.dialogueEnded,
                identity: state.identity,
                connectionCode: state.connectionCode,
                connectionTicket: state.connectionTicket,
                closingLead: state.closingLead,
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
                    ${this.frames[0]} 正在建立信号连接...
                </p>
            </div>
        `;

        elements.chatbox.appendChild(row);
        this.element = row;
        messageQueue.scrollToBottom();

        // 动画循环
        this.frameIndex = 0;
        const messages = [
            '正在建立信号连接...',
            '解析信号频率...',
            '同步意识通道...',
            '等待哨兵响应...'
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

        const messageElement = this.createMessageElement(text, isOperator);
        elements.chatbox.appendChild(messageElement);
        const contentElement = messageElement.querySelector('p');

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

    createMessageElement(text, isOperator) {
        const row = document.createElement('div');
        row.className = `message-row ${isOperator ? 'message-operator' : 'message-sentinel'}`;

        const meta = isOperator ?
            `<span>[OPERATOR_UNKNOWN] // UPLINK</span> <span class="text-[var(--primary)]">>>></span>` :
            `<span class="text-xl">⚔️</span> <span>[SENTINEL_B147] // INCOMING STREAM</span>`;

        const colorClass = isOperator ? 'text-[var(--primary)]' : 'text-gray-300';
        const techFooter = isOperator ?
            'UPLOAD STATUS: SUCCESS' :
            'SIGNAL PURITY: 94%';

        row.innerHTML = `
            <div class="message-meta">${meta}</div>
            <div class="message-bubble">
                <p class="${colorClass} text-lg"></p>
                <div class="tech-footer ${isOperator ? 'text-[var(--primary)]/70' : 'text-[var(--accent)]/70'}">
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
    state.currentPhase = 0;
    disableUserInput();
    elements.chatbox.innerHTML = '';

    for (let i = 0; i < CONFIG.phase0Messages.length; i++) {
        if (state.phase0Interrupted) break;

        const msg = CONFIG.phase0Messages[i];
        messageQueue.add(msg.text, false, {
            instant: msg.instant,
            preDelay: msg.delay || 0
        });

        await waitForQueueEmpty();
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
    elements.userInput.placeholder = 'Inject Command Protocol...';
    elements.sendBtn.disabled = false;
    const inputArea = document.querySelector('.terminal-input-area');
    if (inputArea) inputArea.classList.add('input-active');
}

function disableUserInput() {
    state.userInputEnabled = false;
    elements.userInput.disabled = true;
    elements.userInput.placeholder = 'Awaiting Transmission...';
    elements.sendBtn.disabled = true;
    const inputArea = document.querySelector('.terminal-input-area');
    if (inputArea) inputArea.classList.remove('input-active');
}

// ==================== PROMPT 系统 ====================

function scriptedFarewell(history, knowsName) {
    const d = dialogueContext(history, knowsName);
    if (d.goodbye || d.nameDeclined) {
        return [helpAt(4), '好。那就说到这儿。'];
    }
    return [
        helpAt(4),
        state.identity.source === 'player'
            ? `${state.identity.name}。你刚才说的，我记得。`
            : '刚才是我在叫人。下次你也可以叫我。',
        '信号开始衰减了……'
    ];
}

async function getReplies(phase, givenName, story = '') {
    const history = state.conversationHistory;
    const knowsName = Boolean(givenName);
    const closing = phase === 4;
    const fallback = story ? fallbackStory(story, history) :
        closing ? fallbackB147Closing(history, knowsName) : fallbackB147(phase, history, knowsName);
    const local = location.origin === 'http://127.0.0.1:8787';
    const publicEndpoint = document.querySelector('meta[name="sa-reply-endpoint"]')?.content.trim();
    if (!local && !publicEndpoint) return fallback;

    try {
        const endpoint = local ? '/api/reply' : new URL(publicEndpoint);
        if (!local && (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password)) {
            return fallback;
        }
        const recent = transcriptWindow(history, local ? 8 : 6, closing || story ? 4 : 3);
        const payload = local
            ? { instructions: story ? buildStoryPrompt(story, history, knowsName) : buildB147Prompt(phase, history, knowsName), history: recent }
            : { phase, history: recent, knowsName, ...(story ? { story } : {}) };
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            redirect: 'error',
            signal: AbortSignal.timeout(local ? 9000 : 13500)
        });
        if (!response.ok) return fallback;
        const { reply } = await response.json();
        const parsed = closing ? readB147Closing(reply, history, knowsName, Boolean(story)) :
            readB147Reply(reply, history, knowsName, Boolean(story));
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
}

async function handleSend() {
    const val = elements.userInput.value.trim();

    if (!val || !state.userInputEnabled || state.isProcessing) return;

    state.conversationHistory.push({ role: 'operator', text: val });
    messageQueue.add(val, true, { instant: true });
    const returnFocus = elements.form.contains(document.activeElement);
    elements.userInput.value = '';
    disableUserInput();

    await waitForQueueEmpty();

    const round = ++state.currentPhase;
    if (state.flowVersion === 2) {
        await playStoryTurn(returnFocus);
        return;
    }
    const phase = round;
    if (phase === 4) {
        state.identity = rememberName(state.conversationHistory);
        state.connectionTicket = createConnection(state.identity, state.conversationHistory);
    }

    loadingIndicator.show();
    const givenName = introducedName(state.conversationHistory);
    // Generate only the sentence that introduces the code. Neither the code nor the ticket goes to the model.
    const closingTask = phase === 4 ? getReplies(phase, givenName) : null;
    const codeTask = phase === 4 ? issueConnectionCode().catch(() => null) : null;
    const aiMessages = closingTask ? scriptedFarewell(state.conversationHistory, Boolean(givenName)) : await getReplies(phase, givenName);

    // 隐藏加载指示器
    loadingIndicator.hide();

    // 逐条添加消息到队列
    for (const msg of aiMessages) {
        state.conversationHistory.push({ role: 'sentinel', text: msg });
        messageQueue.add(msg, false, { instant: false });
    }

    await waitForQueueEmpty();

    // 保存对话状态
    persistence.save();

    // 检查结束
    if (state.currentPhase >= 4) {
        void showDialogueEnd(true, closingTask, codeTask);
    } else {
        enableUserInput();
        if (returnFocus && document.activeElement === document.body) elements.userInput.focus();
    }
}

async function playStoryTurn(returnFocus) {
    const flow = planConnection(state.conversationHistory, state.identity);
    const queue = text => {
        state.conversationHistory.push({ role: 'sentinel', text });
        messageQueue.add(text, false);
    };
    if (flow.requestSnow) {
        // The request is shown only after a real operator response.
        queue('……听见了。');
        queue(SNOW_REQUEST);
    } else {
        // Capture the last user message before inserting the guaranteed story lines.
        const needsReply = flow.wantsToChat || (!flow.reveal && !flow.askName && !flow.retryName && !flow.establish);
        const replyTask = needsReply || flow.end ? getReplies(flow.end ? 4 : flow.reveal ? 1 : 3, flow.end ? flow.identity.name : flow.name, flow.story) : null;
        if (flow.reveal) {
            queue(HEAL_NOTICE);
            queue(SNOW_REVEAL);
        }
        if (flow.end) {
            state.identity = flow.identity;
            state.connectionTicket = createConnection(flow.identity, state.conversationHistory, 2);
            state.dialogueEnded = true;
            const codeTask = issueConnectionCode().catch(() => null);
            await waitForQueueEmpty();
            persistence.save();
            await showDialogueEnd(true, replyTask, codeTask);
            return;
        }
        // Quiet turn: advance the name beat instead of filling the silence.
        if (replyTask) {
            if (flow.reveal) await waitForQueueEmpty();
            loadingIndicator.show();
            const lines = await replyTask;
            loadingIndicator.hide();
            const usable = lines.filter(line => !nameQuestion(line) &&
                !(flow.reveal && /精神图景.{0,10}雪花|手指.{0,5}(?:弯|动|握)/u.test(line)));
            usable.slice(0, flow.reveal || flow.askName || flow.retryName ? 1 : 2).forEach(queue);
            if (!flow.reveal && !flow.askName && !flow.retryName && !flow.establish && !usable.length) queue(fallbackStory(flow.story, state.conversationHistory)[0]);
        }
        if (flow.askName) queue(NAME_QUESTION);
        if (flow.retryName) queue(flow.retryName);
        if (flow.establish) {
            state.identity = flow.identity;
            queue(identityNote(flow.identity));
        }
    }
    await waitForQueueEmpty();
    persistence.save();
    enableUserInput();
    if (returnFocus && document.activeElement === document.body) elements.userInput.focus();
}

async function issueConnectionCode() {
    if (location.origin === 'http://127.0.0.1:8787' && state.connectionTicket) {
        return state.connectionTicket;
    }
    const endpoint = document.querySelector('meta[name="sa-reply-endpoint"]')?.content.trim();
    if (!endpoint) throw new Error('Connection service unavailable');
    const response = await fetch(new URL('/connections', endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: state.connectionTicket }),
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

async function showDialogueEnd(openAutomatically = true, closingTask = null, codeTask = null) {
    state.dialogueEnded = true;
    disableUserInput();
    if (!state.connectionCode && !state.connectionTicket) {
        state.identity = state.flowVersion === 2 ? planConnection(state.conversationHistory, state.identity).identity : rememberName(state.conversationHistory);
        state.connectionTicket = createConnection(state.identity, state.conversationHistory, state.flowVersion);
    }
    persistence.save();

    const endMessage = document.createElement('div');
    endMessage.className = 'dialogue-end-container';
    endMessage.innerHTML = `
        <div class="dialogue-end-signal">━━━━━ 信号丢失 ━━━━━</div>
        <div class="dialogue-end-status">SIGNAL LOST // CONNECTION TERMINATED</div>
        <button type="button" class="restart-btn" data-connection hidden>[CONNECTION CODE]</button>
        <button type="button" class="restart-btn" data-restart>[RECONNECT // 重新连接]</button>
    `;
    const codeButton = endMessage.querySelector('[data-connection]');
    const restartButton = endMessage.querySelector('[data-restart]');
    restartButton.addEventListener('click', restartConversation);

    async function displayCode(open) {
        codeButton.disabled = true;
        restartButton.disabled = true;
        try {
            if (!state.connectionCode) {
                if (closingTask) {
                    loadingIndicator.show();
                    state.closingLead = await closingTask;
                    loadingIndicator.hide();
                    closingTask = null;
                    persistence.save();
                }
                const pending = codeTask;
                codeTask = null;
                const code = pending ? await pending : await issueConnectionCode();
                if (!code) throw new Error('Connection service unavailable');
                state.connectionCode = code;
                const lead = state.closingLead || fallbackB147Closing(state.conversationHistory, Boolean(introducedName(state.conversationHistory)));
                const line = formatB147Closing(state.flowVersion === 2 ? addressFarewell(lead, state.identity) : lead, code);
                state.conversationHistory.push({ role: 'sentinel', text: line });
                messageQueue.add(line, false);
                persistence.save();
                await waitForQueueEmpty();
                endMessage.remove();
            }
            codeButton.textContent = '[CONNECTION CODE]';
            codeButton.onclick = () => openCodeDialog(codeButton);
            codeButton.hidden = false;
            elements.chatbox.appendChild(endMessage);
            if (open) openCodeDialog(codeButton);
        } catch {
            codeButton.textContent = '[RETRY CODE]';
            codeButton.onclick = () => void displayCode(true);
            codeButton.hidden = false;
            elements.chatbox.appendChild(endMessage);
        } finally {
            restartButton.disabled = false;
            codeButton.disabled = false;
            messageQueue.scrollToBottom();
        }
    }

    await displayCode(openAutomatically);
}

function restartConversation() {
    // 清除持久化数据
    persistence.clear();

    // 重置状态
    state.currentPhase = 0;
    state.flowVersion = 2;
    state.conversationHistory = [];
    state.userInputEnabled = false;
    state.dialogueEnded = false;
    state.isProcessing = false;
    state.phase0Interrupted = false;
    state.identity = null;
    state.connectionCode = null;
    state.connectionTicket = null;
    state.closingLead = null;

    // 清空消息队列
    messageQueue.clear();

    // 重新开始
    startPhase0();
}

// ==================== 对话恢复 ====================

function restoreConversation() {
    const saved = persistence.load();
    if (!saved || !Array.isArray(saved.history) || saved.history.length === 0 ||
        !Number.isInteger(saved.phase) || saved.phase < 1 || saved.phase > (saved.flowVersion === 2 ? MAX_CONNECTION_TURNS : 4)) {
        return false;
    }

    // 恢复状态
    state.conversationHistory = saved.history;
    state.currentPhase = saved.phase;
    state.flowVersion = saved.flowVersion === 2 ? 2 : 1;
    state.dialogueEnded = (state.flowVersion === 1 && saved.phase === 4) || Boolean(saved.ended);
    state.identity = saved.identity ?? null;
    state.connectionCode = saved.connectionCode ?? null;
    state.connectionTicket = saved.connectionTicket ?? null;
    state.closingLead = typeof saved.closingLead === 'string' ? saved.closingLead : null;
    state.phase0Interrupted = true; // 恢复的对话已经跳过了 Phase 0

    // 重新渲染所有消息（instant 模式）
    elements.chatbox.innerHTML = '';
    for (const msg of saved.history) {
        const isOperator = msg.role === 'operator';
        const row = messageQueue.createMessageElement(msg.text, isOperator);
        const contentEl = row.querySelector('p');
        contentEl.textContent = msg.text;
        elements.chatbox.appendChild(row);
    }

    messageQueue.scrollToBottom();

    // 如果对话已结束，显示结束界面
    if (state.dialogueEnded) {
        void showDialogueEnd(false);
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
