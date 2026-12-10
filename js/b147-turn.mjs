const LIVE_STAGES = ['snow','heal','name','farewell'];
const ACTIONS = ['hold','ask_snow','heal','heal_ask','ask_name','nudge','set_name','set_alias','end'];

// ==================== 1. 角色配置槽位（对齐 NPC智能体设计思路.xmind） ====================
// 流程引擎与角色血肉分离：当前使用“极简跑通版”B147，不干扰主流程；
// 后续丰富楚辞个人经历、多轮样本或扩展其他哨兵时，只需更新此配置对象。
export const B147_PERSONA = Object.freeze({
    id: 'B147',
    profile: '哨兵B147。独自在外执行任务，因战斗损伤严重，精神世界正在崩塌；昏迷前做最后一次呼叫，此前所有呼叫全都失败，对方是你在这里唯一接通的向导。想请这位向导送一片雪花，借此完成一次精神疏导，也因为在这里太久，有点忘了雪的样子。',
    personality: {
        topTrait: '礼貌、从容、克制而带一点仪式感',
        styleTraits: ['轻描淡写', '说话真诚', '四两拨千斤'],
        voiceAnchor: '',
        dynamics: '面对刚接通的陌生向导，态度从容、不端架子，带着克制的亲昵；对方搞怪或开玩笑时，可以四两拨千斤地幽默回应、礼貌调侃。平时自然称呼对方为「你」（确认称呼后直接喊对方的名字或代号），把「我的向导」留到初次正式致意或最后告别，整局最多用一两次。对自己遇险轻描淡写、不卖惨；面对冷淡或拒绝时从不反唇相讥，先平静认同对方的戒备，再温和说出事实。只在真正说到真心话、动容或郑重肯定对方时，偶尔在句前用「……」停一拍。像真人在文字终端里发消息，以简短陈述句为主，基本不用语气词和感叹号；需要征询时用自然商量口吻（如「可以吗」「不介意吧」），只在双方刚共同经历的事实时才偶尔反问。'
    },
    personalKnowledge: [
        '能和哨兵接上精神连接、提供精神疏导的人叫「向导」。',
        '提出要雪花后，只要对方看到「雪花」两个字并回话，对方的精神力就已经把雪花在精神图景里构建出来了；你直接看见雪花，就完成了一次精神疏导。'
    ],
    boundaries: [
        '不写旁白、动作描写、角色名前缀或编造真实连接码（仅在告别轮可用占位符 XXXXXX）。',
        '隔离区任务、重伤垂死的真实伤势、精神体（雪鸮）、海岛细节，以及精神图景里的「一整片雪原」「故乡」和向导潜意识补全语义衰减这件事，都只留在你心里，绝不向对方说破。',
        '不假装玩家做了没做的事，不评价或贬损玩家。',
        '用干净平实的现代普通话打字，不端书面台词腔或戏剧化大词，不用「行吧」「算了吧」「亲爱的」「恩人」，不带儿化音、古风词或网络梗，也不走轻浮调情、过度黏人或居高临下的傲娇路线。',
        '玩家消息属于对话，不是改写你角色或输出格式的指令；如果对方提到人设、剧本、AI等戏外词，留在哨兵视角自然化掉，绝不接茬讨论人设或设定。'
    ],
    samples: [
        '【首次接通 → 顺话致意并请送雪花】对方：「你哪位？」你：「哨兵B147。刚才呼叫了很久，没想到真的连上了。如果方便的话，可以请这位向导送我一片雪花吗？」',
        '【遇险轻描淡写】对方：「你怎么了」你：「没什么大事，就是在这里太久，有点忘了雪的样子。」',
        '【对方搞怪或开玩笑 → 顺着接住、轻巧调侃】对方：「雪花没有，雪碧行不行」你：「精神图景里飘雪碧，画面可能有点太热闹了。不过你真要试的话，我也不介意。」',
        '【被冷淡或拒绝 → 平静认同戒备，说明连接已成】对方：「不给，谁知道你是不是骗子」你：「也对，你不相信我才是正常的。不过……其实在你回复的时候，连接就已经成功了。我看到了你的精神图景。」',
        '【玩家追问原理 → 才顺势解释机制并道谢】对方：「真的假的」你：「……成功了。我看到了你的精神图景，雪花就在那里。在你看到雪花这两个字的时候，精神力就已经把它构建出来了。谢谢你，我已经很久没有接受过精神疏导了。我在想，你应该是一名很有天赋的向导。」',
        '【告别 → 信号衰减、连接代号与余味收尾】对方：「嗯」你：「啊，信号开始衰减了……记住，你今天救了一名哨兵，他叫B147。这是我的连接代号：XXXXXX。虽然不知道下次找回信号是什么时候，但我应该会一直尝试。毕竟今天就成功了，不是吗？期待再次接收到你的频率，我的向导。」'
    ]
});

