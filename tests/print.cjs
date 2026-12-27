// Run after building. CHROMIUM_PATH may point to Chrome for Testing.
// TD_PRINT_FIXTURE=1 uses page scripts only on headless shells without MV3.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const extension=path.resolve(__dirname,'../extension');
const injected=process.env.TD_PRINT_FIXTURE==='1';
const output=path.resolve(__dirname,'../.local/print');
fs.mkdirSync(output,{recursive:true});
function extract(file){
  if(process.platform==='darwin'){
    const code='import PDFKit\nlet pdf=PDFDocument(url:URL(fileURLWithPath:CommandLine.arguments.last!))!\nprint(pdf.string ?? "")';
    return execFileSync('swift',['-e',code,file],{encoding:'utf8'});
  }
  return execFileSync('pdftotext',[file,'-'],{encoding:'utf8'});
}
const html=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8');
const fixture=html+(injected?'<style>'+fs.readFileSync(path.join(extension,'page.css'))+'</style><script>'+fs.readFileSync(path.join(extension,'content.js'))+'</script>':'');
async function verify(page,guest){
  const mode=guest?'document':'classic';
  await page.goto('https://chatgpt.com/'+(guest?'uc/print-test':'c/9308a578-d2e7-477e-a2ea-685a1d094a77'));
  await page.evaluate(()=>{
    document.documentElement.lang='en';
    document.querySelector('#ds-sidebar').append('HIDDENHISTORY');
    document.querySelector('.whitespace-pre-wrap').textContent='NEIGHBORQUESTION';
    document.querySelector('.markdown').textContent='NEIGHBORANSWER';
    append('user','QUESTIONSTART\n'+('A question about light and the atmosphere.\n'.repeat(9))+'QUESTIONEND');
    append('assistant','ANSWERSTART');
    append('tool','HIDDENTOOL');
    const body=append('assistant','');
    body.innerHTML='<button>HIDDENCONTROL</button>'+Array.from({length:105},(_,i)=>'<p>LINE'+String(i).padStart(3,'0')+' Verify every line across page breaks.</p>').join('')+'<p>ANSWEREND</p>';
    append('user','AFTERQUESTION');append('assistant','AFTERANSWER');
    document.querySelector('header').append('HIDDENHEADER');
    document.body.prepend(document.createTextNode('HIDDENROOTTEXT'));
  });
  const root=page.locator('#turndeck-root'),drafts=root.locator('textarea'),add=root.locator('[data-td-add]');
  await require('./enter.cjs')(root.locator('.entry'));await root.locator('.turn').nth(3).click();
  const scroller=page.locator('[data-td-scroll]');
  await scroller.evaluate(el=>el.scrollTop=416);
  await drafts.first().fill('FIRSTPRIVATE');
  await drafts.first().evaluate(el=>{
    const data=new DataTransfer();
    data.items.add(new File(['fixture'],'ATTACHPRIVATE.txt',{type:'text/plain'}));
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data}));
  });
  assert.equal(await root.locator('.draft-file span').innerText(),'ATTACHPRIVATE.txt');
  await add.click();
  await drafts.last().fill('SECONDPRIVATE');await add.click();
  await drafts.last().fill('UNDOPRIVATE');await root.locator('.remove').last().click();
  await root.locator('.more').click();await root.locator('.search-action').click();
  await root.locator('.search input').fill('QUERYPRIVATE');
  const state=()=>root.evaluate(h=>{
    const d=h.shadowRoot;
    return [document.querySelector('[data-td-scroll]').scrollTop,d.querySelector('.turn[aria-current=true]').dataset.tdTurn,
      Array.from(d.querySelectorAll('textarea'),el=>[el.value,el.selectionStart,el.selectionEnd,d.activeElement===el]),d.querySelector('.search input').value];
  });
  const print=async(name,scale=1)=>{
    const file=path.join(output,mode+'-'+name+'.pdf');
    await page.pdf({path:file,format:'A4',scale,margin:{top:'12mm',left:'12mm',right:'12mm',bottom:'12mm'}});
    const text=extract(file).replace(/\s/g,'');
    console.log(mode,name,'rows',text.match(/LINE\d{3}/g)?.length,'private',text.match(/\w{0,8}PRIVATE/g),'tail',text.includes('ANSWEREND'));
    return text;
  };
  for(const folded of [false,true]){
    if(folded){
      await root.locator('.fold-drafts').click();
      await page.evaluate(()=>document.documentElement.classList.add('dark'));
    }
    await root.locator('textarea:visible').last().focus();
    await root.locator('textarea:visible').last().evaluate(n=>n.setSelectionRange(2,5));
    const before=await state();
    await page.evaluate(()=>{window.dispatchEvent(new Event('beforeprint'));window.dispatchEvent(new Event('afterprint'))});
    assert.deepEqual(await state(),before,'Cancelled print changed the editor or reading state');
    const text=await print(folded?'folded':'expanded',folded ? .85 : 1);
    assert.doesNotMatch(text,/PRIVATE|NEIGHBOR|AFTERQUESTION|AFTERANSWER|HIDDEN|Undo|ChatGPT/);
    assert.match(text,/QUESTIONSTART.*QUESTIONEND.*ANSWERSTART.*ANSWEREND/);
    assert.deepEqual(text.match(/LINE\d{3}/g),Array.from({length:105},(_,i)=>'LINE'+String(i).padStart(3,'0')));
    assert.deepEqual(await state(),before,'PDF generation changed the editor or reading state');
  }
  // Deliberately leave a tempting unlinked question next to both linked
  // prompts. Native order, not the order of the reference tokens, wins.
  await page.evaluate(()=>{
    const current=document.querySelectorAll('section')[6],answer=current.nextElementSibling;
    const extra=append('user','LINKEDINPUTSTART\n'+('Detailed instruction.\n'.repeat(7))+'LINKEDINPUTEND');
    const excluded=append('user','UNLINKEDNEIGHBOR');
    current.before(extra.closest('section'),excluded.closest('section'));
    answer.dataset.responseFor=current.firstElementChild.dataset.messageId+' '+extra.parentElement.dataset.messageId;
  });
  const scope=page.locator('[data-td-shared]');
  await scope.waitFor();assert.match(await scope.getAttribute('data-td-shared'),/2.*[Pp]rint.*4, 6/);
  const before=await state(),joint=await print('shared');
  assert.match(joint,/LINKEDINPUTSTART.*LINKEDINPUTEND.*QUESTIONSTART.*QUESTIONEND.*ANSWERSTART.*ANSWEREND/);
  assert.doesNotMatch(joint,/PRIVATE|NEIGHBOR|AFTERQUESTION|AFTERANSWER|HIDDEN/);
  assert.deepEqual(joint.match(/LINE\d{3}/g),Array.from({length:105},(_,i)=>'LINE'+String(i).padStart(3,'0')));
  for(const marker of ['LINKEDINPUTSTART','QUESTIONSTART','ANSWERSTART','ANSWEREND'])
    assert.equal(joint.split(marker).length,2,marker+' duplicated');
  assert.deepEqual(await state(),before,'Printing a shared result disturbed editing');
  // If the selected version is no longer complete, the extension must avoid
  // presenting a partial transcript as a finished printout.
  await page.evaluate(()=>document.querySelectorAll('[data-td-answer]').forEach(el=>el.dataset.messageStatus='failed'));
  const unavailable=await print('unavailable');
  assert.match(unavailable,/completeanswerisunavailable/i);
  assert.doesNotMatch(unavailable,/PRIVATE|LINE\d{3}|QUESTIONSTART|HIDDEN/);
  await root.locator('.more').click();await root.locator('.return-action').click();
  assert.equal(await root.locator('textarea').count(),0);
  assert.equal(await page.locator('[data-td-paper],[data-td-active]').count(),0);
  await page.evaluate(()=>{
    document.querySelector('#scroll').scrollTop=0;
    document.querySelector('main').scrollTop=0;
    window.scrollTo(0,0);
  });
  const native=await print('native');
  assert.doesNotMatch(native,/FIRSTPRIVATE|SECONDPRIVATE|QUERYPRIVATE|UNDOPRIVATE/);
  assert.match(native,/NEIGHBORQUESTION/);
  assert.match(native,/HIDDENHEADER/);
  await root.evaluate(h=>h.dispatchEvent(new Event('turndeck:dispose')));
  assert.equal(await root.count(),0);
  assert.equal(await print('disposed'),native,'Returning to native view changed the site printout');
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
}
(async()=>{
  const context=await chromium.launchPersistentContext('',{headless:true,channel:'chromium',executablePath:process.env.CHROMIUM_PATH,
    args:injected?['--single-process','--no-zygote']:['--disable-extensions-except='+extension,'--load-extension='+extension]});
  try{
    await context.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}));
    const page=context.pages()[0]||await context.newPage();
    page.setDefaultTimeout(8000);
    for(const guest of [false,true])await verify(page,guest);
    console.log('PASS · I76, '+(injected?'page scripts':'MV3')+' · expanded, folded, shared, cancelled and native printing');
  }finally{await context.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
