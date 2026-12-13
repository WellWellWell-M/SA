// The image is laid out from the complete record, independent of its scroll position.
const width=1080;
// At 1080px wide, the approved frame begins 289px below the portrait's top.
const cropTop=289;
const bodyFont='400 35px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
const mono='"SFMono-Regular",Menlo,Consolas,monospace';
const lime='#d1ff4d';
const name='B147-PRIVATE-LOG-001.png';
const segmenter=typeof Intl.Segmenter==='function' ? new Intl.Segmenter('zh',{granularity:'grapheme'}) : null;

function wrapLine(ctx,text){
    const units=segmenter ? Array.from(segmenter.segment(text),s=>s.segment) : Array.from(text);
    const lines=[];
    let line=[];
    for(const c of units){
        if(line.length && ctx.measureText(line.join('')+c).width>852){
            let cut=line.length;
            // Keep punctuation with its phrase. The right margin allows a hanging mark.
            if(/^[，。、；：！？）》】”’」』…,.!?]/u.test(c) && cut>1) cut--;
            while(cut>1 && /^[（《【“‘「『]/u.test(line[cut-1])) cut--;
            lines.push(line.splice(0,cut).join(''));
        }
        line.push(c);
    }
    lines.push(line.join(''));
    return lines;
}

async function renderPoster(art,flow,code,privateView){
    if(!art.naturalWidth) throw Error('Missing illustration');
    const cover=Math.round(width*art.naturalHeight/art.naturalWidth);
    const heading=Math.round(cover*.71);
    const bodyTop=heading+240;
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    ctx.font=bodyFont;
    const layout=[];
    let y=bodyTop+44;
    for(const node of flow.children){
        if(node.tagName==='H3'){
            layout.push({postscript:true,y});
            y+=112;
        } else {
            const body=code ? node.textContent.replaceAll(code,'••••••') : node.textContent;
            for(const source of body.split('\n')){
                for(const text of wrapLine(ctx,source)){
                    layout.push({text,y});
                    y+=68;
                }
            }
            y+=39;
        }
    }
    const height=Math.max(cover,y+150);
    // Clip only the top. Keep the illustration, heading and text in register.
    const bottom=height+(privateView ? 158 : 0);
    const outputHeight=bottom-cropTop;
    const scale=Math.min(1,12500/outputHeight);
    canvas.width=Math.ceil(width*scale);
    canvas.height=Math.ceil(outputHeight*scale);
    ctx.scale(scale,scale);
    ctx.translate(0,-cropTop);
    const fill=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
    const print=(text,x,y,font,color='#eff5f9',max=width)=>{
        ctx.fillStyle=color;
        ctx.font=font;
        ctx.fillText(text,x,y,max);
    };
    const paper=ctx.createLinearGradient(0,cover,0,height);
    paper.addColorStop(0,'#152a3b');
    paper.addColorStop(.62,'#122434');
    paper.addColorStop(1,'#101e2c');
    fill(paper,0,0,width,bottom);
    ctx.drawImage(art,0,0,width,cover);
    const fadeStart=cover*.62;
    const veil=ctx.createLinearGradient(0,fadeStart,0,cover);
    veil.addColorStop(0,'rgba(5,14,23,0)');
    veil.addColorStop(.42,'rgba(12,28,42,.68)');
    veil.addColorStop(1,'#152a3b');
    fill(veil,0,fadeStart,width,cover-fadeStart);
    // Diffuse light carries the cold blue of the illustration into the paper.
    for(const [x,y,r] of [[40,bodyTop+136,780],[width,Math.max(cover,height*.75),990]]){
        const fog=ctx.createRadialGradient(x,y,0,x,y,r);
        fog.addColorStop(0,'rgba(154,205,228,.13)');
        fog.addColorStop(1,'rgba(154,205,228,0)');
        fill(fog,0,0,width,bottom);
    }
    for(let i=0;i<bottom;i+=6) fill('#0717280a',0,i,width,2);
    ctx.textAlign='left';
    ctx.textBaseline='alphabetic';
    ctx.save();
    ctx.translate(0,heading);
    fill(lime,82,0,97,50);
    print('001',101,36,'bold 31px '+mono,'#101b12');
    if('letterSpacing' in ctx) ctx.letterSpacing='4px';
    print('PRIVATE LOG',205,38,'600 37px '+mono,'#eff5f9',310);
    print('//',535,37,'32px '+mono,'#9baeba');
    print('私人记录',610,36,'500 34px sans-serif');
    fill('#cce0ed42',82,90,916,2);
    if('letterSpacing' in ctx) ctx.letterSpacing='2px';
    print('[SENTINEL_B147]  //  03_ISLAND',82,151,'23px '+mono,'#b9cfdc');
    ctx.restore();
    const rail=ctx.createLinearGradient(0,bodyTop,0,height-210);
    rail.addColorStop(0,lime);
    rail.addColorStop(.9,'#d1ff4da8');
    rail.addColorStop(1,'#d1ff4d28');
    fill(rail,82,bodyTop,4,height-210-bodyTop);
    for(const row of layout){
        if(row.postscript){
            ctx.strokeStyle='#abc3d783';
            ctx.setLineDash([7,7]);
            ctx.lineWidth=2;
            ctx.beginPath();
            ctx.moveTo(126,row.y-18);ctx.lineTo(998,row.y-18);ctx.stroke();
            print('补 记',126,row.y+48,'500 28px sans-serif',lime);
        }else print(row.text,126,row.y,bodyFont,'#edf4f8',872);
    }
    fill('#cce0ed47',82,height-148,916,2);
    for(let i=0;i<4;i++) fill(i<2?lime:'#889b92',82+i*10,height-82-6*i,5,8+6*i);
    print('信号衰减  ·  首次连接  ·  未发送记录',141,height-76,'24px sans-serif','#b4c7d1');
    ctx.textAlign='right';
    print('SIGNAL ATTENUATION',998,height-77,'22px '+mono,'#97acba');
    if(privateView && code){
        fill('#cce0ed35',82,height-16,916,2);
        print('私人留存  //  请勿公开',998,height+65,'500 28px sans-serif','#dbe8ef');
        ctx.textAlign='left';
        print('连接代号',82,height+65,'500 28px sans-serif','#b9cfdc');
        if('letterSpacing' in ctx) ctx.letterSpacing='5px';
        print(code,225,height+70,'bold 50px '+mono,lime);
    }
    try {
        return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG unavailable')),'image/png'));
    } finally {
        canvas.width=canvas.height=1;
    }
}