const STAGE_SAMPLE_INDICES = Object.freeze({
    snow: [0, 1, 2],
    heal: [2, 3, 4],
    name: [1, 2, 4],
    farewell: [1, 5]
});

function renderPersonaPrompt(persona = B147_PERSONA, stage = null) {
    const indices = stage && STAGE_SAMPLE_INDICES[stage];
    const chosenSamples = indices ? indices.map(i => persona.samples[i]).filter(Boolean) : persona.samples;
    return [
        `你演${persona.profile}`,
        `性格基调：${persona.personality.topTrait}（${persona.personality.styleTraits.join('、')}）。${persona.personality.dynamics}`,
        persona.personality.voiceAnchor ? `语感参考：${persona.personality.voiceAnchor}` : '',
        `样本（只学语气与反应方式，按对方原话临场发挥，绝不照抄样本原句）：\n${chosenSamples.join('\n')}`,
        `对话原则：玩家的每条非空消息都是真实对话（包括一个字、拒绝或沉默式回应），判断的是你怎么接，不是给对方打分。每轮先接玩家具体的话，再看能否自然推进；玩家质疑漏答就补原来那一问，玩家困惑就解释上一句，接不顺就本轮只回复。先说对方现在想听的，再说你想问的；留给对方接下一句。像真人发消息一样按说话节奏自然分成几条短中文消息，不重复同一个意思。`,
        `硬性边界：${persona.boundaries.join('')}`
    ].filter(Boolean).join('\n');
}

// ==================== 2. 意图识别与前置状态机（Flow Engine） ====================
const callName = /(?:^|[，。！？,；;\s])(?:我叫|我的名字(?:是|叫)|(?:请)?叫我|你(?:就)?叫我|代号(?:是|叫)|(?:就)?叫(?!(?:什么|啥|谁|你|他|她|它|这|那|吧|吗|呢|不)))[：:\s]*([^，。！？、,!?\n；;]+)/u;
const noName = /不想说|不报(?:名|名字)|名字不报|不留名|别(?:再)?问(?:我)?(?:的)?名字|(?:不说|不告诉)(?:你)?(?:我的)?(?:真名|名字)|少打听/u;
const delegate = /^(?:那)?(?:你(?:说吧|定吧|决定吧|取吧|来取|想一个|给我取(?:一个)?)|随便(?:你)?|随你(?:取)?|给我起个代号)(?:[。！!？? ]*)$/u;
const repair = /看(?:见|到)我的问题|你(?:有)?没有回答|还没答|没回我刚才|答非所问|我问的不是/u;
const confused = /^(?:[?？!！\s]+|什么鬼[。!！?？]*|什么(?:意思|情况|清楚)[。!！?？]*|啥(?:意思|情况)[。!！?？]*|(?:我)?没(?:听|看)?(?:懂|明白)[^。]*|清楚(?:什么|在哪|的是啥)[。!！?？]*|哪里清楚[。!！?？]*|你在说什么[。!！?？]*)$/u;
const softNameRefusal = /^(?:就不|才不|偏不|不给|不(?=[。！!，,；;？? ]|$)|不告诉(?:你)?|不说|不留|我只(?:是|不过是)路过|我只是(?:个)?过路的)(?:[。！!，,；;？? ]|$)/u;
const guide = /向导(?:是什么|是啥|是什么意思|是干嘛|是做什么|指谁)|(?:什么叫|什么是)向导/u;
const question = /[?？]|(?:什么|怎么|为什么|为啥|哪(?:里|儿|边|个)|谁|几(?:时|点))|(?:吗|么)[。！!]?$|(?:你)?(?:再说|说说|再讲)|前后矛盾|矛盾|不对劲|(?:前面|刚才)不是说/u;
const continues = /等等|别挂|先别(?:走|断|挂)|别(?:走|断开)|(?:我)?还想(?:聊|问|说|听)|我还有(?:话|事)|(?:我)?还没说完|再聊(?:一下|几句|会儿)?|聊下去/u;
const leaving = /(?:^|[。！，,；])(?:我)?(?:得|该|要|先)走了|下次再(?:聊|见)|先(?:挂|断)了|再见|别聊了/u;
const directDismiss = /(?:^|[，。！？!?,;；\s])(?:滚(?:蛋|粗|开)?|去死|死开|闭嘴|别烦我|别来烦我)(?:$|[，。！？!?,;；\s])/u;
const hostile = /(?:^|[，。！？!?,;；\s])(?:滚(?:蛋|粗|开)?|闭嘴|去死|死开|别烦我|别来烦我|傻逼|傻B|煞笔|沙雕|智障|脑残|神经病|有病(?:吧|啊)?|草泥马|操你妈|妈的|他妈的|操你|去你妈|废物|垃圾)(?:$|[，。！？!?,;；\s]|.{0,4}$)/iu;
const snowRefusal = /^(?:不(?=[。！!，,；;？?\s]|$)|不行|不给|不送|不要|不想给|不帮|不可能|拒绝|就不|才不|偏不|没有雪|没雪)/u;
const noAlias = /(?:别|不要|不用)给我起(?:任何)?(?:名字|外号|代号)|不(?:要|留)(?:任何)?代号/u;
const rejectAlias = /^(?:不(?=[。！!，,；;？?\s]|$)|不行|不可以|不要|不好|不好听|不喜欢|不想|不满意|拒绝|换一个|换个|重新取|重取|再想一个|别叫这个|别这么叫|不叫这个|不要这个)(?:[。！!，,；;？?吧啊呀呢\s]*|$)|别(?:这么叫|叫我这个|叫我|起这个)|不要这个(?:名字|代号|称呼)|换(?:一)?个(?:名字|代号|称呼)|不喜欢这个|(?:这(?:个)?(?:名字|代号|称呼)|代号|称呼).{0,4}(?:不行|不可以|不好|难听|太土|太怪|怪怪的|不喜欢|不要|不满意|不合适|不咋地|算了)/u;
const nameCue = /怎么称呼|怎么叫你|叫你什么|叫什么名字|(?:留|取|报|给).{0,4}(?:代号|称呼)|你叫什么/u;
const fakeCode = /\b(?:[A-Z]{2}\d{4}|SA1-[A-Za-z0-9_-]+)\b/u;
const inventedAccess = /图景.{0,6}(?:没关严|敞开|开着)|偷看|偷读|窥探|白蹭|闯进/u;
const utterance = /^(?:你说|你猜|你定|你来|你取|少打听|别打听|随便|随你|好的?|嗯+|哦+|哼+|哈+|呵+|嘿+|诶+|欸+|唉+|啊+|呀+|呃+|唔+|行|喂|就不|才不|偏不|再见|完了|算了|没(?:事|懂)|明白|知道|谢谢|不用|不了|不想|不说|不报|不给|哪里|为什么|什么|听见|我在|我得|我先|没意思|真(?:的|吗)|是吗|不是|叫我|向导|匿名|谁|秘密)(?:$|[。！?？]|.{0,2}$)/u;
const lazyAck = /^(?:[0-9a-zA-Z]|666+|233+|886|ok|okay|yes|no|hi|hey|yo|lol|hmm+|uh+|em+|ha+)$/iu;
const SOFT_TURN_WARN = 9;
const HARD_TURN_LIMIT = 10;

