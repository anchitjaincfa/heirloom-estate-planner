import * as db from './store.js';
import { exportBackup, importBackup, exportCSV, exportPrintable } from './export.js';

const root = document.getElementById('app');
const state = { estate:null, estates:[], rooms:[], items:[], people:[], events:[], checklist:{}, lastBackup:null, lastDecision:null, view:'overview', room:'all', filter:'all', query:'', selected:null, editing:null, modal:null, reviewIndex:0, aiEnabled:false, aiToken:'', toast:'' };
const categories = ['Furniture','Art','Jewelry','Collectibles','Books','Kitchen','Clothing','Electronics','Tools','Documents','Other'];
const conditions = ['Unknown','Excellent','Good','Fair','Poor'];
const dispositions = ['undecided','keep','sell','donate','recycle','haul'];
const labels = {undecided:'Undecided',keep:'Keep',sell:'Sell',donate:'Donate',recycle:'Recycle',haul:'Haul'};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => crypto.randomUUID();
const safeUrl = value => { try { const u=new URL(value); return /^https?:$/.test(u.protocol)?u.href:''; } catch { return ''; } };
const money = n => n === '' || n == null ? '—' : new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(n));
let toastTimer; const say = message => { const el=document.getElementById('status'); el.textContent=message; el.classList.add('toast'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>{el.textContent='';el.classList.remove('toast')},3500); };
async function refresh() {
  state.estates = await db.listEstates();
  const selectedId = localStorage.getItem('estate-id');
  state.estate = state.estates.find(x=>x.id===selectedId) || state.estates[0] || null;
  if (state.estate) {
    localStorage.setItem('estate-id',state.estate.id);
    [state.rooms,state.items,state.people,state.events,state.checklist,state.lastBackup] = await Promise.all([db.listRooms(state.estate.id),db.listItems(state.estate.id),db.listPeople(state.estate.id),db.listEvents(state.estate.id),db.getSetting('checklist:'+state.estate.id),db.getSetting('lastBackup:'+state.estate.id)]);state.checklist=state.checklist||{};
  } else { state.rooms=[]; state.items=[]; state.people=[]; state.events=[]; state.checklist={}; }
  render();
}
const roomName = id => state.rooms.find(x=>x.id===id)?.name || 'Unassigned';
const count = disposition => state.items.filter(i=>i.disposition===disposition).length;
const recordEvent = async (action,itemId,detail) => db.saveEvent({estateId:state.estate.id,itemId,action,detail,at:new Date().toISOString()});
function shell(content) {
  const e=state.estate;
  root.innerHTML = '<div class="shell"><aside class="sidebar"><a class="brand" href="#" data-view="overview"><span class="brand-mark">✦</span><span>Heirloom<small>Estate planner</small></span></a><div class="sidebar-caption">WORKSPACE</div><nav aria-label="Main navigation">'+
    [['overview','Overview','⌂'],['inventory','Inventory','▦'],['review','Decision desk','◇'],['family','Family','♧'],['plan','Plan & export','☷']].map(([v,n,icon])=>'<button class="nav-link '+(state.view===v?'active':'')+'" data-view="'+v+'"><span aria-hidden="true">'+icon+'</span>'+n+'</button>').join('')+
    '</nav><div class="sidebar-foot"><span class="privacy-dot"></span> Stored on this device<br><small>Back up your work regularly.</small></div></aside><div class="main"><header class="topbar"><div class="breadcrumb">ESTATE / <strong>'+esc(e?.name||'New estate')+'</strong></div><div class="top-actions"><select id="estate-switch" aria-label="Switch estate">'+state.estates.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===e?.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select><button class="button button-secondary" data-action="new-estate">New estate</button>'+(state.lastDecision?'<button class="button button-secondary" data-action="undo-decision">Undo choice</button>':'')+'<span class="local-pill">● Local first</span><button class="button button-secondary" data-action="backup">Back up</button></div></header><main id="main-content" class="content" tabindex="-1">'+content+'</main></div></div>'+
    (state.modal?modalHtml():'');
}
function empty() {
  shell('<section class="welcome"><div class="eyebrow">A calmer way through</div><h1>One room at a time.</h1><p>Create a private estate workspace to photograph belongings, mark decisions, and keep a clear record of what happens next.</p><button class="button button-primary" data-action="new-estate">Create an estate <span>→</span></button><div class="welcome-note">Your information stays in this browser. Download a backup to keep it safe.</div></section>');
}
function overview() {
  const e=state.estate, total=state.items.length, done=total-count('undecided'), pct=total?Math.round(done/total*100):0;
  shell('<section class="hero"><div><div class="eyebrow">YOUR ESTATE WORKSPACE</div><h1>'+esc(e.name)+'</h1><p>Make thoughtful decisions at your own pace. Every item has a place, and nothing is final until you choose it.</p><div class="hero-actions"><button class="button button-primary" data-action="add-item">Add an item <span>＋</span></button><button class="button button-secondary" data-action="walkthrough">Scan a walkthrough</button><button class="button button-secondary" data-action="add-room">Add a room</button></div></div><div class="hero-aside"><span>DECISIONS MADE</span><strong>'+done+' <small>/ '+total+'</small></strong><div class="progress"><i style="width:'+pct+'%"></i></div><small>'+pct+'% of items sorted</small></div></section>'+
    '<div class="stat-grid">'+[['Items cataloged',total,'inventory'],['Still to decide',count('undecided'),'review'],['Set aside to keep',count('keep'),'inventory'],['Ready to sell',count('sell'),'inventory']].map(x=>'<button class="stat" data-view="'+x[2]+'"><span>'+x[0]+'</span><strong>'+x[1]+'</strong><span class="stat-arrow">↗</span></button>').join('')+'</div>'+
    '<section class="section-heading"><div><div class="eyebrow">START WITH A SPACE</div><h2>Rooms & spaces</h2></div><button class="button button-secondary" data-action="add-room">＋ Add room</button></section>'+
    (state.rooms.length?'<div class="grid room-grid">'+state.rooms.map(r=>'<button class="card room-card" data-room="'+esc(r.id)+'"><span class="room-symbol">⌂</span><strong>'+esc(r.name)+'</strong><span>'+state.items.filter(i=>i.roomId===r.id).length+' items <b>→</b></span></button>').join('')+'</div>':'<div class="empty-state"><div class="empty-icon">⌂</div><h3>Begin with one room</h3><p>A small start is enough. Add a room, then capture anything you want to remember or research.</p><button class="button button-primary" data-action="add-room">Add your first room</button></div>')+
    '<section class="section-heading"><div><div class="eyebrow">NEXT STEPS</div><h2>A gentle path forward</h2></div></section><div class="grid steps">'+
    [['01','Document the home','Take photos and jot down identifying details.'],['02','Pause on valuables','Flag jewelry, art, collectibles or anything uncertain for an expert.'],['03','Decide together','Record family wishes, then choose what to keep, sell, donate, recycle or haul.'],['04','Make a plan','Download a backup and share clear lists with the people helping.']].map(s=>'<div class="card step"><span>'+s[0]+'</span><strong>'+s[1]+'</strong><p>'+s[2]+'</p></div>').join('')+'</div>');
}
function filteredItems() {
  let rows=state.items;
  if(state.room!=='all')rows=rows.filter(i=>i.roomId===state.room);
  if(state.filter!=='all')rows=rows.filter(i=>i.disposition===state.filter || (state.filter==='appraisal'&&i.needsAppraisal));
  if(state.query) {const q=state.query.toLowerCase(); rows=rows.filter(i=>[i.title,i.description,i.category,i.notes,i.markings,roomName(i.roomId)].some(x=>String(x||'').toLowerCase().includes(q)));}
  return [...rows].sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
}
function inventory() {
  const rows=filteredItems();
  shell('<section class="page-heading"><div><div class="eyebrow">THE INVENTORY</div><h1>Everything, in one place.</h1><p>Capture first. Make decisions when you are ready.</p></div><div class="hero-actions"><button class="button button-secondary" data-action="walkthrough">Scan walkthrough</button><button class="button button-primary" data-action="add-item">＋ Add item</button></div></section><div class="toolbar"><label class="search"><span>⌕</span><input id="search" placeholder="Search items, markings, notes…" value="'+esc(state.query)+'" aria-label="Search items"></label><select id="room-filter" aria-label="Filter by room"><option value="all">All rooms</option>'+state.rooms.map(r=>'<option value="'+esc(r.id)+'" '+(state.room===r.id?'selected':'')+'>'+esc(r.name)+'</option>').join('')+'</select><select id="status-filter" aria-label="Filter by decision"><option value="all">All decisions</option>'+dispositions.map(d=>'<option value="'+d+'" '+(state.filter===d?'selected':'')+'>'+labels[d]+'</option>').join('')+'<option value="appraisal" '+(state.filter==='appraisal'?'selected':'')+'>Needs appraisal</option></select></div><div class="inventory-count">'+rows.length+' '+(rows.length===1?'item':'items')+'</div>'+
    (rows.length?'<div class="grid item-grid">'+rows.map(itemCard).join('')+'</div>':'<div class="empty-state"><div class="empty-icon">▦</div><h3>No items here yet</h3><p>Add an item or change your filters to see your inventory.</p><button class="button button-primary" data-action="add-item">Add an item</button></div>'));
  attachPhotos(rows);
}
function itemCard(i) {
  return '<button class="card item-card" data-item="'+esc(i.id)+'"><div class="item-photo" data-photo-for="'+esc(i.id)+'"><span>◇</span></div><div class="item-card-body"><div class="item-meta">'+esc(roomName(i.roomId))+' <span>·</span> '+esc(i.category||'Other')+'</div><h3>'+esc(i.title||'Untitled item')+'</h3><div class="item-card-foot"><span class="badge badge-'+esc(i.disposition||'undecided')+'">'+labels[i.disposition||'undecided']+'</span>'+(i.needsAppraisal?'<span class="badge badge-alert">Expert review</span>':'')+'</div></div></button>';
}
async function attachPhotos(items) {
  for(const i of items) {
    const el=Array.from(root.querySelectorAll('[data-photo-for]')).find(el=>el.dataset.photoFor===i.id); if(!el)continue;
    const p=(await db.listPhotos(i.id))[0]; if(p?.blob){const url=URL.createObjectURL(p.blob);const img=document.createElement('img');img.src=url;img.alt='';img.onload=()=>URL.revokeObjectURL(url);el.replaceChildren(img);}
  }
}
function review() {
  const rows=state.items.filter(i=>i.disposition==='undecided');
  if(!rows.length){shell('<section class="page-heading"><div><div class="eyebrow">DECISION DESK</div><h1>Nothing waiting.</h1><p>Items without a decision will appear here.</p></div></section><div class="empty-state"><div class="empty-icon">✓</div><h3>All caught up</h3><p>You can revisit any choice in the inventory.</p><button class="button button-secondary" data-view="inventory">View inventory</button></div>');return;}
  state.reviewIndex=Math.min(state.reviewIndex,rows.length-1);
  const i=rows[state.reviewIndex];
  shell('<section class="page-heading"><div><div class="eyebrow">DECISION DESK</div><h1>Take it one item at a time.</h1><p>Choose a route or leave it undecided. You can always change your mind.</p></div><div class="queue-count">'+(state.reviewIndex+1)+' of '+rows.length+'</div></section><div class="review-layout"><div class="card swipe-card"><div class="review-image" data-photo-for="'+esc(i.id)+'"><span>◇</span></div><div class="review-body"><div class="item-meta">'+esc(roomName(i.roomId))+' · '+esc(i.category||'Other')+'</div><h2>'+esc(i.title||'Untitled item')+'</h2><p>'+esc(i.description||'No description yet.')+'</p>'+(i.needsAppraisal?'<div class="notice">⚑ Set aside for a professional opinion before selling or removing.</div>':'')+'<div class="decision-grid">'+[['keep','Keep','⌂'],['sell','Sell','↗'],['donate','Donate','♡'],['recycle','Recycle','♻'],['haul','Haul','↪']].map(x=>'<button class="decision-option" data-decide="'+x[0]+'" data-id="'+esc(i.id)+'"><span>'+x[2]+'</span>'+x[1]+'</button>').join('')+'</div><div class="swipe-hint">Swipe right to keep · left to haul, or use the choices above</div><div class="review-footer"><button class="text-button" data-item="'+esc(i.id)+'">View details</button><button class="text-button" data-action="skip">Decide later →</button></div></div></div><aside class="review-help"><div class="eyebrow">A NOTE TO REMEMBER</div><h3>When in doubt, pause.</h3><p>AI and online listings cannot verify authenticity or sentimental value. If something might be important, set it aside for an appraiser or family conversation.</p></aside></div>');
  attachPhotos([i]);
}
function family() {
  shell('<section class="page-heading"><div><div class="eyebrow">PEOPLE & WISHES</div><h1>Make room for every voice.</h1><p>Record who is involved and what they hope to keep. The person with authority makes final decisions.</p></div><button class="button button-primary" data-action="add-person">＋ Add person</button></section><div class="notice">This workspace does not verify legal authority. Share a downloaded report with family members; live multi-device sync is not enabled.</div>'+
    (state.people.length?'<div class="grid people-grid">'+state.people.map(p=>'<div class="card person-card"><span class="avatar">'+esc((p.name||'?').slice(0,1).toUpperCase())+'</span><div><strong>'+esc(p.name)+'</strong><small>'+esc(p.relation||'Family member')+'</small></div></div>').join('')+'</div>':'<div class="empty-state"><div class="empty-icon">♧</div><h3>Start with the people involved</h3><p>Add names so you can record wishes and claims on individual items.</p><button class="button button-primary" data-action="add-person">Add a person</button></div>'));
}
function plan() {
  shell('<section class="page-heading"><div><div class="eyebrow">THE PLAN</div><h1>Turn decisions into next steps.</h1><p>Download clear lists, make a safe backup, and contact a service when you are ready.</p></div></section><div class="stat-grid">'+dispositions.filter(x=>x!=='undecided').map(d=>'<button class="stat" data-filter="'+d+'"><span>'+labels[d]+'</span><strong>'+count(d)+'</strong><span class="stat-arrow">↗</span></button>').join('')+'</div><section class="section-heading"><div><div class="eyebrow">A SIMPLE CHECKLIST</div><h2>Move at your own pace</h2></div></section><div class="card checklist">'+[['authority','Confirm who can make decisions'],['protect','Set aside documents, medication and valuables'],['inventory','Photograph each room'],['family','Record family wishes'],['appraisal','Get expert review for uncertain items'],['backup','Save a full backup'],['handoff','Plan sale, donation and cleanout']].map(([key,label])=>'<label class="check-field"><input type="checkbox" data-checklist="'+key+'" '+(state.checklist[key]?'checked':'')+'> '+label+'</label>').join('')+'</div><div id="storage-health" class="notice"></div><section class="section-heading"><div><div class="eyebrow">YOUR RECORDS</div><h2>Export & backup</h2></div></section><div class="grid export-grid"><div class="card export-card"><span class="export-icon">⇩</span><h3>Complete backup</h3><p>Download your estate data and photos. Save this file somewhere safe; this device is the only copy until you do.</p><button class="button button-primary" data-action="backup">Download backup</button></div><div class="card export-card"><span class="export-icon">▤</span><h3>Spreadsheet</h3><p>Share a sortable inventory of rooms, items, decisions, and notes.</p><button class="button button-secondary" data-action="csv">Download CSV</button></div><div class="card export-card"><span class="export-icon">▣</span><h3>Printable report</h3><p>Review with family or bring a list to an estate sale professional.</p><button class="button button-secondary" data-action="print">Open report</button></div></div><div class="card restore-card"><div><h3>Restore a backup</h3><p>Import a backup file from this app. Existing estates stay intact.</p></div><label class="button button-secondary">Choose backup<input id="restore-input" type="file" accept=".json,.zip,application/json,application/zip" hidden></label></div><section class="section-heading"><div><div class="eyebrow">HANDOFFS</div><h2>When you need help</h2></div></section><div class="grid steps"><div class="card step"><span>01</span><strong>Get an expert opinion</strong><p>For art, jewelry, coins, signed pieces and anything uncertain, seek a qualified local appraiser before deciding.</p></div><div class="card step"><span>02</span><strong>Arrange donation</strong><p>Use your donation list to contact a local charity and confirm what it accepts.</p></div><div class="card step"><span>03</span><strong>Arrange cleanout</strong><p>Call a licensed local provider for remaining items. Confirm any affiliate terms before recommending one.</p><a class="text-link" href="tel:18004684685">Call 1-800-GOT-JUNK →</a></div></div><div class="notice">Activity: '+(state.events.length?state.events.slice(-5).reverse().map(e=>esc(e.action)+' · '+esc(e.detail)).join(' / '):'No decisions recorded yet')+'. This is an organizing tool, not an appraisal, tax, or legal service. Confirm ownership and professional requirements before transferring property.</div>');
}
function detail(i) {
  const comps=Array.isArray(i.comps)?i.comps:[];
  const prices=comps.map(c=>Number(c.price)).filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
  const mid=prices.length?prices[Math.floor(prices.length/2)]:null;
  const estimate=prices.length>=2?money(prices[0])+'–'+money(prices[prices.length-1]):mid!=null?money(mid)+' (one comp)':'No evidence yet';
  return '<div class="detail-head"><div><div class="eyebrow">'+esc(roomName(i.roomId))+' / '+esc(i.category||'Other')+'</div><h2>'+esc(i.title||'Untitled item')+'</h2></div><span class="badge badge-'+esc(i.disposition||'undecided')+'">'+labels[i.disposition||'undecided']+'</span></div><div class="detail-photos" id="detail-photos"></div><p>'+esc(i.description||'No description yet.')+'</p><dl class="detail-list"><div><dt>Condition</dt><dd>'+esc(i.condition||'Unknown')+'</dd></div><div><dt>Markings</dt><dd>'+esc(i.markings||'Not recorded')+'</dd></div><div><dt>Quantity</dt><dd>'+esc(i.qty||1)+'</dd></div><div><dt>Notes</dt><dd>'+esc(i.notes||'None')+'</dd></div></dl>'+(i.needsAppraisal?'<div class="notice">⚑ Expert review suggested before selling or removing.</div>':'')+'<div class="detail-section"><h3>Comparable sale evidence</h3><p>Only sales you enter are used here. This is an organizing aid, not an appraisal.</p><strong>'+estimate+'</strong><small>'+prices.length+' comparable '+(prices.length===1?'sale':'sales')+'</small>'+comps.map(c=>'<div class="comp-row"><span>'+esc(c.label||'Comparable')+'</span><strong>'+money(c.price)+'</strong>'+(safeUrl(c.url)?'<a href="'+esc(safeUrl(c.url))+'" target="_blank" rel="noopener noreferrer">Source ↗</a>':'')+'</div>').join('')+'<button class="button button-secondary" data-action="add-comp">＋ Add comparable</button></div><div class="detail-section"><h3>Family wishes</h3><div id="claims"></div>'+(state.people.length?'<button class="button button-secondary" data-action="add-claim">＋ Record a wish</button>':'<p>Add family members first to record wishes.</p>')+'</div><div class="detail-section"><h3>Decision</h3><div class="choice-row">'+dispositions.map(d=>'<button class="chip '+(i.disposition===d?'selected':'')+'" data-decide="'+d+'" data-id="'+esc(i.id)+'">'+labels[d]+'</button>').join('')+'</div></div><div class="modal-actions"><button class="button button-secondary" data-action="edit-item">Edit item</button><button class="button button-danger" data-action="delete-item">Delete</button></div>';
}
function modalHtml() {
  const m=state.modal, i=state.selected&&state.items.find(x=>x.id===state.selected);
  let body='';
  if(m==='estate') body='<h2>Create an estate</h2><p>Give this workspace a name you will recognize.</p><form id="estate-form"><div class="field"><label for="estate-name">Estate name</label><input id="estate-name" name="name" required placeholder="e.g. Mom’s house"></div><div class="field"><label for="executor-name">Primary organizer</label><input id="executor-name" name="executorName" placeholder="Your name"></div><div class="modal-actions"><button class="button button-primary">Create estate</button></div></form>';
  if(m==='room') body='<h2>Add a room or space</h2><p>Start broad. You can add more as you go.</p><form id="room-form"><div class="field"><label for="room-name">Name</label><input id="room-name" name="name" required placeholder="e.g. Living room, garage"></div><div class="modal-actions"><button class="button button-primary">Add room</button></div></form>';
  if(m==='person') body='<h2>Add a person</h2><form id="person-form"><div class="field"><label for="person-name">Name</label><input id="person-name" name="name" required></div><div class="field"><label for="person-relation">Relationship or role</label><input id="person-relation" name="relation" placeholder="e.g. Daughter, executor"></div><div class="modal-actions"><button class="button button-primary">Add person</button></div></form>';
  if(m==='item') {const x=state.editing?state.items.find(v=>v.id===state.editing):null; body='<h2>'+(x?'Edit item':'Capture an item')+'</h2><p>Write down what you know. You can always come back later.</p><form id="item-form"><div class="form-grid"><div class="field"><label for="item-title">Item name</label><input id="item-title" name="title" required value="'+esc(x?.title||'')+'" placeholder="e.g. Brass table lamp"></div><div class="field"><label for="item-room">Room</label><select id="item-room" name="roomId"><option value="">Unassigned</option>'+state.rooms.map(r=>'<option value="'+esc(r.id)+'" '+(x?.roomId===r.id?'selected':'')+'>'+esc(r.name)+'</option>').join('')+'</select></div><div class="field"><label for="item-category">Category</label><select id="item-category" name="category">'+categories.map(c=>'<option '+(x?.category===c?'selected':'')+'>'+c+'</option>').join('')+'</select></div><div class="field"><label for="item-condition">Condition</label><select id="item-condition" name="condition">'+conditions.map(c=>'<option '+(x?.condition===c?'selected':'')+'>'+c+'</option>').join('')+'</select></div></div><div class="field"><label for="item-description">Description</label><textarea id="item-description" name="description" rows="3" placeholder="What makes this recognizable?">'+esc(x?.description||'')+'</textarea></div><div class="form-grid"><div class="field"><label for="item-markings">Maker, hallmark or markings</label><input id="item-markings" name="markings" value="'+esc(x?.markings||'')+'"></div><div class="field"><label for="item-qty">Quantity</label><input id="item-qty" type="number" min="1" name="qty" value="'+esc(x?.qty||1)+'"></div></div><div class="field"><label for="item-notes">Private notes</label><textarea id="item-notes" name="notes" rows="2">'+esc(x?.notes||'')+'</textarea></div><label class="check-field"><input type="checkbox" name="needsAppraisal" '+(x?.needsAppraisal?'checked':'')+'> Set aside for expert review</label><div class="field"><label for="item-files">Photos or a short video walkthrough</label><input id="item-files" type="file" accept="image/*,video/*" capture="environment" multiple><small>Photos stay on this device. Videos are sampled into still frames and are not stored.</small></div><div id="ai-area">'+(state.aiEnabled?'<button type="button" class="button button-secondary" data-action="describe-image">Suggest details from first photo with AI</button><small>Opt in: a compressed photo is sent to an AI provider. Suggestions are never saved automatically.</small>':'')+'</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">Cancel</button><button class="button button-primary">Save item</button></div></form>';}
  if(m==='walkthrough')body='<h2>Scan a room walkthrough</h2><p>Choose photos or a video up to 60 seconds. We save sampled still frames as items for you to review; the original video stays on your device.</p><form id="walkthrough-form"><div class="field"><label for="scan-room">Room</label><select id="scan-room" name="roomId" required>'+state.rooms.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+'</option>').join('')+'</select></div><div class="field"><label for="scan-files">Photos or video</label><input id="scan-files" name="files" type="file" accept="image/*,video/*" multiple required></div>'+(state.aiEnabled?'<label class="check-field"><input type="checkbox" name="analyze"> Opt in to AI descriptions. Sampled frames will be sent to a model provider, up to 6 per scan.</label>':'')+'<div class="modal-actions"><button class="button button-primary">Capture frames</button></div></form>';
  if(m==='detail'&&i)body=detail(i);
  if(m==='comp')body='<h2>Add a comparable sale</h2><p>Use a completed sale of a similar item. Asking prices are not evidence of value.</p><form id="comp-form"><div class="field"><label for="comp-label">Description</label><input id="comp-label" name="label" required placeholder="e.g. Similar lamp, sold last month"></div><div class="field"><label for="comp-price">Sold price in USD</label><input id="comp-price" name="price" type="number" min="0" step="0.01" required></div><div class="field"><label for="comp-url">Source link</label><input id="comp-url" name="url" type="url" placeholder="https://"></div><div class="modal-actions"><button class="button button-primary">Add evidence</button></div></form>';
  if(m==='claim')body='<h2>Record a family wish</h2><form id="claim-form"><div class="field"><label for="claim-person">Person</label><select id="claim-person" name="personId">'+state.people.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></div><div class="field"><label for="claim-note">What would they like?</label><textarea id="claim-note" name="note" rows="3" required placeholder="e.g. Would like to keep this piece"></textarea></div><div class="modal-actions"><button class="button button-primary">Record wish</button></div></form>';
  return '<div class="modal-backdrop" data-action="close-modal"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button class="modal-close" data-action="close-modal" aria-label="Close">×</button>'+body+'</div></div>';
}
let detailGeneration=0;
async function hydrateDetail() {
  const generation=++detailGeneration;
  if(state.modal!=='detail'||!state.selected)return;
  const photos=await db.listPhotos(state.selected), slot=root.querySelector('#detail-photos');
  if(generation!==detailGeneration)return;
  if(slot){slot.replaceChildren();for(const p of photos){const url=URL.createObjectURL(p.blob);const img=document.createElement('img');img.src=url;img.alt='Item photo';img.onload=()=>URL.revokeObjectURL(url);const wrapper=document.createElement('div');wrapper.className='detail-photo';const button=document.createElement('button');button.type='button';button.className='button button-secondary';button.textContent='Remove photo';button.dataset.photoDelete=p.id;wrapper.append(img,button);slot.append(wrapper);}}
  const claims=await db.listClaims(state.selected), box=root.querySelector('#claims');
  if(generation!==detailGeneration)return;
  if(box)box.innerHTML=claims.length?claims.map(c=>'<div class="claim-row"><strong>'+esc(state.people.find(p=>p.id===c.personId)?.name||'Family member')+'</strong><span>'+esc(c.note)+'</span></div>').join(''):'<p>No wishes recorded yet.</p>';
}
function render(){
  if(!state.estate){empty();return;}
  if(state.view==='overview')overview();
  if(state.view==='inventory')inventory();
  if(state.view==='review')review();
  if(state.view==='family')family();
  if(state.view==='plan'){plan();hydratePlan();}
  document.body.classList.toggle('modal-open',!!state.modal);
  root.querySelector('.shell')?.toggleAttribute('inert',!!state.modal);
  if(state.modal){root.querySelector('.modal h2')?.setAttribute('id','dialog-title');root.querySelector('.modal')?.setAttribute('aria-labelledby','dialog-title');queueMicrotask(()=>root.querySelector('.modal input:not([type="hidden"]),.modal select,.modal textarea,.modal button')?.focus());}
  if(state.modal==='detail')hydrateDetail();
}
async function hydratePlan(){const el=root.querySelector('#storage-health');if(!el)return;let storage='Storage estimate unavailable';try{const q=await navigator.storage?.estimate?.();if(q?.quota)storage='Using '+Math.round((q.usage||0)/1048576)+' MB of about '+Math.round(q.quota/1048576)+' MB available on this device';}catch{}if(el.isConnected)el.textContent=storage+'. Last full backup: '+(state.lastBackup?new Date(state.lastBackup).toLocaleString():'never')+'. Browser storage can be cleared; keep a copy elsewhere.';}
async function imageBlob(file) {
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.78));
}
async function describeBlob(blob){if(!state.aiToken)state.aiToken=prompt('Enter the owner AI access token for this session:')||'';if(!state.aiToken)throw Error('AI token is required.');if(blob.size>2097152)throw Error('Photo is too large for AI.');const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)});const response=await fetch('/api/describe',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+state.aiToken},body:JSON.stringify({image})});if(response.status===401||response.status===403)state.aiToken='';if(!response.ok)throw Error('AI suggestions unavailable ('+response.status+').');return response.json();}
async function videoFrames(file) {
  if(file.size>150*1024*1024)throw Error('Video is too large. Try a clip under 60 seconds.');
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='metadata';
  const url=URL.createObjectURL(file);video.src=url;video.style.display='none';document.body.append(video);
  const wait=(event,timeout)=>new Promise((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);video.removeEventListener(event,onReady);video.removeEventListener('error',onError)};
    const onReady=()=>{cleanup();resolve()},onError=()=>{cleanup();reject(Error('This video format could not be read. Try photos instead.'))};
    const timer=setTimeout(()=>{cleanup();reject(Error('Video took too long to decode. Try photos instead.'));},timeout);
    video.addEventListener(event,onReady,{once:true});video.addEventListener('error',onError,{once:true});
  });
  try {
    const metadata=wait('loadedmetadata',10000);video.load();await metadata;
    const duration=Number.isFinite(video.duration)?video.duration:(video.seekable.length?video.seekable.end(0):NaN);
    if(!Number.isFinite(duration)||duration<=0||duration>60)throw Error('Use a readable walkthrough clip under 60 seconds.');
    const frames=[],step=Math.max(2,duration/12);
    for(let t=0;t<duration&&frames.length<12;t+=step){
      try {const ready=wait('seeked',5000);video.currentTime=Math.min(Math.max(t,0.05),duration-0.01);await ready;}
      catch(error){if(frames.length)continue;throw error;}
      if(video.readyState<2)continue;
      const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
      canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
      canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.75));
      if(blob)frames.push(blob);
    }
    if(!frames.length)throw Error('No frames could be read from this video.');
    return frames;
  } finally {video.pause();video.remove();URL.revokeObjectURL(url);}
}
async function saveFiles(itemId,files){
  const blobs=[];
  for(const file of files)blobs.push(...(file.type.startsWith('video/')?await videoFrames(file):[await imageBlob(file)]).filter(Boolean));
  const saved=[];
  try{for(const blob of blobs)saved.push(await db.savePhoto({itemId,blob,width:0,height:0,bytes:blob.size,createdAt:new Date().toISOString()}));}
  catch(error){await Promise.all(saved.map(p=>db.deletePhoto(p.id).catch(()=>{})));throw error;}
}
async function download(value,name,type){
  const blob=value instanceof Blob?value:new Blob([value],{type});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function handleAction(action) {
  if(action==='new-estate'){state.modal='estate';render();}
  if(action==='add-room'){state.modal='room';render();}
  if(action==='add-person'){state.modal='person';render();}
  if(action==='add-item'){state.editing=null;state.modal='item';render();}
  if(action==='walkthrough'){if(!state.rooms.length)return say('Add a room before scanning.');state.modal='walkthrough';render();}
  if(action==='edit-item'){state.editing=state.selected;state.modal='item';render();}
  if(action==='close-modal'){state.modal=null;render();root.querySelector('#main-content')?.focus();}
  if(action==='skip'){state.reviewIndex=(state.reviewIndex+1)%Math.max(1,state.items.filter(i=>i.disposition==='undecided').length);render();}
  if(action==='add-comp'){state.modal='comp';render();}
  if(action==='add-claim'){state.modal='claim';render();}
  if(action==='undo-decision'){const last=state.lastDecision;if(!last)return;const item=state.items.find(i=>i.id===last.id);state.lastDecision=null;if(item){await db.saveItem({...item,disposition:last.previous});await recordEvent('Decision undone',item.id,item.title||'Item');await refresh();say('Previous choice restored.');}}
  if(action==='describe-image'){const file=root.querySelector('#item-files')?.files?.[0];if(!file||!file.type.startsWith('image/'))return say('Choose a photo first.');const suggestion=await describeBlob(await imageBlob(file));for(const key of ['title','description','markings']){const field=root.querySelector('[name="'+key+'"]');if(field&&!field.value.trim()&&typeof suggestion[key]==='string')field.value=suggestion[key];}const category=root.querySelector('[name="category"]');if(category&&suggestion.category&&categories.includes(suggestion.category))category.value=suggestion.category;say('AI suggestions added to empty fields. Review them before saving.');}
  if(action==='delete-item'){if(confirm('Delete this item and its photos? This cannot be undone.')){const removed=state.items.find(i=>i.id===state.selected);await db.deleteItem(state.selected);await recordEvent('Item deleted',null,removed?.title||'Item');state.modal=null;await refresh();say('Item deleted.');}}
  if(action==='backup'){if(!state.estate)return say('Create an estate first.');const file=await exportBackup(state.estate.id,{onWarning:message=>say(message)});await download(file,file.name,'application/json');await db.setSetting('lastBackup:'+state.estate.id,new Date().toISOString());state.lastBackup=new Date().toISOString();say('Backup downloaded. Store it somewhere safe.');}
  if(action==='csv'){const csv=await exportCSV(state.estate.id);await download(csv,csv.name,'text/csv');}
  if(action==='print'){const w=window.open('','_blank');if(!w){say('Allow popups to open the report.');return;}const file=await exportPrintable(state.estate.id);const html=await file.text();w.document.write('<meta http-equiv="Content-Security-Policy" content="script-src \'none\'">'+html);w.document.close();}
}
let swipeStart=null;
root.addEventListener('pointerdown',event=>{if(event.target.closest('.review-image'))swipeStart={x:event.clientX,y:event.clientY};});
root.addEventListener('pointerup',async event=>{if(!swipeStart||!event.target.closest('.review-image'))return;const dx=event.clientX-swipeStart.x,dy=event.clientY-swipeStart.y;swipeStart=null;if(Math.abs(dx)<80||Math.abs(dx)<Math.abs(dy))return;const i=state.items.filter(x=>x.disposition==='undecided')[state.reviewIndex];if(!i)return;try{const disposition=dx>0?'keep':'haul';await db.saveItem({...i,disposition});state.lastDecision={id:i.id,previous:i.disposition||'undecided'};await recordEvent('Decision',i.id,(i.title||'Item')+' → '+labels[disposition]);await refresh();}catch(e){say(e.message||'Swipe could not be saved.');}});
root.addEventListener('click',async ev=>{
 try {
  const target=ev.target.closest('[data-action],[data-view],[data-room],[data-item],[data-decide],[data-filter],[data-photo-delete]');
  if(!target)return;
  if(target.classList.contains('modal-backdrop') && ev.target!==target)return;
  if(target.dataset.photoDelete){if(confirm('Remove this photo from the item?')){await db.deletePhoto(target.dataset.photoDelete);await recordEvent('Photo removed',state.selected,'An item photo was removed');await hydrateDetail();say('Photo removed.');}return;}
  if(target.dataset.action){await handleAction(target.dataset.action);return;}
  if(target.dataset.view){state.view=target.dataset.view;state.modal=null;render();return;}
  if(target.dataset.room){state.room=target.dataset.room;state.view='inventory';render();return;}
  if(target.dataset.filter){state.filter=target.dataset.filter;state.view='inventory';render();return;}
  if(target.dataset.item){state.selected=target.dataset.item;state.modal='detail';render();return;}
  if(target.dataset.decide){const i=state.items.find(x=>x.id===target.dataset.id);if(!i)return say('Item no longer exists.');await db.saveItem({...i,disposition:target.dataset.decide});state.lastDecision={id:i.id,previous:i.disposition||'undecided'};await recordEvent('Decision',i.id,(i.title||'Item')+' → '+labels[target.dataset.decide]);await refresh();if(state.modal==='detail'){state.selected=i.id;state.modal='detail';render();}return;}
 } catch(error){say(error.message||'Action failed.');}
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&state.modal){state.modal=null;render();root.querySelector('#main-content')?.focus();}});
root.addEventListener('input',ev=>{if(ev.target.id==='search'&&!ev.isComposing){state.query=ev.target.value;const pos=ev.target.selectionStart;inventory();const field=root.querySelector('#search');field?.focus();field?.setSelectionRange(pos,pos);}});
root.addEventListener('change',async ev=>{
  if(ev.target.dataset.checklist){state.checklist[ev.target.dataset.checklist]=ev.target.checked;await db.setSetting('checklist:'+state.estate.id,state.checklist);return;}
  if(ev.target.id==='estate-switch'){localStorage.setItem('estate-id',ev.target.value);state.room='all';state.filter='all';state.query='';state.reviewIndex=0;state.lastDecision=null;state.modal=null;state.view='overview';await refresh();}
  if(ev.target.id==='room-filter'){state.room=ev.target.value;render();}
  if(ev.target.id==='status-filter'){state.filter=ev.target.value;render();}
  if(ev.target.id==='restore-input'&&ev.target.files[0]){try{const imported=await importBackup(ev.target.files[0],{onWarning:message=>say(message)});localStorage.setItem('estate-id',imported.id);state.room='all';state.filter='all';state.query='';state.reviewIndex=0;state.lastDecision=null;state.view='overview';state.modal=null;await refresh();say('Backup restored.');}catch(e){say('Restore failed: '+e.message);}finally{ev.target.value='';}}
});
root.addEventListener('submit',async ev=>{
  ev.preventDefault();const form=ev.target, f=new FormData(form);const submitButton=form.querySelector('button[type="submit"],button:not([type])');if(submitButton?.disabled)return;if(submitButton)submitButton.disabled=true;
  try {
    if(form.id==='estate-form'){const e=await db.saveEstate({name:String(f.get('name')).trim(),executorName:String(f.get('executorName')||'').trim()});localStorage.setItem('estate-id',e.id);state.room='all';state.filter='all';state.query='';state.reviewIndex=0;state.lastDecision=null;state.modal=null;state.view='overview';await refresh();}
    if(form.id==='room-form'){await db.saveRoom({estateId:state.estate.id,name:String(f.get('name')).trim()});state.modal=null;await refresh();}
    if(form.id==='person-form'){await db.savePerson({estateId:state.estate.id,name:String(f.get('name')).trim(),relation:String(f.get('relation')||'').trim()});state.modal=null;await refresh();}
    if(form.id==='item-form'){
      const old=state.editing?state.items.find(i=>i.id===state.editing):null;
      const item=await db.saveItem({...old,estateId:state.estate.id,roomId:String(f.get('roomId')||''),title:String(f.get('title')).trim(),category:String(f.get('category')),description:String(f.get('description')||''),condition:String(f.get('condition')),markings:String(f.get('markings')||''),qty:Number(f.get('qty')||1),notes:String(f.get('notes')||''),needsAppraisal:f.has('needsAppraisal'),disposition:old?.disposition||'undecided'});
      const files=Array.from(form.querySelector('#item-files').files||[]);
      if(files.length){try{await saveFiles(item.id,files);}catch(error){state.editing=item.id;throw error;}}
      await recordEvent(old?'Item edited':'Item added',item.id,item.title);
      state.modal=null;state.editing=null;await refresh();say(files.length?'Item and photos saved.':'Item saved.');
    }
    if(form.id==='walkthrough-form'){
      const files=Array.from(form.querySelector('#scan-files').files||[]);
      if(!files.length)throw Error('Choose photos or a video.');
      const roomId=String(f.get('roomId')),analyze=f.has('analyze')&&state.aiEnabled,blobs=[];
      let skipped=0;for(const file of files){try{const frames=file.type.startsWith('video/')?await videoFrames(file):[await imageBlob(file)];blobs.push(...frames.filter(Boolean));if(blobs.length>24)throw Error('Scan up to 24 frames at a time.');}catch(error){skipped++;say(error.message||'A file could not be read.');}}if(!blobs.length)throw Error('No usable photos or video frames were found.');
      let created=0,attempts=0,allowAI=analyze;
      state.modal=null;state.view='inventory';state.room=roomId;state.filter='all';state.query='';
      try {
        for(const blob of blobs){
          created++;let suggestion=null;
          if(allowAI&&attempts<6){attempts++;try{suggestion=await describeBlob(blob);}catch(error){allowAI=false;say(error.message+' Remaining frames need manual review.');}}
          const highReview=['Jewelry','Art','Collectibles'].includes(suggestion?.category);
          const item=await db.saveItem({estateId:state.estate.id,roomId,title:suggestion?.title||'Walkthrough frame '+created,category:categories.includes(suggestion?.category)?suggestion.category:'Other',description:suggestion?.description||'Captured from a walkthrough. Review this frame and identify its contents.',markings:suggestion?.markings||'',condition:'Unknown',qty:1,disposition:'undecided',needsAppraisal:highReview,source:suggestion?'AI suggestion — verify before relying on it':'Manual review needed'});
          await db.savePhoto({itemId:item.id,blob,bytes:blob.size});await recordEvent('Walkthrough frame added',item.id,item.title);
        }
      } finally {await refresh();}
      say(created+' frames added for review.'+(skipped?' '+skipped+' files were skipped.':''));
    }
    if(form.id==='comp-form'){
      const item=state.items.find(i=>i.id===state.selected);
      const comps=[...(item.comps||[]),{id:uid(),label:String(f.get('label')).trim(),price:Number(f.get('price')),url:safeUrl(String(f.get('url')||'')),date:new Date().toISOString()}];
      await db.saveItem({...item,comps});await recordEvent('Comparable sale added',item.id,String(f.get('label')).trim());state.modal='detail';await refresh();state.modal='detail';render();
    }
    if(form.id==='claim-form'){await db.saveClaim({itemId:state.selected,personId:String(f.get('personId')),note:String(f.get('note')).trim(),estateId:state.estate.id});await recordEvent('Family wish added',state.selected,'A family member recorded a wish');state.modal='detail';render();}
  } catch(e){say(e.message||'Something went wrong. Please try again.');}finally{if(submitButton)submitButton.disabled=false;}
});
async function init(){
  try {await db.init();await refresh();if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});navigator.storage?.persist?.();
    fetch('/api/describe',{method:'GET'}).then(r=>r.json()).then(x=>{state.aiEnabled=!!x.enabled;}).catch(()=>{});
  } catch(e){root.innerHTML='<div class="fatal"><h1>Could not open your workspace</h1><p>'+esc(e.message)+'</p><button id="reload-app">Try again</button></div>';root.querySelector('#reload-app')?.addEventListener('click',()=>location.reload());}
}
init();

