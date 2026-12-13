import {bindJournalShare} from './journal-share.mjs?v=prologue-4p';

// Only the current session owns the journal. Neither the art nor the body is
// part of the conversation, the model input or the code lookup payload.
const titleMarkup='<b>001</b> PRIVATE LOG <span>//</span> 私人记录';
const landscapeSrc=new URL('../assets/images/b147-log-001.webp',import.meta.url).href;
const portraitSrc=new URL('../assets/images/b147-log-001-portrait.webp',import.meta.url).href;

function mountReader(dialog,body,firstRead) {
    dialog.classList.add('journal-reader');
    dialog.removeAttribute('aria-labelledby');
    dialog.setAttribute('aria-label','B147 哨兵日志 · 私人记录');
    dialog.innerHTML=`
        <picture>
          <source media="(orientation: portrait)" srcset="${portraitSrc}" width="1800" height="3200">
          <img class="log-art" src="${landscapeSrc}" alt="雪中的哨兵 B147，手指轻按耳机" width="2720" height="1530">
        </picture>
        <article class="log-page" aria-label="私人记录">
          <header class="log-heading">
            <h2>${titleMarkup}</h2>
            <div>[SENTINEL_B147] <span>//</span> 03_ISLAND</div>
          </header>
          <div class="log-flow" tabindex="0" role="region" aria-label="日志正文"></div>
          <footer class="log-tail">
            <span class="log-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            信号衰减 · 首次连接 · 未发送记录
          </footer>
        </article>
        <div class="log-tools">
          <button type="button" class="log-share" hidden>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 15V3m-5 5 5-5 5 5M5 12H3v9h18v-9h-2"/>
            </svg>分享
          </button>
          <button type="button" class="log-mode"></button>
        </div>
        <form method="dialog" class="log-dismiss">
          <button aria-label="关闭日志" title="关闭日志">×</button>
        </form>`;
    const art=dialog.querySelector('.log-art');
    const page=dialog.querySelector('.log-page');
    const flow=dialog.querySelector('.log-flow');
    const mode=dialog.querySelector('.log-mode');
    const share=dialog.querySelector('.log-share');
    const prepareShare=bindJournalShare(dialog,portraitSrc,flow,share);
    // Text is untrusted. Preserve the author's paragraphs and optional postscript.
    for(const block of body.trim().split(/\r?\n\s*\r?\n|\r?\n(?=补记\s*(?:\r?\n|$))/u)){
        const lines=block.split(/\r?\n/);
        if(lines[0].trim()==='补记'){
            const label=document.createElement('h3');
            label.textContent=lines.shift();
            flow.append(label);
        }
        if(!lines.length) continue;
        const p=document.createElement('p');
        p.textContent=lines.join('\n');
        flow.append(p);
    }
    const motion=matchMedia('(prefers-reduced-motion: no-preference)');
    const scrollHint=()=>page.classList.toggle('more',flow.scrollHeight-flow.clientHeight-flow.scrollTop>3);
    flow.addEventListener('scroll',scrollHint,{passive:true});
    page.addEventListener('scroll',()=>page.classList.toggle('past-cover',page.scrollTop>8),{passive:true});
    const observer=new ResizeObserver(scrollHint);
    observer.observe(flow);

    let timer;
    function stage(name) {
        clearTimeout(timer);
        dialog.dataset.stage=name;
        const reading=name==='read';
        share.hidden=!reading || dialog.classList.contains('no-art');
        page.inert=!reading;
        mode.textContent=reading?'隐藏文字':name==='art'?'显示文字':'跳过';
        if(reading) scrollHint();
        if(!share.hidden) prepareShare();
    }
    function focusText(){
        const target=page.scrollHeight>page.clientHeight+1 ? page : flow;
        target.tabIndex=0;
        (target===page?flow:page).tabIndex=-1;
        target.focus({preventScroll:true});
    }
    function read(){
        stage('read');
        if(document.activeElement===mode) focusText();
    }
    function failed(){
        if(!dialog.open) return;
        dialog.classList.add('no-art');
        read();
        mode.hidden=true;
    }
    function reduce(){ if(!motion.matches && ['load','reveal'].includes(dialog.dataset.stage)) read(); }
    dialog.addEventListener('close',()=>{
        clearTimeout(timer);
        observer.disconnect();
        motion.removeEventListener('change',reduce);
    },{once:true});
    motion.addEventListener('change',reduce);
    mode.onclick=()=>dialog.dataset.stage==='read'?stage('art'):read();
    const intro=firstRead && motion.matches;
    stage(intro?'load':'read');
    if(intro) mode.focus({preventScroll:true});
    else focusText();
    art.addEventListener('error',failed,{once:true});
    if(!intro) return;
    // Keep the page available even on a stalled network. Start the viewing
    // interval only once the frame is decoded, never while waiting for it.
    timer=setTimeout(read,5000);
    function reveal(){
        if(!dialog.open || dialog.dataset.stage!=='load') return;
        stage('reveal');
        // Use the actual end of the fade. A cached image may decode before first paint.
        const fade=art.getAnimations?.().find(a=>a.animationName==='log-reveal');
        const hold=()=>{
            if(dialog.open && dialog.dataset.stage==='reveal') timer=setTimeout(read,1800);
        };
        if(fade) fade.finished.then(hold,hold);
        else timer=setTimeout(hold,1800);
    }
    // A rotation may switch the selected source while the first image loads.
    // Wait for the current picture rather than decoding a superseded source.
    function loaded(){
        const src=art.currentSrc;
        if(!art.decode) return reveal();
        art.decode().then(reveal,()=>{ if(art.complete && art.currentSrc===src) failed(); });
    }
    art.addEventListener('load',loaded);
    if(art.complete && art.naturalWidth) loaded();
}