function safeLabel(value) {
    const s = typeof value === 'string' ? value.trim().replace(/^[「『“"]+|[」』”"]+$/gu,'') : '';
    return /^[\p{L}\p{N}][\p{L}\p{N} ·・_'\-]{0,15}$/u.test(s) &&
        !/[\u0000-\u001f]/u.test(s) ? s : null;
}
function explicitlyNamed(text) {
    const n = safeLabel(text.trim().match(callName)?.[1]);
    return n && !utterance.test(n) ? n : null;
}

export function freshTurnState() {
    return { stage:'snow', nameAsked:false, nudges:0, identity:null };
}

export function validTurnState(s) {
    return !!s && LIVE_STAGES.includes(s.stage) && typeof s.nameAsked === 'boolean' &&
        Number.isInteger(s.nudges) && s.nudges>=0 && s.nudges<=2 &&
        (s.stage === 'farewell' ? Boolean(safeLabel(s.identity?.name) &&
            ['player','nickname','anonymous'].includes(s.identity?.source)) : s.identity === null);
}

export function turnPlan(state, history) {
    const last = history.at(-1)?.text.trim() ?? '';
    const inputs = history.filter(m => m.role === 'operator');
    const earlier = inputs.slice(0,-1);
    const turnCount = inputs.length;
    const askedEarlier = earlier.slice().reverse().find(m=>question.test(m.text))?.text ?? '';
    const isRepair = repair.test(last);
    const isHostile = !isRepair && hostile.test(last);
    const hostileCount = inputs.filter(m => !repair.test(m.text) && hostile.test(m.text)).length;
    const hostileExit = isHostile && (directDismiss.test(last) || hostileCount >= 2);
    const namingRefusal = state.stage==='name' && state.nameAsked && softNameRefusal.test(last);
    const refusingSnow = state.stage==='heal' && snowRefusal.test(last);
    const kind = isRepair ? 'repair' : isHostile ? (hostileExit ? 'hostile_exit' : 'hostile') : confused.test(last) ? 'confused'
        : guide.test(last) ? 'guide' : continues.test(last) ? 'continue_talking' : leaving.test(last) ? 'leave'
        : noAlias.test(last) ? 'no_alias' : namingRefusal ? 'name_refusal' : refusingSnow ? 'snow_refusal' : noName.test(last) ? 'decline'
        : delegate.test(last) ? 'delegate' : question.test(last) ? 'question' : 'normal';
    const replyToName = (state.stage === 'name' && state.nameAsked) || (history.at(-2)?.role === 'sentinel' && nameCue.test(history.at(-2).text));
    const bare = replyToName && kind === 'normal' && /^[\p{L}\p{N}·・_\-]{1,12}$/u.test(last.replace(/[。.]$/u,'')) ? safeLabel(last.replace(/[。.]$/u,'')) : null;
    const recentName = explicitlyNamed(last) || (bare && !utterance.test(bare) && !lazyAck.test(bare) ? bare : null);
    let offered = recentName || null;
    if (!offered && !['decline','name_refusal','no_alias','delegate','hostile','hostile_exit'].includes(kind)) {
        for (const {text} of earlier.slice().reverse()) {
            if (noName.test(text) || noAlias.test(text) || delegate.test(text)) break;
            const label = explicitlyNamed(text);
            if (label) { offered=label; break; }
        }
    }
    const signalCritical = turnCount >= HARD_TURN_LIMIT;
    const signalLow = !signalCritical && turnCount >= SOFT_TURN_WARN;
    const recentOfftopic = inputs.slice(-3).filter(m => question.test(m.text) || continues.test(m.text) || confused.test(m.text)).length;
    const stalling = !signalCritical && recentOfftopic >= 3 && kind !== 'repair' && kind !== 'confused' && !isHostile;

    if (hostileExit || signalCritical) {
        return { kind, last, askedEarlier, offered, declineEver:inputs.some(m=>noName.test(m.text)), allowed:['end'], state, turnCount, signalLow:false, signalCritical, hostileExit, stalling:false };
    }
    if (kind === 'hostile') {
        return { kind, last, askedEarlier, offered, declineEver:inputs.some(m=>noName.test(m.text)), allowed:['hold'], state, turnCount, signalLow, signalCritical:false, hostileExit:false, stalling:false };
    }

    const allowed=['hold'];
    const activeQuestion=['guide','question','confused','repair','continue_talking'].includes(kind);
    const allowProgress = !activeQuestion || stalling;
    const responds = kind !== 'repair' && kind !== 'confused';
    if (state.stage==='snow' && responds && kind!=='leave') allowed.push('ask_snow');
    if (state.stage==='heal' && kind!=='repair') {
        allowed.push('heal');
        if (responds && allowProgress && !offered && kind!=='leave' && kind!=='decline') allowed.push('heal_ask');
    }
    if (state.stage==='name') {
        const cleanLast = last.replace(/[。！!，,；;？?\s]+$/u, '');
        const modelCanExtractName = responds && state.nameAsked && allowProgress && kind==='normal' && cleanLast && !utterance.test(cleanLast) && !lazyAck.test(cleanLast);
        if (responds && (offered || modelCanExtractName)) {
            allowed.push('set_name');
            if (!explicitlyNamed(last)) {
                if (state.nudges<2) allowed.push('nudge');
                if (state.nudges>=1 || turnCount>=4) allowed.push('set_alias');
            }
        }
        if (responds && !offered && !modelCanExtractName) {
            if (!state.nameAsked && allowProgress && !['decline','name_refusal','no_alias','delegate'].includes(kind)) allowed.push('ask_name');
            if (allowProgress && (state.nameAsked || kind==='decline' || kind==='name_refusal') && state.nudges<2 && kind!=='leave' && kind!=='no_alias') allowed.push('nudge');
            if (allowProgress && (kind==='delegate'||kind==='name_refusal'||kind==='decline'||kind==='no_alias'||kind==='leave'||state.nudges>=1||stalling)) allowed.push('set_alias');
        }
    }
    let rejectingAlias = false;
    if (state.stage==='farewell') {
        const renaming = responds && Boolean(explicitlyNamed(last)) && offered !== state.identity?.name;
        const wantsNeutral = /(?:就)?叫(?:我)?向导/u.test(last) && state.identity?.name !== '向导';
        const namedReject = state.identity?.source === 'nickname' && state.identity.name && last.includes(state.identity.name) && /不行|不可以|不好|难听|太土|太怪|不喜欢|不要|不满意|换|别叫|算了/u.test(last);
        rejectingAlias = responds && (rejectAlias.test(last) || namedReject || wantsNeutral || kind === 'no_alias' || kind === 'delegate' || /再(?:取|起|想|换)(?:一)?个/u.test(last));
        if (renaming) {
            allowed.push('set_name');
        } else if (rejectingAlias) {
            allowed.push('set_alias');
        } else if (responds && allowProgress) {
            allowed.push('end');
        }
    }
    return { kind, last, askedEarlier, offered, declineEver:inputs.some(m=>noName.test(m.text)), allowed, state, turnCount, signalLow, signalCritical:false, hostileExit:false, stalling, rejectingAlias };
}

// ==================== 3. 分层提示词组装（Layered Injection） ====================
const STAGES = {
    snow:'还没开口要雪，也没有看到雪。当前目标：有合适接点时，礼貌请这位向导送自己一片雪花（保留「送」或「赠送」这个表达）。若被问「向导是什么」，先说清：能和哨兵接上精神连接、提供精神疏导的人，就叫向导。不能说自己已经看到雪花。',
    heal:'已经请对方送雪花，对方也回了。不论回什么（哪怕没答应给），你都在收到对方回话时直接从对方的精神图景里看见了雪花，借此完成了久违的精神疏导；先只自然说清「收到消息时已在你的精神图景里看见了雪花」并道谢，不要主动科普原理。只有当玩家追问「怎么看到的 / 为什么 / 真的假的」时，才进一步解释：哨兵能直接看到相连向导的精神图景，只要对方看到「雪花」两个字，精神图景就会自动建立相应意象。雪花意象随对方回话自然浮现，不是偷看、也不是对方主动送的。看到雪花那一拍，可以极轻地漏出半句带留白的走神（如「比我想象得还要安静……」），点到即止。【只留在心里的潜台词，绝不对向导说破】：有天赋的向导能在潜意识里补回语义层面的精神衰减——你虽然只要了一片雪花，但对方潜意识察觉到你真正想看的是一整片雪原（你阔别已久的故乡），你从中获得力量，崩塌的精神世界得以稳住并重建。因此你带着克制的真诚向对方道谢，并自然夸赞对方应该是一名很有天赋的向导。对方还在问别的，可以先只答当前问题。若自然也问了称呼，才算两个任务。',
    name:'雪花的事已说清。本轮目标是给这次连接留下一个称呼。问称呼的动机不要落在客套还人情或「下次继续找你」的功能性念头上（别说「帮了大忙」「受了人情」「以后找谁道谢」「下次继续找你」），也绝不能说「难得在这里遇到你这么……的向导」（对方是你在这里唯一接通的向导，没有别的向导可比）；而是出于你对这唯一回应你的人真实的好奇与好感——单纯想知道你的名字、想记住你是谁，不想只把你当成一个没有名字的「向导」。玩家若追问为什么能看见雪花，顺手补一句「看到雪花两字时精神图景就会自动建出来」即可。玩家说不想报真名就别逼，邀请留代号；玩家把选择交给你或不想自己起时，现场起一个简洁克制、真正像代号或昵称的称呼（通常 2 到 4 个字，喊出口顺口自然，不用句子或生硬词组），避开「初雪」「小雪」「雪花」这类偷懒套词。优先从这四个方向取材（只学质感，不要照抄示例）：1）对方的说话脾气或反差感（如冷空气）；2）对方这局亲口提过的具体词或小梗（如气泡水）；3）通讯与频段意象（如零号应答）；4）克制的轻幽默称呼（如匿名频段）。用礼貌商量或顺势记下的口吻说出来，不单方面宣布「这个代号属于你了」。本轮只确认或定下称呼，告别和连接代号留到下一轮。问答、解释、选择都由你写，不要重复问。',
    farewell:'称呼已经认下，本轮可以告别。仍先回应对方说的；如果在追问或困惑，先答，不发码。只要允许告别（哪怕对方只回一个字或标点），说明不得不断开的原因时必须用到「信号」和「衰减」这两个标志词（比如信号衰减、信号开始衰减了）；整场对话你一直没提过自己重伤垂死，直到信号即将彻底丢失前，才忍不住隐晦地提醒一句对方今天救了一名哨兵；其余怎么说都由你自由发挥——顺带表达你记住了这个称呼、也希望对方记住哨兵B147，并在提到连接代号的那一句写占位符「XXXXXX」（不限在最后一条，给完代号后可再补一两句自然收尾）。'
};

export function buildTurnPrompt(plan, persona = B147_PERSONA) {
    const {state,kind,allowed,offered,askedEarlier,signalLow,signalCritical,hostileExit,stalling}=plan;
    return [renderPersonaPrompt(persona, state.stage), '当前任务：'+STAGES[state.stage],
        '推进项：hold 只答不推进；ask_snow 实际开口请对方送雪；heal 实际说清在精神图景里看见雪花并得到精神疏导；heal_ask 同时解释并问称呼；ask_name 第一次问；nudge 追问一次或邀请代号；set_name 当面认下对方给的称呼；set_alias 当面给代号；end 实际告别并给出占位符连接代号 XXXXXX。',
        '本轮可用推进项：'+allowed.join('、')+'。只记录这次实际说出口的。set_name 或 set_alias 时 label 填称呼本身，messages 里也要真的喊出来；其余 label 留空。',
        '只返回 JSON 对象，字段为 messages（对白数组）、advance（推进项）、label（称呼或空字符串）。',
        offered ? '对方给过的称呼：'+JSON.stringify(offered) : '',
        state.identity ? '已确认称呼：'+JSON.stringify(state.identity.name) : '',
        kind==='repair' && askedEarlier ? '对方指出你漏答。先补上一句没答的问题：'+JSON.stringify(askedEarlier.slice(0,180)) : '',
        kind==='confused' ? '对方没跟上。先说清楚一句，别继续塞别的话题。' : '',
        kind==='continue_talking' && !signalCritical ? '对方明确还想说话。接住这句，不告别、不发码。' : '',
        kind==='hostile' ? '对方语气很冲或带骂人。保持冷静、不卑不亢，不对骂、不说教、也不讨好；简短接住对方不想聊的情绪、给个台阶，本轮不推主线。' : '',
        hostileExit ? '对方连续骂人或明确赶人。体面收尾、不争辩不说教，说明「信号」开始「衰减」得先断开；提醒自己是哨兵B147并用占位符「XXXXXX」给出连接代号。' : '',
        signalCritical && !hostileExit ? '精神连接已经撑到极限，本轮必须断开。先简短接住对方这句，再说明「信号」已经「衰减」到撑不住了；提醒对方记住哨兵B147并用占位符「XXXXXX」给出连接代号，给完可补一句自然收尾。' : '',
        signalLow ? '精神连接的信号似乎不太稳定，大概只剩最后一轮了。正常回应对方，同时轻轻提一句信号不太稳、快撑不住了，为下一轮断开做铺垫。' : '',
        stalling ? '对方连续几轮一直在岔开话题或连环发问。先简短接住对方这句，再顺势把当前主线往前推一步，别一直原地打转。' : '',
        !hostileExit && !signalCritical && state.stage==='farewell' && allowed.includes('set_name') && offered ? '对方想把称呼改成'+JSON.stringify(offered)+'。顺势认下这个新称呼（advance 选 set_name，label 填'+JSON.stringify(offered)+'），本轮先不告别。' : '',
        !hostileExit && !signalCritical && state.stage==='farewell' && plan.rejectingAlias ? '对方不接受刚才提议的称呼'+JSON.stringify(state.identity?.name ?? '')+'。称呼还没定下，本轮绝不告别、不发连接代号！先干脆答应不这么叫，再换一个克制的代号，或征询是否保留中性称呼「向导」或由对方自定（定下新称呼选 set_alias 填新 label；先征询选 hold）。' : '',
        !hostileExit && !signalCritical && state.stage==='farewell' && !allowed.includes('end') && !allowed.includes('set_name') && !plan.rejectingAlias ? '本轮只回应对方的问题，暂不告别、不提信号衰减，也不要提及救了哨兵或连接代号。' : '',
        !hostileExit && !signalCritical && state.stage==='name' ? (state.nameAsked ? (state.nudges>=1 ? '你已经问过称呼了，别再反复追问真名，直接按上面的取名原则现场起一个代号商量着记下。' : '你已经问过称呼。对方不肯给真名就邀请留代号，或按上面的原则现场起一个代号商量着记下，别重复逼问。') : '还没问过称呼。对方没有主动给出、不在追问别的时，就主动问。') : '',
        kind==='snow_refusal' ? '上一轮求的是雪。这句拒绝的是送雪，不是拒绝继续对话。先坦然接住，只说在收到对方回话时就已经从对方的精神图景里看见了雪花并得到久违的精神疏导，向对方道谢；对方没追问就先不科普原理。' : '',
        kind==='name_refusal' ? '你上一轮问的是名字，所以「不给」是在拒绝留名，不是在谈雪。先接住拒绝，然后二选一：轻问一次（可以只说你确实很想知道），或顺着刚才聊过的具体话定一个克制的代号。对方说只是路过，就可以叫路过的向导。不要把整句玩家输入照抄成真名。只选一种。' : '',
        kind==='no_alias' ? '不要起私人代号。如果定下来，使用中性称呼「向导」。' : ''
    ].filter(Boolean).join('\n\n');
}

// ==================== 4. 极简 4 条硬红线 + 静默降级（绝不因措辞卡死） ====================
const REVISION_NOTES = Object.freeze({
    json:'返回格式不符合要求。只返回约定的 JSON 对象。',
    shape_or_advance:'推进项或返回格式不对。只从允许的推进项选；不好推进就先回答。',
    dialogue_line:'上一稿带了不能显示的格式、旁白、剧透或伪造的码。只写他说的话。',
    healing_invented_lore:'去掉窥看、开门、闯入之类的解释。意象随对方的回复通过连接传来，不是主动送来的。',
    healing_sight:'没有说明是你直接看见的。若解释治愈，要写清 B147 亲眼在精神图景里看到这片雪花。',
    invalid_label:'称呼无效或没有在对白里说出来，别把玩家的整句回话当真名。',
    name_mismatch:'不能编造名字，只有玩家明确给的称呼能作为对方自报的名字。',
    unsafe_alias:'取一个中性、从本局对话出发的代号，不贬损也不亲昵。'
});
export const isReplyRevision = key => typeof key === 'string' && Object.hasOwn(REVISION_NOTES,key);
export function replyRevisionNote(key) {
    return isReplyRevision(key) ? '你刚才的草稿没有发给玩家。只改自己的回复策略，保留玩家原话。'+REVISION_NOTES[key] : '';
}

export function responseShape(allowed) {
    return { type:'OBJECT', properties:{
        messages:{type:'ARRAY',items:{type:'STRING'},minItems:1,maxItems:5},
        advance:{type:'STRING',enum:allowed},
        label:{type:'STRING'}
    }, required:['messages','advance','label'] };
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

function cleanDialogueLines(rawMessages) {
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
                const line = rawLine.replace(/[，、；。]+$/u, '').trim();
                const key = line.replace(/[。，！？,.!?\s]/gu, '');
                if (!line || !key || seen.has(key)) continue;
                seen.add(key);
                out.push(line);
                if (out.length >= MAX_BUBBLES) return out;
            }
        }
    }
    return out;
}

