export function dialogueContext(history = [], knowsName = false) {
    const inputs = history.filter(({ role }) => role === 'operator').map(({ text }) => text.trim());
    const last = inputs.at(-1) ?? '';
    const nameDeclined = inputs.some(t =>
        /(?:不想|不愿|不打算|不能|不会|不方便)(?:告诉你|说|报|透露)(?:我的)?(?:名字|姓名)|名字(?:不想说|不说|不告诉你)|别(?:再)?问(?:我)?(?:的)?(?:名字|姓名)|(?:^|[，。！？])(?:我)?不想说(?:[。！？]|$)|我(?:想|要)匿名/u.test(t));
    const goodbye = /^(?:那|好[，,]?)?(?:我)?(?:先走(?:了|啦)?|要走了|不聊了|就到这(?:里)?|(?:晚安|再见))(?:[。！!，,]|$)/u.test(last);
    const declined = /(?:不想帮|不帮你|不救人|不救你|拒绝帮|不(?:想|会|能|愿)?(?:送|给)(?:你)?(?:[一两几]片)?雪|没(?:有)?雪|别(?:再)?讨雪)/u.test(last);
    const sentSnow = inputs.some(text => (text.match(/[^。！？!?]+[。！？!?]?/gu) ?? []).some(t => {
        if (/(?:[不没未](?:有|想|会|能|愿|打算)?(?:送|给|说)|只是(?:说|问)|不是|如果|假如|要是|会怎样|[？?])/u.test(t)) return false;
        return /(?:^|[，,：:\s])(?:那就|那|现在)?(?:我|真)?(?:送|给)(?:你)?[，、：:\s]*(?:(?:这|一|两|几)片)?雪(?:花)?(?![碧糕梨人景地场衣])/u.test(t.trim()) ||
            /^(?:这|一)片雪(?:花)?(?:是)?(?:送给|送|给)你/u.test(t.trim());
    }));
    const lamp = /(?:送|给)(?:你)?(?:(?:[一两几])?盏)?灯|(?:手里|我)(?:拿着|有|举着)(?:(?:[一两几])?盏)?灯|我给你照/u.test(last);
    return { knowsName, nameDeclined, goodbye, declined, sentSnow, lamp };
}

// Keep all player turns in this short demo. Three consecutive reply bubbles
// must not push an earlier refusal, name, or gift out of the public prompt.
export function transcriptWindow(history, limit = 8, operatorLimit = 3) {
    let pinned = new Set(history.map((message, i) => message.role === 'operator' ? i : -1)
        .filter(i => i >= 0).slice(-Math.min(operatorLimit, limit)));
    for (let i = history.length - 1; i >= 0 && pinned.size < limit; i--) pinned.add(i);
    return history.filter((_, i) => pinned.has(i));
}

