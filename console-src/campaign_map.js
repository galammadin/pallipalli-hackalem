// A deterministic evidence layout. Coordinates carry no predictive meaning.
let workspaceView=location.hash==='#map'?'map':'table',mapChannel='all',mapGaps=false,mapAllLinks=true,mapPilot=null;
const campaignPositions=[[185,118],[335,88],[125,252],[145,392],[270,470],[405,478],[535,447],[610,347],[653,132],[744,265]].map(([x,y])=>[x,y/1.2]);
const pilotPositions=Object.fromEntries(Object.entries({1:[55,395],2:[392,28],3:[492,45],4:[568,44],5:[43,207],6:[455,555],7:[783,115],8:[845,160],9:[867,227],10:[866,298],11:[107,53],12:[837,367],13:[781,415],14:[710,390],15:[65,502],16:[160,548],17:[565,555],18:[665,515],19:[833,500]}).map(([id,[x,y]])=>[id,[x,y/1.2]]));
const modelPosition=[446,222.5];
function visibleMapCampaigns(){return D.campaigns.filter(c=>(mapChannel==='all'||c.channel===mapChannel)&&(!mapGaps||c.evidence_kind==='no_direct'));}
function setWorkspaceView(value){workspaceView=value;mapPilot=null;if(value==='map'&&!visibleMapCampaigns().some(c=>c.index===selectedCampaign+1)){mapChannel='all';mapGaps=false;}renderPlan();if(tab==='plan')history.replaceState(null,'',value==='map'?'#map':'#plan');}
function selectMapCampaign(index){selectedCampaign=index;mapPilot=null;mapAllLinks=false;renderPlan();}
function mapCurve(a,b,bend=0){const dx=b[0]-a[0],dy=b[1]-a[1];return 'M'+a.join(',')+' Q'+[(a[0]+b[0])/2-dy*bend,(a[1]+b[1])/2+dx*bend].join(',')+' '+b.join(',');}
function renderCampaignMap(){
  const mapActive=workspaceView==='map';
  $('campaign-map-panel').hidden=!mapActive;
  $('campaign-table-panel').hidden=mapActive;
  $('plan-layout').classList.toggle('map-active',mapActive);
  $('view-map').setAttribute('aria-pressed',String(mapActive));
  $('view-table').setAttribute('aria-pressed',String(!mapActive));
  $('plan-detail').hidden=false;
  $('plan-layout').classList.remove('map-empty');
  if(!mapActive)return;
  const c=D.campaigns[selectedCampaign],visible=visibleMapCampaigns(),visibleIds=new Set(visible.map(x=>x.index));
  const selectedPilotIds=new Set(c.direct_pilot_indices);
  const visiblePilotIds=new Set(visible.flatMap(x=>x.direct_pilot_indices));
  const filtered=mapChannel!=='all'||mapGaps;
  $('plan-detail').hidden=!visible.length;
  $('plan-layout').classList.toggle('map-empty',!visible.length);
  $('map-empty-message').hidden=!!visible.length;
  let context=$('map-context');
  if(!context){context=document.createElement('section');context.id='map-context';context.className='panel map-context';context.innerHTML='<h3>Read the selected connections</h3><div class="map-selection-summary" id="map-selection-summary" aria-live="polite"></div><div id="map-pilot-detail" class="map-pilot-detail" hidden></div><div class="map-campaign-list" id="map-campaign-list" role="group" aria-label="Select a campaign in the network"></div>';$('plan-detail').append(context);}
  const interactivePilots=filtered?visiblePilotIds:new Set(D.pilots.map(p=>p.index));
  $('map-channel-filter').value=mapChannel;
  $('map-gaps').setAttribute('aria-pressed',String(mapGaps));
  $('map-connections').setAttribute('aria-pressed',String(mapAllLinks));
  $('map-connections').textContent=mapAllLinks?'Focus selected campaign':'Show all connections';
  $('map-filter-count').textContent=visible.length+' of 10 campaigns'+(mapGaps?' · no matching pilots':'');
  let svg='<title>Campaign evidence network</title><desc>Ten campaign circles sized by scored contacts, nineteen small pilot nodes, and a shared-model hub. Solid links match source, segment and target; dashed links show shared model support. Select a campaign to inspect its recorded evidence.</desc>';
  svg+='<g class="network-regions" aria-hidden="true"><ellipse cx="232" cy="147" rx="182" ry="123"/><ellipse cx="350" cy="367" rx="277" ry="98"/><ellipse cx="747" cy="218" rx="119" ry="160"/><text x="155" y="22">DIGITAL ADS</text><text x="256" y="300">SMS</text><text x="663" y="58">PUSH</text></g>';
  // All pilots contributed calibration. These faint spokes are not direct validation.
  svg+='<g aria-hidden="true">';
  D.pilots.forEach(p=>{const pos=pilotPositions[p.index];svg+='<path class="network-calibration'+(interactivePilots.has(p.index)?'':' is-muted')+'" d="'+mapCurve(pos,modelPosition,.08)+'"/>';});
  D.campaigns.forEach((x,i)=>{
    const active=visibleIds.has(x.index)&&(mapAllLinks||i===selectedCampaign),p=campaignPositions[i];
    svg+='<path class="network-edge is-shared '+(active?'is-active':'is-muted')+'" data-model-campaign="'+x.index+'" d="'+mapCurve(modelPosition,p,.1)+'"/>';
    x.direct_pilot_indices.forEach(n=>svg+='<path class="network-edge '+(x.evidence_kind==='partial_direct'?'is-partial ':'')+(active?'is-active':'is-muted')+'" data-pilot-edge="'+n+'" data-edge-campaign="'+x.index+'" d="'+mapCurve(pilotPositions[n],p,.15)+'"/>');
  });
  svg+='</g><g class="network-model" transform="translate('+modelPosition.join(',')+')"><circle r="46"/><circle r="36" class="model-inner"/><text text-anchor="middle" y="-4">Shared</text><text text-anchor="middle" y="12">model</text><text text-anchor="middle" y="63" class="model-caption">History + 19 pilots</text></g>';
  D.pilots.forEach(p=>{
    const [x,y]=pilotPositions[p.index],linked=selectedPilotIds.has(p.index),active=interactivePilots.has(p.index)&&(mapAllLinks||linked);
    svg+='<g class="network-pilot '+(active?'is-linked':'is-muted')+(p.observed_normalized_effect<0?' is-negative':'')+'" data-network-pilot="'+p.index+'" transform="translate('+x+','+y+')" role="button" tabindex="'+(interactivePilots.has(p.index)?'0':'-1')+'" '+(!interactivePilots.has(p.index)?'aria-hidden="true" ':'')+'aria-label="Inspect pilot '+p.index+', '+p.segment+' '+short(p.source_tariff)+' to '+short(p.target_tariff)+'"><title>Pilot #'+p.index+': '+p.segment+' '+short(p.source_tariff)+' → '+short(p.target_tariff)+', observed '+sign(p.observed_normalized_effect)+'</title><circle class="pilot-hit" r="19"/><circle r="7" class="pilot-core"/><text text-anchor="middle" y="24">P'+p.index+'</text></g>';
  });
  D.campaigns.forEach((x,i)=>{
    const [px,py]=campaignPositions[i],r=Math.sqrt(x.scored.contacts/Math.PI)*1.05,shown=visibleIds.has(x.index),selected=i===selectedCampaign;
    svg+='<g class="network-campaign '+(selected?'is-selected ':'')+(!shown?'is-filtered ':!mapAllLinks&&!selected?'is-muted ':'')+(x.evidence_kind==='no_direct'?'has-no-pilot':'')+'" data-network-campaign="'+i+'" transform="translate('+px+','+py+')" role="button" tabindex="'+(shown?'0':'-1')+'" '+(!shown?'aria-hidden="true" ':'')+'aria-pressed="'+selected+'" aria-label="Select campaign '+x.index+', '+x.segment+' to '+short(x.target_tariff)+', '+channel(x.channel)+', '+fmt(x.scored.contacts)+' contacts, '+evidenceText(x)+'"><title>Campaign '+x.index+': '+x.segment+' '+x.source_tariffs.map(short).join(', ')+' → '+short(x.target_tariff)+' · '+channel(x.channel)+' · '+evidenceText(x)+'</title><circle class="campaign-hit" r="'+Math.max(24,r+10)+'"/><circle class="campaign-halo" r="'+(r+8)+'"/><circle class="campaign-core" r="'+r+'"/><text class="campaign-id" text-anchor="middle" y="4">C'+x.index+'</text><text class="node-label" text-anchor="middle" y="'+(r+27)+'">'+x.segment+' → '+short(x.target_tariff)+'</text><text class="node-sub" text-anchor="middle" y="'+(r+42)+'">'+fmt(x.scored.contacts)+' contacts</text></g>';
  });
  $('campaign-network').innerHTML=svg;
  function activateNode(node,action){node.addEventListener('click',action);node.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();const key=node.dataset.networkCampaign,pi=node.dataset.networkPilot;action();const selector=key!==undefined?'[data-network-campaign="'+key+'"]':'[data-network-pilot="'+pi+'"]';$('campaign-network').querySelector(selector)?.focus();}});}
  $('campaign-network').querySelectorAll('[data-network-campaign]').forEach(node=>activateNode(node,()=>selectMapCampaign(Number(node.dataset.networkCampaign))));
  $('campaign-network').querySelectorAll('[data-network-pilot]').forEach(node=>activateNode(node,()=>{mapPilot=Number(node.dataset.networkPilot);renderMapPilot();}));
  const summary=$('map-selection-summary');summary.replaceChildren();
  const heading=document.createElement('strong');heading.textContent='C'+c.index+' · '+c.segment+' '+c.source_tariffs.map(short).join(', ')+' → '+short(c.target_tariff);
  const meaning=document.createElement('span');
  meaning.textContent=c.evidence_kind==='no_direct'?'Shared-model support only. Validate this transition with a pilot.':c.evidence_kind==='partial_direct'?'Matching pilots cover '+c.direct_tested_source_tariffs.length+' of '+c.source_tariffs.length+' source tariffs; the rest use shared assumptions.':c.direct_pilot_indices.length+' matching '+(c.direct_pilot_indices.length===1?'pilot supports':'pilots support')+' this transition.';
  summary.append(heading,meaning);
  if(c.channel!=='sms'){const transfer=document.createElement('small');transfer.textContent='Final '+channel(c.channel)+' response is modeled; all pilots used SMS.';summary.append(transfer);}
  $('map-campaign-list').replaceChildren();
  visible.forEach(x=>{const button=document.createElement('button');button.type='button';button.textContent='C'+x.index;button.title=x.segment+' '+x.source_tariffs.map(short).join(', ')+' → '+short(x.target_tariff)+' · '+channel(x.channel);button.setAttribute('aria-label','Select campaign '+x.index);button.setAttribute('aria-pressed',String(x.index===c.index));button.addEventListener('click',()=>{const focused=document.activeElement===button;selectMapCampaign(x.index-1);if(focused)$('map-campaign-list').querySelector('[aria-label="Select campaign '+x.index+'"]')?.focus({preventScroll:true});});$('map-campaign-list').append(button);});
  if(!visible.length){const empty=document.createElement('span');empty.className='small muted';empty.textContent='No campaigns match these filters. Change channel or turn off Evidence gaps.';$('map-campaign-list').append(empty);}
  renderMapPilot();
}
function renderMapPilot(){
  const panel=$('map-pilot-detail'),p=mapPilot?D.pilots[mapPilot-1]:null;panel.hidden=!p;panel.replaceChildren();if(!p)return;
  const text=document.createElement('p');text.textContent='Pilot #'+p.index+' · '+p.segment+' '+short(p.source_tariff)+' → '+short(p.target_tariff)+' · '+fmt(p.sample_size)+' SMS contacts. Observed '+sign(p.observed_normalized_effect)+'; checkpoint '+sign(p.mean_after)+' ± '+p.posterior_sd_after.toFixed(3)+' (1 SD).';
  const replay=document.createElement('button');replay.type='button';replay.className='ghost small';replay.textContent='Replay pilot #'+p.index+' ↗';replay.addEventListener('click',()=>{setTab('replay');seek(PILOT_TIMES[p.index-1]+.02);$('replay-view').scrollIntoView({behavior:'smooth',block:'start'});});
  const close=document.createElement('button');close.type='button';close.className='ghost small';close.textContent='Close';close.setAttribute('aria-label','Close pilot details');close.addEventListener('click',()=>{mapPilot=null;renderMapPilot();});panel.append(text,replay,close);
}
function applyMapFilters(){const visible=visibleMapCampaigns();if(visible.length&&!visible.some(c=>c.index===selectedCampaign+1))selectedCampaign=visible[0].index-1;mapPilot=null;renderPlan();}
$('view-map').addEventListener('click',()=>setWorkspaceView('map'));
$('view-table').addEventListener('click',()=>setWorkspaceView('table'));
$('map-channel-filter').addEventListener('change',event=>{mapChannel=event.target.value;applyMapFilters();});
$('map-gaps').addEventListener('click',()=>{mapGaps=!mapGaps;if(mapGaps)mapAllLinks=true;applyMapFilters();});
$('map-connections').addEventListener('click',()=>{mapAllLinks=!mapAllLinks;renderCampaignMap();});