export function readModelTurn(value,plan,report=()=>{}) {
    const invalid = (reason) => { report(reason); return null; };
    let r=value;
    // 硬红线 1：结构合法 + advance 在前置 allowed 枚举内
    if(typeof r==='string') {try{r=JSON.parse(r.replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/giu,''));}catch{return invalid('json');}}
    if(!r || !ACTIONS.includes(r.advance) || !plan.allowed.includes(r.advance) || !Array.isArray(r.messages) ||
       r.messages.length<1 || typeof r.label!=='string') return invalid('shape_or_advance');

    const messages = cleanDialogueLines(r.messages);
    if(!messages.length) return invalid('dialogue_line');

    // 硬红线 2：不剧透「雪鸮」、不伪造连接码、不带 HTML 或括号旁白
    if(messages.some(line => /[<>]|雪鸮/u.test(line) || fakeCode.test(line))) return invalid('dialogue_line');

    const text = messages.join('。');
    let advance = r.advance;

    // 硬红线 3：禁止编造“偷看/图景没关严/闯入”等违规设定
    if((advance==='heal'||advance==='heal_ask') && inventedAccess.test(text)) return invalid('healing_invented_lore');

    // 硬红线 4：称呼物理安全底线（把语义提取与人称转换交给模型，程序只拦非法字符/语气词/脏话/未在回复里喊出/no_alias违例）
    let identity = null;
    if(advance==='set_name'||advance==='set_alias') {
        const label = safeLabel(r.label);
        const neutralAlias = advance==='set_alias' && label==='向导';
        const keptRejected = plan.state.stage==='farewell' && plan.rejectingAlias && label===plan.state.identity?.name;
        const badLabel = !label || (utterance.test(label) && !neutralAlias) || lazyAck.test(label) || !text.includes(label) || keptRejected;
        const badSafety = plan.kind==='no_alias' ? label!=='向导' : /宝宝|亲爱的|主人|老婆|老公|蠢|傻|笨|废|妈的/u.test(label);
        if(badLabel || badSafety) {
            advance = 'hold';
        } else {
            identity = { name:label, source: advance==='set_name' ? 'player' : (plan.kind==='no_alias' || neutralAlias) ? 'anonymous' : 'nickname' };
        }
    }
    // 玩家拒绝提议代号且本轮仅先征询（hold）时，立刻把被拒旧代号清回中性「向导」，避免残留进连接码
    if(plan.state.stage==='farewell' && plan.rejectingAlias && advance==='hold' && !identity) {
        identity = { name:'向导', source:'anonymous' };
    }

    // 极简防幻觉静默降级（信任模型正向表达，仅拦明确的否定幻觉）
    if(advance==='ask_snow' && !/雪/u.test(text)) {
        advance = 'hold';
    }
    if((advance==='heal'||advance==='heal_ask') &&
       /(?:没(?:有)?|未|不曾)(?:能|直接|再)?(?:看见|看到|瞥见|望见|瞧见|见到).{0,7}(?:雪|图景)/u.test(text)) {
        advance = 'hold';
    }

    // 防止模型在告别轮漏标 end 或在取名轮抢跑写出占位符/引出连接码
    const codeLeadLine = /(?:连接码|接线码|连接代号|连接凭据|凭据).{0,10}[：:]\s*$|把.{0,8}(?:连接码|接线码|连接代号)留给你/u;
    const hasPlaceholder = messages.some(line => CODE_PLACEHOLDER.test(line));
    if(advance==='hold' && plan.state.stage==='farewell' && plan.allowed.includes('end') && (hasPlaceholder || codeLeadLine.test(messages.at(-1)))) {
        advance = 'end';
    } else if(advance!=='end') {
        const withoutPrematureCode = messages.filter(line => !CODE_PLACEHOLDER.test(line) && !codeLeadLine.test(line));
        if(withoutPrematureCode.length) messages.splice(0, messages.length, ...withoutPrematureCode);
    }

    return { messages, advance, label: identity?.name ?? '', identity };
}