// No network upload. A second, explicit click invokes the system share sheet.
export function bindJournalShare(dialog,portraitSrc,flow,button,code){
    const panel=document.createElement('section');
    panel.className='log-export';
    panel.hidden=true;
    panel.setAttribute('aria-label','竖版长图预览');
    panel.innerHTML=`
      <div class="poster-scroll" tabindex="0" role="region" aria-label="完整竖版图片"><img alt="B147 私人记录竖版长图" hidden></div>
      <footer>
        <div class="poster-title">
          <div><b>001</b> PRIVATE LOG</div>
          <h2>分享日志</h2>
          <span data-size></span>
        </div>
        <div class="poster-versions" role="group" aria-label="长图版本" hidden>
          <button type="button" aria-pressed="true">公开分享</button>
          <button type="button" aria-pressed="false">私人留存</button>
        </div>
        <span role="status"></span><div class="poster-actions">
      <button type="button" data-back>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 12H3m8-8-8 8 8 8"/></svg>返回日志
      </button>
        <a hidden download="${name}"><svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5"/></svg><span>保存图片</span></a>
        <button type="button" data-send hidden>系统分享</button>
      </div></footer>`;
    dialog.appendChild(panel);
    const back=panel.querySelector('[data-back]');
    const send=panel.querySelector('[data-send]');
    const versions=panel.querySelector('.poster-versions');
    const [publicButton,privateButton]=versions.querySelectorAll('button');
    const scroll=panel.querySelector('.poster-scroll');
    const save=panel.querySelector('a');
    const status=panel.querySelector('[role=status]');
    const size=panel.querySelector('[data-size]');
    const content=dialog.querySelector('.log-page');
    const tools=button.parentElement;
    const dismiss=dialog.querySelector('.log-dismiss');
    // Each variant owns a separate image. A late load cannot replace the selected PNG.
    const shared={image:scroll.querySelector('img'),name};
    const personal={image:new Image(),name:'B147-001-私人留存-请勿公开.png'};
    const hasCode=typeof code==='string' && /^[A-Z]{2}\d{4}$/.test(code);
    if(hasCode){
        versions.hidden=false;
        personal.image.alt='私人留存长图，图尾含连接代号，请勿公开';
        personal.image.hidden=true;
        scroll.appendChild(personal.image);
    }
    let active=shared, scheduled=false;
    function update(){
        const privateView=active===personal;
        const ready=Boolean(active.url);
        panel.querySelector('h2').textContent=privateView?'保存日志':'分享日志';
        shared.image.hidden=privateView || !ready;
        personal.image.hidden=!privateView || !ready;
        publicButton.setAttribute('aria-pressed',String(!privateView));
        privateButton.setAttribute('aria-pressed',String(privateView));
        send.hidden=privateView || !shared.file;
        save.hidden=!ready;
        save.querySelector('span').textContent=privateView?'保存私人版':'保存图片';
        size.textContent='';
        if(!ready){
            save.removeAttribute('href');
            status.textContent=active.failed?'生成失败，请返回日志后重试。':
                privateView?'正在生成含连接代号的私人版…':'正在生成竖版长图…';
            return;
        }
        save.download=active.name;
        save.href=active.url;
        const img=active.image;
        size.textContent='PNG   /   '+img.naturalWidth+' × '+img.naturalHeight;
        status.textContent=privateView?'图尾含连接代号，仅供自己保存，请勿公开。':'不含连接代号，分享前请检查日志正文。';
        scroll.scrollTop=privateView?scroll.scrollHeight:0;
    }
    function select(target){
        active=target;
        update();
        prepare(target);
    }
    publicButton.addEventListener('click',()=>select(shared));
    privateButton.addEventListener('click',()=>{ if(hasCode) select(personal); });
    function returnToLog(){
        panel.hidden=true;
        content.inert=tools.inert=dismiss.inert=false;
        button.focus({preventScroll:true});
    }
    back.addEventListener('click',returnToLog);
    dialog.addEventListener('cancel',e=>{
        if(panel.hidden) return;
        e.preventDefault();
        returnToLog();
    });
    dialog.addEventListener('close',()=>{
        save.removeAttribute('href');
        for(const target of [shared,personal]){
            target.image.removeAttribute('src');
            if(target.url) URL.revokeObjectURL(target.url);
            target.url=target.file=null;
        }
    },{once:true});
    send.addEventListener('click',async()=>{
        if(active!==shared || !shared.file || panel.hidden || !dialog.open) return;
        try{
            await navigator.share({files:[shared.file]});
        }catch(e){
            if(e.name!=='AbortError' && active===shared) status.textContent='系统分享不可用，请保存公开版后分享。';
        }
    });
    // Pre-render only the public poster. Generate a private copy on explicit request.
    async function prepare(target){
        if(!dialog.open || target.url || target.pending) return;
        target.pending=true;
        target.failed=false;
        let url;
        try{
            const art=new Image();
            if(panel.hidden) art.fetchPriority='low';
            await new Promise((resolve,reject)=>{
                const cancel=()=>{ art.removeAttribute('src'); reject(); };
                dialog.addEventListener('close',cancel,{once:true});
                art.onload=art.onerror=event=>{
                    dialog.removeEventListener('close',cancel);
                    if(event.type==='load') resolve();
                    else reject();
                };
                art.src=portraitSrc;
            });
            if(!dialog.open) return;
            const blob=await renderPoster(art,flow,hasCode ? code : '',target===personal);
            if(!dialog.open) return;
            url=URL.createObjectURL(blob);
            await new Promise((resolve,reject)=>{
                target.image.onload=resolve;
                target.image.onerror=reject;
                target.image.src=url;
            });
            if(!dialog.open) return;
            target.url=url;
            if(target===shared && navigator.share && navigator.canShare && typeof File==='function'){
                try {
                    const file=new File([blob],name,{type:'image/png'});
                    if(navigator.canShare({files:[file]})) shared.file=file;
                }catch{ /* Download remains available. */ }
            }
        }catch{
            target.failed=true;
        }finally{
            if(url && !target.url) URL.revokeObjectURL(url);
            target.pending=false;
            if(dialog.open && active===target) update();
        }
    }
    button.addEventListener('click',()=>{
        panel.hidden=false;
        content.inert=tools.inert=dismiss.inert=true;
        select(shared);
        back.focus({preventScroll:true});
    });
    return function prepareWhileReading(){
        if(scheduled || shared.url || shared.pending) return;
        scheduled=true;
        const start=()=>{
            scheduled=false;
            if(panel.hidden && !button.hidden) return prepare(shared);
        };
        if(globalThis.scheduler?.postTask) globalThis.scheduler.postTask(start,{priority:'background'});
        else setTimeout(start,0);
    };
}