export function offerJournal(trigger,body,{notify,firstRead,onNotified,onRead}){
    const open=ask=>{
        if(!trigger.isConnected || document.querySelector('dialog[open]')) return;
        const dialog=document.createElement('dialog');
        dialog.className='connection-dialog journal-dialog mono';
        dialog.setAttribute('aria-labelledby','journal-title');
        dialog.innerHTML=`
          <header class="connection-header">
            <h2 id="journal-title">B147 // 哨兵日志</h2>
            <form method="dialog"><button class="connection-icon" aria-label="关闭">×</button></form>
          </header>
          <p>收到一份哨兵日志，是否查看？</p>
          <footer><form method="dialog"><button class="restart-btn">稍后</button></form>
            <button class="restart-btn" type="button" data-read autofocus>查看</button></footer>`;
        const view=()=>{
            mountReader(dialog,body,firstRead);
            if(firstRead){ firstRead=false; onRead(); }
        };
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});
        document.body.appendChild(dialog);
        dialog.querySelector('[data-read]').addEventListener('click',view,{once:true});
        trigger.focus({preventScroll:true});
        dialog.showModal();
        if(ask) onNotified();
        else view();
    };
    trigger.hidden=false;
    trigger.onclick=()=>open(false);
    if(notify) open(true);
}

// Keep copying available on the terminal without opening a second dialog.
export function offerCodeCopy(button,code){
    const status=document.createElement('div');
    status.setAttribute('role','status');
    status.className='code-copy-status';
    button.parentElement.appendChild(status);
    button.textContent='[COPY CODE]';
    let clearFeedback;
    button.onclick=async()=>{
        clearTimeout(clearFeedback);
        try {
            await navigator.clipboard.writeText(code);
            status.textContent='代号已复制';
            clearFeedback=setTimeout(()=>{status.textContent='';},2400);
        } catch {
            status.textContent='复制失败，请手动复制 ';
            const value=document.createElement('code');
            value.textContent=code;
            status.appendChild(value);
            const range=document.createRange();
            range.selectNodeContents(value);
            const selection=window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
        }
    };
}