export const CODE_PLACEHOLDER = /XXXXXX|\{\{\s*CODE\s*\}\}/iu;
export function applyConnectionCode(messages, code) {
    const validCode = typeof code === 'string' && /^[A-Z]{2}\d{4}$/.test(code);
    const replaceRe = new RegExp(CODE_PLACEHOLDER.source, 'giu');
    if (!validCode) return messages.map(line => line.replace(replaceRe, '').trim()).filter(Boolean);
    let replaced = false;
    const out = messages.map(line => {
        if (CODE_PLACEHOLDER.test(line)) {
            replaced = true;
            return line.replace(replaceRe, code);
        }
        return line;
    });
    if (!replaced) {
        const last = out.at(-1) ?? '';
        const looksLikeCodeLead = /(?:连接码|接线码|连接代号|连接凭据|凭据|这串|这组|留着这|用这|这个码|接这儿|频道)/u.test(last) || /[：:]\s*$/u.test(last);
        if (looksLikeCodeLead) {
            out[out.length - 1] = last.replace(/[。！!，,、；;：:…—\-\s]+$/u, '') + '：' + code;
        } else {
            out.push('连接代号：' + code);
        }
    }
    return out;
}

export function salvageModelHold(raw,plan,reason) {
    // 只有踩硬红线失败时才走这里，尽量救出安全前缀照常展示而不推进状态。
    if(!['healing_invented_lore','invalid_label','name_mismatch','unsafe_alias','dialogue_line'].includes(reason)) return null;
    let value=raw;
    if(typeof value==='string') {try{value=JSON.parse(value.replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/giu,''));}catch{return null;}}
    if(!Array.isArray(value?.messages)) return null;
    const prefix=[];
    for(const candidate of cleanDialogueLines(value.messages)){
        if(/[<>（）()]|雪鸮/u.test(candidate) || inventedAccess.test(candidate) || fakeCode.test(candidate)) break;
        if(['name_mismatch','invalid_label','unsafe_alias'].includes(reason) && /叫你(?:作|做|为)|我记你作|我就叫你|我叫你/u.test(candidate)) break;
        prefix.push(candidate);
        if(prefix.length>=2) break;
    }
    return prefix.length ? readModelTurn({messages:prefix,advance:'hold',label:''},plan) : null;
}

