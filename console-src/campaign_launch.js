// Local demo orchestration only. This file contains no delivery-provider calls.
let launchEngine=null,launchTimer=null,launchWarning='',launchInvalidStorage=false,launchLastRender='',launchRunDrafts=null;
const launchStorageKey='pallipalli-demo-launch-v1:'+D.provenance.primary_source_sha256;
const launchDraftKey='pallipalli-demo-drafts-v1:'+D.provenance.primary_source_sha256;
const launchDrafts=Object.fromEntries(D.campaigns.map(c=>[c.id,defaultCampaignDraft(c)]));
const launchVoiceScript='Hello, this is the PalliPalli automated assistant. This is a demo of an AI-assisted campaign call. Would you like to hear about an available tariff offer? In a real service, I would explain the approved offer terms, respect your choice to decline, and offer a human handoff. Thank you for your time.';
function defaultCampaignDraft(c){const tariff=short(c.target_tariff);if(c.channel==='sms')return 'Hello {{first_name}}, you can review an offer for tariff '+tariff+' at {{offer_url}}. Read the full terms before choosing. {{opt_out_text}}';if(c.channel==='push')return 'Title: Review your tariff '+tariff+' offer\nBody: See the offer details and full terms in the app.\nDeep link: {{offer_deep_link}}';return 'Headline: Explore tariff '+tariff+'\nDescription: Review the available offer and its full terms.\nLanding page: {{offer_url}}\nCreative: {{approved_creative_asset}}';}
function checkedLaunchDrafts(value){if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid drafts');const result={};for(const c of D.campaigns){if(typeof value[c.id]!=='string'||!value[c.id].trim()||value[c.id].length>1500)throw Error('Invalid draft');result[c.id]=value[c.id];}if(Object.keys(value).length!==D.campaigns.length)throw Error('Invalid draft ids');return result;}
function launchNode(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
function persistCampaignLaunch(){if(launchInvalidStorage)return;try{localStorage.setItem(launchStorageKey,JSON.stringify({version:1,mode:'demo',engine:launchEngine.getSnapshot(),runDrafts:launchRunDrafts}));}catch{launchWarning='Browser storage is unavailable. This demo progress is kept in this tab only.';}}
function renderCampaignLaunch(){
  if(!launchEngine)return;
  const snapshot=launchEngine.getSnapshot(),run=snapshot.run,summary=launchEngine.getSummary(),running=run?.status==='running';
  const stateKey=JSON.stringify([run?.id,run?.status,run?.campaigns.map(c=>c.status),run?.events.length,summary,launchWarning,launchInvalidStorage]);if(stateKey===launchLastRender)return;launchLastRender=stateKey;
  const main=$('launch-all');main.disabled=launchInvalidStorage||!!run;
  main.replaceChildren(document.createTextNode(running?'Simulating 10 campaigns ':run?.status==='complete'?'Demo launch complete ':run?'Demo launch stopped ':'Launch 10 campaigns '),launchNode('span','DEMO','launch-pill'));
  $('launch-center').hidden=false;
  $('launch-storage-warning').hidden=!launchWarning;$('launch-storage-warning').textContent=launchWarning;
  const status=run?.status||'ready';$('launch-run-state').dataset.state=status;$('launch-run-state').textContent={ready:'Ready · demo',running:'Simulating dispatch',complete:'Simulation complete',cancelled:'Stopped · demo'}[status]||'Demo';
  $('launch-completed').textContent=summary.simulatedCampaigns+' / '+summary.totalCampaigns;
  $('launch-contacts').textContent=fmt(summary.simulatedContacts)+' / '+fmt(summary.totalContacts);
  $('launch-pending').textContent=fmt(run?summary.pendingCampaigns:summary.totalCampaigns);
  const percent=summary.totalCampaigns?Math.round(summary.simulatedCampaigns/summary.totalCampaigns*100):0;
  $('launch-progress-fill').style.width=percent+'%';const progress=document.querySelector('.launch-progress');progress.dataset.state=status==='complete'?'simulated':status==='running'?'simulating':status;progress.setAttribute('role','progressbar');progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax','100');progress.setAttribute('aria-valuenow',String(percent));
  $('launch-start-inside').hidden=!!run||launchInvalidStorage;$('launch-cancel').hidden=!running;$('launch-retry').hidden=status!=='cancelled'||!summary.cancelledCampaigns;$('launch-reset').disabled=running;$('launch-export').disabled=!run;
  $('launch-run-label').textContent=run?'Local demo '+run.id+' · '+summary.simulatedCampaigns+' simulated'+(summary.cancelledCampaigns?' · '+summary.cancelledCampaigns+' stopped':''):'Ready: 10 final campaigns · 11,275 contact events.';
  const jobs=new Map((run?.campaigns||[]).map(job=>[job.campaignId,job]));
  $('launch-channels').replaceChildren();
  for(const [key,label] of [['sms','SMS'],['push','Push'],['digital_ads','Digital ads'],['call','AI calls']]){
    const campaigns=D.campaigns.filter(c=>c.channel===key),done=campaigns.filter(c=>jobs.get(c.id)?.status==='simulated').length,contacts=campaigns.reduce((s,c)=>s+c.scored.contacts,0);
    const card=launchNode('section',undefined,'launch-channel');card.dataset.channel=key;card.append(launchNode('h3',label),launchNode('strong',campaigns.length?done+' / '+campaigns.length:'0 selected','count'),launchNode('small',campaigns.length?fmt(contacts)+' contact events':'No calls in submitted plan'),launchNode('span',key==='call'?'Script / voice preview':'Local demo adapter','channel-state'));
    const preview=launchNode('button',key==='call'?'Preview AI calling':'Preview content','ghost small');preview.type='button';preview.addEventListener('click',()=>openLaunchPreview(campaigns[0]?.index||'call_preview'));card.append(preview);$('launch-channels').append(card);
  }
  const focusedRowButton=$('launch-rows').contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;
  $('launch-rows').replaceChildren();
  for(const c of D.campaigns){const job=jobs.get(c.id),status=job?.status||'ready',row=document.createElement('tr'),audience=document.createElement('td');row.dataset.state=status;audience.append(launchNode('strong','C'+c.index+' · '+c.segment+' → '+short(c.target_tariff)),launchNode('small','From '+c.source_tariffs.map(short).join(', ')));row.append(audience,launchNode('td',channel(c.channel)),launchNode('td',fmt(c.scored.contacts),'num'));
    const state=document.createElement('td'),badge=launchNode('span',{ready:'Ready for demo',queued:'Queued in demo',simulating:'Simulating dispatch',simulated:'Simulation complete',cancelled:'Stopped in demo'}[status]||'Demo','launch-status');badge.dataset.state=status;state.append(badge);row.append(state);const actions=document.createElement('td'),preview=launchNode('button','Preview','ghost small');preview.type='button';preview.setAttribute('aria-label','Preview campaign '+c.index+' content');preview.addEventListener('click',()=>openLaunchPreview(c.index));actions.append(preview);row.append(actions);$('launch-rows').append(row);}
  if(focusedRowButton)$('launch-rows').querySelector('[aria-label="'+focusedRowButton+'"]')?.focus({preventScroll:true});
  $('launch-event-count').textContent=run?'('+run.events.length+')':'';$('launch-audit').replaceChildren();
  for(const event of [...(run?.events||[])].reverse()){const li=document.createElement('li'),stamp=new Date(event.at);li.append(launchNode('time',stamp.toLocaleTimeString('en-GB',{hour12:false})),launchNode('span',event.message));$('launch-audit').append(li);}
}
function tickCampaignLaunch(){if(!launchEngine)return;launchEngine.advance(Date.now());persistCampaignLaunch();renderCampaignLaunch();if(launchEngine.getSnapshot().run?.status!=='running'&&launchTimer){clearInterval(launchTimer);launchTimer=null;}}
function watchCampaignLaunch(){if(launchTimer)clearInterval(launchTimer);if(launchEngine.getSnapshot().run?.status==='running')launchTimer=setInterval(tickCampaignLaunch,400);}
function startCampaignLaunch(){if(launchInvalidStorage)return;if(!launchEngine.getSnapshot().run)launchRunDrafts={...launchDrafts};launchEngine.start(Date.now());persistCampaignLaunch();renderCampaignLaunch();watchCampaignLaunch();setTab('execution');$('launch-heading').focus({preventScroll:true});}
function openLaunchPreview(index){$('launch-preview-campaign').value=String(index);renderLaunchPreview();$('launch-preview-dialog').showModal();}
function renderLaunchPreview(){
  if('speechSynthesis'in window)window.speechSynthesis.cancel();
  const id=$('launch-preview-campaign').value,isCall=id==='call_preview',c=isCall?null:D.campaigns[Number(id)-1],run=launchEngine.getSnapshot().run;
  $('launch-preview-heading').textContent=isCall?'AI calling preview':'Campaign '+c.index+' · '+channel(c.channel)+' content';
  $('launch-message-editor').hidden=isCall;$('launch-call-preview').hidden=!isCall;$('launch-preview-facts').replaceChildren();
  const facts=isCall?[['Selected calls','0'],['Phone connection','Not connected'],['Audio mode','Browser speech preview'],['Audience','No phone numbers']]:[['Audience',c.segment+' · '+c.source_tariffs.map(short).join(', ')+' → '+short(c.target_tariff)],['Contact events',fmt(c.scored.contacts)],['Recorded cost',fmt(c.scored.cost)+' case units'],['Delivery connection','Local demo adapter only']];
  for(const [label,value]of facts){const cell=document.createElement('div');cell.append(launchNode('dt',label),launchNode('dd',value));$('launch-preview-facts').append(cell);}
  if(c){$('launch-draft').value=(run?launchRunDrafts:launchDrafts)?.[c.id]||defaultCampaignDraft(c);$('launch-draft').readOnly=!!run;$('launch-save-draft').disabled=!!run;$('launch-draft-status').textContent=run?'Content snapshot locked for this demo run. Reset demo to edit.':'Editable draft · placeholders are resolved only in a future provider integration.';}
  $('launch-call-script').textContent=launchVoiceScript;$('launch-listen').disabled=!('speechSynthesis'in window);$('launch-voice-status').textContent='Browser speech preview · no phone call.';
}
function exportCampaignLaunch(){const snapshot=launchEngine.getSnapshot();if(!snapshot.run)return;const manifest={schema_version:1,mode:'demo',no_real_delivery:true,generated_at:new Date().toISOString(),source_log_sha256:D.provenance.primary_source_sha256,scope:'10 final campaigns only; pilots excluded',summary:{contact_events:11275,unique_recipients:null,final_batch_synthetic_cost:81644,actual_spend:0,calls_selected:0},execution:snapshot,campaigns:D.campaigns.map(c=>({campaign_id:c.id,segment:c.segment,source_tariffs:c.source_tariffs,target_tariff:c.target_tariff,channel:c.channel,scored_contact_events:c.scored.contacts,draft_content:launchRunDrafts[c.id],real_provider:null}))};const url=URL.createObjectURL(new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='pallipalli-demo-launch-'+snapshot.run.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function initCampaignLaunch(){
  launchEngine=new window.CampaignLaunchEngine(D.campaigns,D.provenance.primary_source_sha256);
  try{const drafts=localStorage.getItem(launchDraftKey);if(drafts)Object.assign(launchDrafts,checkedLaunchDrafts(JSON.parse(drafts)));}catch{launchWarning='Saved drafts are unavailable. The original demo templates are shown.';}
  try{const raw=localStorage.getItem(launchStorageKey);if(raw){const saved=JSON.parse(raw);if(saved.version!==1||saved.mode!=='demo')throw Error('Invalid demo history');launchEngine.restore(saved.engine);launchRunDrafts=saved.engine.run?checkedLaunchDrafts(saved.runDrafts):null;}}catch{launchEngine.reset();launchRunDrafts=null;launchInvalidStorage=true;launchWarning='Saved demo history could not be verified. Use Reset demo to start a fresh local simulation.';}
  $('launch-preview-campaign').replaceChildren(...D.campaigns.map(c=>{const option=launchNode('option','C'+c.index+' · '+c.segment+' → '+short(c.target_tariff)+' · '+channel(c.channel));option.value=String(c.index);return option;}),Object.assign(launchNode('option','AI calling · workflow preview (0 selected)'),{value:'call_preview'}));
  $('launch-all').addEventListener('click',startCampaignLaunch);
  $('launch-start-inside').addEventListener('click',startCampaignLaunch);
  $('launch-preview-open').addEventListener('click',()=>openLaunchPreview(selectedCampaign+1));
  $('execution-preview-open').addEventListener('click',()=>openLaunchPreview(selectedCampaign+1));
  $('launch-preview-campaign').addEventListener('change',renderLaunchPreview);
  document.querySelectorAll('[data-preview-channel]').forEach(button=>button.addEventListener('click',()=>{const key=button.dataset.previewChannel,c=D.campaigns.find(x=>x.channel===key);$('launch-preview-campaign').value=c?String(c.index):'call_preview';renderLaunchPreview();}));
  $('launch-preview-close').addEventListener('click',()=>$('launch-preview-dialog').close());
  $('launch-preview-dialog').addEventListener('close',()=>{if('speechSynthesis'in window)window.speechSynthesis.cancel();});
  $('launch-save-draft').addEventListener('click',()=>{const c=D.campaigns[Number($('launch-preview-campaign').value)-1],text=$('launch-draft').value.trim();if(!c||launchEngine.getSnapshot().run)return;if(!text){$('launch-draft-status').textContent='Enter a draft before saving.';return;}launchDrafts[c.id]=text;try{localStorage.setItem(launchDraftKey,JSON.stringify(launchDrafts));$('launch-draft-status').textContent='Draft saved locally for the next demo launch.';}catch{$('launch-draft-status').textContent='Draft kept in this tab; browser storage is unavailable.';}});
  $('launch-cancel').addEventListener('click',()=>{launchEngine.cancel(Date.now());persistCampaignLaunch();renderCampaignLaunch();watchCampaignLaunch();});
  $('launch-retry').addEventListener('click',()=>{launchEngine.retryCancelled(Date.now());persistCampaignLaunch();renderCampaignLaunch();watchCampaignLaunch();});
  $('launch-reset').addEventListener('click',()=>{if(launchEngine.getSnapshot().run?.status==='running')return;launchEngine.reset();launchRunDrafts=null;launchInvalidStorage=false;launchWarning='';launchLastRender='';persistCampaignLaunch();renderCampaignLaunch();});
  $('launch-export').addEventListener('click',exportCampaignLaunch);
  $('launch-listen').addEventListener('click',()=>{if(!('speechSynthesis'in window))return;window.speechSynthesis.cancel();const speech=new SpeechSynthesisUtterance(launchVoiceScript);speech.lang='en-US';speech.rate=.95;speech.onend=()=>$('launch-voice-status').textContent='Preview complete · no phone call was made.';speech.onerror=()=>$('launch-voice-status').textContent='Audio preview unavailable. The script remains visible.';$('launch-voice-status').textContent='Playing browser speech preview · no phone call.';window.speechSynthesis.speak(speech);});
  $('launch-stop-voice').addEventListener('click',()=>{if('speechSynthesis'in window)window.speechSynthesis.cancel();$('launch-voice-status').textContent='Preview stopped · no phone call.';});
  tickCampaignLaunch();watchCampaignLaunch();
}
