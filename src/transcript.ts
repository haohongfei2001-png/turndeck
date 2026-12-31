// Observe the loaded part of the conversation. No persistence, clicks or draft state.
namespace TurndeckTranscript {
  type El=HTMLElement;
  const {$,all}=TurndeckPage;
  export type Turn = {id: string; question: string; user: El; answers: El[]; excluded?: El[]; virtualized?:boolean; promptId?: string; replyId?: string;
    assistant?: El; segments?: El[]; shared?: Turn[]; ambiguous?: boolean; response?: 'waiting'|'ready'|'failed'};
  export const streamMarker='.result-streaming,[data-is-streaming="true"],[data-message-role="assistant"][data-streaming]:not([data-streaming="false"])';
  // innerText omits layout breaks once the site message is hidden by the reader.
  export function promptText(el:El):string {
    if(!el.childElementCount)return el.textContent || '';
    let text='';
    for(const part of el.childNodes){
      if(part.nodeType===Node.TEXT_NODE)text+=part.textContent;
      if(!(part instanceof HTMLElement)||part.matches('button,[aria-hidden="true"],[hidden],.hidden'))continue;
      if(part.tagName==='BR')text+='\n';
      else {
        const block=part.matches('div,p,pre');
        if(text && block && !text.endsWith('\n'))text+='\n';
        text+=promptText(part);
        if(block&&part.nextSibling&&!text.endsWith('\n'))text+='\n';
      }
    }
    return text;
  }
  // The signed-in shell can deliver a file without a text bubble. Its
  // actionable preview belongs to an accepted user prompt, never a reply.
  export const receivedFile='[data-accepted-prompt-id] button[aria-label][aria-busy="false"]';
  function shellPrompt(el:El){
    const bubble=$('[data-user-message-bubble]',el);
    if(bubble)return bubble;
    if(!$('[data-conversation-role="user"]',el))return null;
    const file=$(receivedFile,el);
    return file?.ariaLabel&&file.parentElement?.textContent?.includes(file.ariaLabel)?
      file.closest<El>('[data-accepted-prompt-id]'):null;
  }
  export const textOf = (el:El) => {
    if(el.matches('[data-accepted-prompt-id]')){
      const names=all(receivedFile,el).map(b=>b.ariaLabel).filter(Boolean);
      if(names.length)return names.join(' · ');
    }
    const body = $('[data-user-message-copy]',el) ||
      (el.matches('[data-user-message-bubble]')?all('.whitespace-pre-wrap',el).find(n=>!n.closest('[data-annotation-attachment]')):
        $('.whitespace-pre-wrap',el)) || el;
    const file=$('[data-file-name],a[download],[data-testid="file-name"]',el);
    const name=file?.dataset.fileName||file?.getAttribute('download')||file?.innerText;
    const image=$<HTMLImageElement>('img[src]',body);
    const literal=promptText(body);
    return literal.trim()?literal:name||image?.alt||(/^zh/i.test(document.documentElement.lang||navigator.language)?'附件':'Attachment');
  };
  function describePrompt(el:El,msg:El|null,user:El|null){
    const promptId=msg?.dataset.messageId||el.dataset.messageId||
      user?.closest<El>('[data-accepted-prompt-id]')?.dataset.acceptedPromptId||el.dataset.transcriptKey;
    return {promptId,question:textOf(user||msg||el)};
  }
  export function currentPrompt(turn:Turn){
    const el=turn.user;
    if(!el.isConnected||el.closest(inactive)||$('textarea,[contenteditable="true"]',el))return false;
    const msg=all('[data-message-author-role]',el).find(node=>!node.closest(inactive))??null;
    if(msg&&msg.dataset.messageAuthorRole!=='user')return false;
    const user=el.hasAttribute('data-transcript-key')?shellPrompt(el):null;
    const live=describePrompt(el,msg,user);
    return live.promptId===turn.promptId&&live.question===turn.question;
  }
  export const selector = '[data-turn-transcript] [data-transcript-key], [data-conversation-transcript] > [data-message-role], [data-testid^="conversation-turn-"], section[data-turn], article[data-turn]';
  // Native branch selectors can keep inactive alternatives mounted. Never use
  // offsetHeight here: our own CSS also hides every unselected turn.
  export const inactive = '[hidden], [aria-hidden="true"], .hidden, [style*="display: none"], [style*="display:none"]';
  export const failure='[role="alert"],[data-message-status="error"],[data-message-status="failed"],[data-message-status="cancelled"],[data-message-status="canceled"],[data-message-status="stopped"]';
  function hasResult(el:Element):boolean {
    if(el.matches(inactive+',button,[role="button"],[role="status"],.sr-only,script,style,svg'))return false;
    if(el.matches('img[src],img[srcset],video[src],audio[src],canvas,math,iframe[src],a[download]'))return true;
    for(const child of el.childNodes){
      if(child instanceof Element ? hasResult(child) :
        child instanceof Text && /[^\s\u200b]/.test(child.data))return true;
    }
    return false;
  }
  // Keep the process nodes for display but only a real response acknowledges
  // a draft. Only the tail needs inspection, even in a long conversation.
  // Stopping before the first token leaves a signed-in accepted prompt
  // with no reply node. A group flag cannot identify one of several prompts.
  export function cancelled(turn:Turn){
    if(!turn.promptId||turn.ambiguous||!turn.user.matches('[data-transcript-key]'))return false;
    const state=turn.user.closest('[data-talvt-turn-state]');
    if(state?.getAttribute('data-talvt-turn-state')!=='cancelled')return false;
    const accepted=all('[data-accepted-prompt-id]',state);
    return accepted.length===1&&turn.user.contains(accepted[0])&&accepted[0].dataset.acceptedPromptId===turn.promptId;
  }
  export function responseOf(turn:Turn){
    if(!turn.assistant&&cancelled(turn))return 'failed';
    if(turn.answers.some(el=>el.matches(failure)||all(failure,el).some(node=>!node.closest(inactive))))return 'failed';
    if(!turn.assistant)return 'waiting';
    return answerReady(turn.assistant)?'ready':'waiting';
  }
  export function answerReady(assistant:El){
    const bodies=all('.markdown,[data-dil-response]',assistant);
    if(assistant.matches('[data-chatgpt-assistant-response]')&&!bodies.length){
      // Some signed-in final replies have neither a markdown nor a DIL body.
      // Progress messages and bare action bars cannot acknowledge a submission.
      if(!assistant.matches('[data-final-response][data-chatgpt-search-message-ids]')||
         !assistant.closest('[data-turn-response][data-transcript-key]'))return false;
    }
    return bodies.length?bodies.some(el=>!el.closest(inactive)&&hasResult(el)):hasResult(assistant);
  }
  export function collect(main:El):Turn[] {
    const turns:Turn[] = [];
    let current:Turn|undefined;
    const ids=new Set<string>(),prompts=new Set<string>();
    // Some layouts recycle a turn wrapper independently of the message.
    // Never repair duplicate prompt identities with a positional suffix.
    const wrappers=new Set<string>();
    let excluded:El[]|undefined;
    // Cache container checks for this snapshot only. Our own display rules
    // hide unselected nodes and virtual wrappers, not their native ancestors.
    const checked=new Map<El,boolean>();
    function hiddenBranch(el:El):boolean {
      if(el===main||!main.contains(el))return false;
      if(checked.has(el))return checked.get(el)!;
      const ours=el.hasAttribute('data-td-hidden')||el.hasAttribute('data-virtualized-turn')&&
        !!el.closest('[data-td-scroll]')&&!!el.querySelector('[data-turn-transcript]');
      const hidden=el.inert||!ours&&!!el.className&&getComputedStyle(el).display==='none'||
        !!el.parentElement&&hiddenBranch(el.parentElement);
      checked.set(el,hidden);return hidden;
    }
    for(const el of all(selector,main)) {
      if(el.parentElement?.closest(selector) || el.style.display==='none') continue;
      const branch=el.closest(inactive);
      if(branch && main.contains(branch)||hiddenBranch(el))continue;
      if(TurndeckPage.notice(el))continue; // Keep independent site notices visible in place.
      let msg = $('[data-message-author-role]',el);
      if(msg?.closest(inactive)) {
        msg=all('[data-message-author-role]',el).find(node=>!node.closest(inactive))||null;
        if(!msg)continue;
      }
      // New app-shell markup groups multiple transcript items inside a
      // virtualized turn. File-only prompts have no text bubble.
      const shell=el.hasAttribute('data-transcript-key');
      const user=shell?shellPrompt(el):null;
      const answer=shell?$('[data-chatgpt-assistant-response]',el):null;
      // A pending response can have a transient key, or no response body
      // at all. In a known group only a real answer can confirm a send.
      const sameGroup=shell&&current&&current.user.closest('[data-turn-transcript]')===el.closest('[data-turn-transcript]');
      if(shell&&!user&&!sameGroup)return [];
      if(user){
        // A virtualized group may contain U,A,U,A or U,tools,A,tools,U,tools.
        // The inner accepted prompt, not the outer shell, starts a new item.
        // A nested prompt or simultaneous answer is not an independent item.
        const accepted=user.closest<El>('[data-accepted-prompt-id]');
        if(answer||el.querySelectorAll('[data-user-message-bubble]').length>1||
           el.querySelectorAll('[data-accepted-prompt-id]').length>1)return [];
        if(sameGroup&&(!current?.assistant||!current.promptId||!accepted?.dataset.acceptedPromptId||
           !current.user.querySelector('[data-accepted-prompt-id]')||
           !current.assistant.hasAttribute('data-chatgpt-assistant-response')))return [];
      }
      const role = el.dataset.messageRole || el.dataset.turn || msg?.dataset.messageAuthorRole ||
        (user?'user':answer?'assistant':sameGroup?'tool':'');
      if(role==='user') {
        // Native editing needs its own controls and must not become a card.
        if($('textarea,[contenteditable="true"]',el) || (msg && msg.dataset.messageAuthorRole!=='user'))return [];
        const {promptId,question}=describePrompt(el,msg,user);
        // The shell reuses transcript keys, even across distinct file-only
        // prompts. The accepted prompt identity survives that reuse.
        let id = el.dataset.turnId || (shell?promptId:el.dataset.transcriptKey) || promptId || el.id || el.dataset.testid;
        if(promptId){
          if(prompts.has(promptId))return [];
          prompts.add(promptId);
          if(el.dataset.turnId){
            if(wrappers.has(el.dataset.turnId))id=promptId;
            else wrappers.add(el.dataset.turnId);
          }
        }
        if(!id||ids.has(id)||excluded&&!promptId)return [];
        ids.add(id);
        current = {user:el, question, id, answers:[], promptId, virtualized:!!el.closest('[data-virtualized-turn]')};
        if(excluded){current.excluded=excluded;excluded=undefined}
        turns.push(current);
      } else if(current && !excluded && (role==='assistant'||role==='tool'||role==='reasoning'||role==='analysis')){
        if(msg?.dataset.messageAuthorRole==='user')return [];
        current.answers.push(el);
        if(role==='assistant'){
          current.replyId=msg?.dataset.messageId || el.dataset.messageId || el.dataset.turnId ||
            (shell?current.id+'/' + ($('[data-dil-message-id]',el)?.dataset.dilMessageId||el.dataset.transcriptKey):undefined);
          // Only genuine assistant text participates in search. A tool call
          // may separate two visible parts of the same reply.
          const body=answer||msg||el;
          if(current.assistant)(current.segments??=[current.assistant]).push(body);
          current.assistant=body;
        }
      } else {
        // A partial first page can start with a detached answer. An unfamiliar
        // passive item between complete turns is not part of either answer.
        // Never cross a group, prompt, control, pending action or error.
        const detached=!current&&role==='assistant';
        const blocked='form,input,textarea,button,select,a[href],[contenteditable],iframe,[tabindex],'+
          '[role=button],[role=dialog],[role=status],[aria-live],[data-requires-user-action],'+
          '[data-response-for],[data-user-message-bubble],[data-accepted-prompt-id],'+
          '[data-message-author-role=user],[data-conversation-role=user],'+failure+','+streamMarker;
        if(shell||!role||(!detached&&(!current?.assistant||!current.replyId||!current.promptId||
           responseOf(current)!=='ready'||role==='assistant'||role==='tool'||role==='analysis'||role==='reasoning'))||
           el.matches(blocked)||el.querySelector(blocked)||el.querySelector(selector))return [];
        (excluded??=[]).push(el);
      }
    }
    // A fragment at the tail can be a new prompt or generation. Only a
    // following independently identified native user turn seals the gap.
    if(excluded)return [];
    // Only explicit native links can attach one result to several inputs.
    // Never infer this from adjacency, duplicate questions or timestamps.
    for(const turn of turns){
      if(turn.shared)continue;
      const links=turn.answers.flatMap(el=>el.hasAttribute('data-response-for')?
        [new Set(el.dataset.responseFor!.trim().split(/\s+/))]:[]);
      if(!links.length)continue;
      const refs=links[0],peers=turns.filter(x=>x.promptId&&refs.has(x.promptId));
      if(!turn.replyId||!peers.includes(turn)||peers.at(-1)!==turn||peers.length!==refs.size||
         new Set(peers.map(x=>x.promptId)).size!==refs.size||
         links.some(link=>link.size!==refs.size||peers.some(x=>!link.has(x.promptId!)))||
         peers.some(x=>x!==turn&&x.answers.length)){
        turn.ambiguous=true;continue;
      }
      if(peers.length<2)continue;
      for(const peer of peers){
        peer.shared=peers;peer.answers=turn.answers;peer.assistant=turn.assistant;
        peer.segments=turn.segments;peer.replyId=turn.replyId;
      }
    }
    if(current)current.response=responseOf(current);
    return turns;
  }
  export function tailVersion(snapshot:Turn[]){
    const last=snapshot.at(-1);
    return last?JSON.stringify([last.promptId||last.id,last.question,last.replyId,
      last.answers.map(a=>[a.dataset.transcriptKey,a.dataset.messageId,$('[data-message-id]',a)?.dataset.messageId])]):'';
  }
}