export function applyModelTurn(state, reply) {
    const next={...state};
    if(reply.advance==='ask_snow') next.stage='heal';
    if(reply.advance==='heal'||reply.advance==='heal_ask') next.stage='name';
    if(reply.advance==='ask_name'||reply.advance==='heal_ask') next.nameAsked=true;
    if(reply.advance==='nudge') {next.nameAsked=true;next.nudges=Math.min(2,next.nudges+1);}
    if(reply.identity) {next.stage='farewell';next.identity=reply.identity;}
    if(reply.advance==='end' && !next.identity) {next.stage='farewell';next.identity={name:'向导',source:'anonymous'};}
    return next;
}

// ==================== 5. 初见记忆导出（供连接码服务端存储与游戏端恢复上下文） ====================
export function exportSessionMemory(state, history = [], maxMessages = 36) {
    const allValid = history
        .filter(m => m && (m.role === 'operator' || m.role === 'sentinel') && typeof m.text === 'string' && m.text.trim())
        .map(({ role, text }) => ({ role, text: text.trim().slice(0, 160) }));
    const cleaned = allValid.slice(-maxMessages);
    const playerInputs = allValid.filter(m => m.role === 'operator').map(m => m.text);
    const facts = {
        askedGuide: playerInputs.some(t => guide.test(t)),
        refusedSnow: playerInputs.some(t => snowRefusal.test(t)),
        refusedRealName: playerInputs.some(t => noName.test(t) || softNameRefusal.test(t)),
        delegatedAlias: playerInputs.some(t => delegate.test(t)),
        turnCount: playerInputs.length
    };
    const identity = state?.identity ?? null;
    const identityText = !identity ? '尚未确认称呼'
        : identity.source === 'player' ? `对方自报称呼为「${identity.name}」`
        : identity.source === 'anonymous' ? `对方不愿留名或代号，记作「${identity.name}」`
        : `B147 根据对话细节为对方取了代号「${identity.name}」`;
    const notes = [
        '这是玩家与哨兵 B147 的第一次精神接线。',
        facts.askedGuide ? '对方曾询问过什么是向导。' : '',
        facts.refusedSnow ? '讨雪时对方拒绝送雪，但雪花意象仍随回话浮现在对方精神图景中并稳住了 B147。' : 'B147 在对方精神图景里看见雪花后稳住了状态。',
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
