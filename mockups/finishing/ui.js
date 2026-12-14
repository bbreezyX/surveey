// Mockup lokal. Posisi di peta, progres, dan hasil pemeriksaan adalah simulasi.
const app = document.querySelector('#app')
const modal = document.querySelector('dialog')
const toast = document.querySelector('#toast')
const paths = {
  expand:'M14 4h6v6M20 4l-7 7M4 14v6h6M4 20l7-7',
  route:'M3 10 21 3 14 21 11 13z',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.6M3 12h.6M3 18h.6',
  back:'M20 12H4m7-7-7 7 7 7', next:'M4 12h16m-7-7 7 7-7 7',
  right:'m9 5 7 7-7 7', close:'M6 6l12 12M6 18 18 6',
  loc:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  gps:'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0M12 2v5m0 10v5M2 12h5m10 0h5',
  ok:'m5 12 4.5 4.5L19 7', done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  alert:'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v4m0 3v.2',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  camera:'M3 8h4l2-3h6l2 3h4v12H3zM16 14a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  clip:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 14l2 2 4-5',
  base:'M4 15h16v6H4zM7 15v-4h10v4M10 11V3h4v8M2 21h20',
  pole:'M12 21V4h7l2 3h-6l-3-3M7 21h10M4 4v13M2 6l2-2 2 2',
  panel:'M5 4h14l3 12H2zM10 4 9 16m5-12 1 12M4 10h16m-8 6v4m-4 0h8',
  light:'M9 17h6c0-4 4-4 4-9a7 7 0 1 0-14 0c0 5 4 5 4 9Zm1 4h4',
  bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
  edit:'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  map:'M2 5l7-2 6 3 7-2v15l-7 2-6-3-7 2zM9 3v15m6-12v15'
}
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`
const escapeText = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const items = [
  ['loc','Kesesuaian lokasi'], ['base','Pondasi dan angkur'], ['pole','Ketegakan tiang'],
  ['panel','Panel surya'], ['light','Armatur dan kabel'], ['bolt','Fungsi lampu'], ['clip','Kerapian akhir']
]
const options = [['ok','Sesuai','good'],['alert','Temuan','warn'],['clock','Belum dicek','draft']]
const blank = () => ({answers:items.map(()=>null), details:{}, general:'', photo:'', saved:false})
const points = [
  [16,66,'-1.4913, 102.4619',4],
  [33,60,'-1.49125, 102.46267',4],
  [51,56,'-1.49091, 102.46362',4],
  [69,52,'-1.49142, 102.45957',4],
  [86,46,'-1.49126, 102.45907',3]
].map(([x,y,coords,stage],index)=>({x,y,coords,stage,id:String(index+1).padStart(3,'0'),draft:blank(),history:[]}))
points[0].history.push({...blank(),answers:items.map(()=>0)})
points[1].draft.answers[0]=0
points[3].history.push({...blank(),answers:[0,1,0,0,0,0,0],details:{1:{note:'Permukaan pondasi retak di sisi jalan.',photo:''}}})
let point=points[2], timer, formScroll=0
function notify(text){
  clearTimeout(timer)
  toast.textContent=text
  timer=setTimeout(()=>toast.textContent='',2700)
}
const button = (action,label,cls='',extra='')=>`<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`
const action = (key,label,ic='next')=>button(key,label+' '+icon(ic),'primary')
const header = (heading,back='map',save=false)=>`<header class="bar">${button(back,icon('back'),'icon','aria-label="Kembali"')}<h1 tabindex="-1">${heading}</h1>${save?button('save','Simpan draf'):''}</header>`
const mast = title=>`<header class="mast"><img src="../../assets/lambang-jambi.png" alt="Lambang Provinsi Jambi"><div><p>Dinas ESDM Provinsi Jambi</p><strong>${title} PUTS 2026</strong></div></header>`
const identity = ()=>`<section class="identity"><div class="row"><span>Titik ${point.id} · Kab. Tebo</span><span class="coord">${point.coords}</span></div><h2>Desa Mangun Jayo, Kec. Tebo Tengah</h2></section>`
const checked = draft=>draft.answers.filter(n=>n===0||n===1).length
const statusOf = data=>data.answers.includes(1)?['Perlu perbaikan','warn']:checked(data)===items.length?['Terverifikasi','good']:['Belum lengkap','draft']
function status(p){
  if(p.draft.saved||p.draft.answers.some(n=>n!==null))return p.history.length?['Draf cek ulang','draft']:['Draf','draft']
  return p.history.length?statusOf(p.history.at(-1)):['Belum diperiksa','']
}
const tag = ([label,tone])=>`<span class="tag ${tone}">${label}</span>`
function show(html,scroll=0,isMap=false){
  app.innerHTML=document.querySelector('#atlas').innerHTML+mast(isMap?'Sebaran':'Finishing')+
    (isMap?html:`<div class="card form-card">${html}</div>`)
  app.scrollTop=0
  const pane=app.querySelector('.scroll')
  if(pane)pane.scrollTop=scroll
  app.querySelector('h1')?.focus({preventScroll:true})
}
function dialog(title,content){
  modal.innerHTML=`<div class="spread"><h1 id="dialogTitle">${title}</h1>${button('close',icon('close'),'icon','aria-label="Tutup" autofocus')}</div>${content}`
  modal.showModal()
  modal.scrollTop=0
}
function photoUrl(){
  const url='../../images/D__011. ESDM_Penerangan Jalan Umum Tenaga Surya 2026_2026_03. Foto_TEBO-TEBO TENGAH-MANGUN JAYO-'+point.id+'.jpg'
  return url
}
function mapView(expanded=true){
  const [label,tone]=status(point)
  const complete=point.stage===4
  const text=tone==='draft'?'Lanjut finishing':point.history.length?'Hasil finishing':'Finishing'
  const card=`<article class="card point-card">
    <div class="scroll">
      <div class="media">
        <button type="button" data-action="survey"><img src="${photoUrl()}" alt=""><span>${icon('expand')} Lihat Foto</span></button>
        <div class="inset">${document.querySelector('#tebo').innerHTML}</div>
        ${button('hide',icon('close'),'icon','aria-label="Tutup detail titik"')}
      </div>
      <div class="body">
        ${identity()}
        <dl><div><dt>Alamat</dt><dd>Desa Mangun Jayo, Kecamatan Tebo Tengah, Kabupaten Tebo</dd></div>
        <div><dt>Dokumentasi</dt><dd>12/02/2026</dd></div></dl>
        <button type="button" class="construction" data-action="report">
          <span class="spread">Progres Pembangunan<span class="row stage"><b>${complete?'Terpasang':'Tiang'}</b> ${point.stage}/4 ${icon('right')}</span></span>
          <span class="track">${['Galian','Cor','Tiang','Lampu'].map((s,i)=>`<span class="${i<point.stage?'built':''}">${s}</span>`).join('')}</span>
        </button>
      </div>
    </div>
    <div class="dock">
      ${button('open',`<span class="row">${icon('clip')} ${text}</span>${tag([label,tone])}${icon('right')}`,'finish')}
      <footer><a class="primary" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(point.coords.replace(' ',''))}" target="_blank" rel="noopener noreferrer"><span>${icon('route')}</span> Google Maps</a>${button('report',icon('camera')+' Lapor','secondary')}</footer>
    </div>
  </article>`
  show(`${expanded?card:''}
    <div class="map" aria-label="Peta ilustrasi Desa Mangun Jayo" role="group">
      ${points.map((p,i)=>button('point',p.id,'pin '+status(p)[1],`style="left:${p.x}%;top:${p.y}%" data-index="${i}" aria-pressed="${expanded&&point===p}" aria-label="Titik ${p.id}, ${status(p)[0]}"`)).join('')}
      <span class="sim">Peta simulasi</span>
    </div>
    ${button('list','Lihat Daftar Titik · Kab. Tebo','list-handle')}`,0,true)
}
function list(){
  dialog('Finishing per titik',`<p class="hint">Mangun Jayo · 5 titik contoh</p>${points.map((p,i)=>button('point',`Titik ${p.id}${tag(status(p))}${icon('right')}`,'list-row',`data-index="${i}" aria-current="${point===p}"`)).join('')}`)
}
function survey(){
  const url=photoUrl()
  dialog('Foto survei awal',`<p class="muted">Titik ${point.id} · Desa Mangun Jayo</p><img class="photo" src="${url}" alt="Foto awal titik ${point.id}">`)
}
function checklist(){
  const d=point.draft
  const prior=point.history.at(-1)
  show(`${header('Finishing','map',true)}<div class="scroll pad">${identity()}
  ${prior?button('history',icon('clock')+' Riwayat pemeriksaan','history'):''}
  <div class="meter"><div class="spread"><h2>Pemeriksaan teknis</h2><span id="count" aria-live="polite">${checked(d)} dari ${items.length} dicek</span></div>
  <progress aria-label="Komponen yang sudah dicek" value="${checked(d)}" max="${items.length}"></progress></div>
  <form id="checks" method="dialog">
    ${items.map(([ic,name],i)=>`<fieldset><legend><span class="row">${icon(ic)}${name}</span></legend>
    ${prior?.answers[i]===1?`<p class="hint">Temuan sebelumnya · ${escapeText(prior.details[i].note)}</p>`:''}
    <div class="choices">${options.map(([key,label,tone],v)=>`<label><input type="radio" class="sr" name="item${i}" value="${v}" data-index="${i}" ${d.answers[i]===v?'checked':''}><span class="choice ${tone}">${icon(key)}${label}</span></label>`).join('')}</div>
    ${d.answers[i]===1?button('finding',escapeText(d.details[i].note)+icon('edit'),'detail',`data-index="${i}"`):''}</fieldset>`).join('')}
  </form></div><footer>${action('photos','Lanjut ke dokumentasi')}</footer>`,formScroll)
}
const uploader=(url,title)=>`<label class="upload"><input class="sr" type="file" name="foto" accept="image/*"><span class="row">${icon('camera')}${url?'Ganti foto':title}</span>${url?`<img src="${url}" alt="Pratinjau foto">`:''}</label>`
function finding(i){
  const d=point.draft
  const existing=d.details[i]||{note:'',photo:''}
  dialog('Catat temuan',`<p class="muted">Titik ${point.id} · Desa Mangun Jayo</p><div class="info block">${icon('alert')}${items[i][1]}</div>
  <form method="dialog" id="finding"><label class="fld" for="note">Catatan temuan (wajib)</label>
  <textarea required name="note" id="note" rows="3" placeholder="Jelaskan kondisi yang perlu diperbaiki…">${escapeText(existing.note)}</textarea>
  <p class="problem" role="alert"></p>
  <p class="fld">Foto temuan</p>${uploader(existing.photo,'Tambah foto')}
  <button class="primary" type="submit">${icon('ok')} Simpan temuan</button></form>`)
  const form=modal.querySelector('form')
  form.onsubmit=e=>{
    e.preventDefault()
    const note=form.elements.note.value.trim()
    if(!note){
      form.querySelector('.problem').textContent='Tuliskan kondisi yang perlu diperbaiki.'
      form.elements.note.focus()
      return
    }
    d.details[i]={note,photo:form.querySelector('img')?.src||''}
    d.answers[i]=1
    modal.close()
    checklist()
    app.querySelectorAll('fieldset')[i].querySelector('.detail').focus({preventScroll:true})
  }
}
function photos(){
  const d=point.draft
  show(`${header('Dokumentasi','checks',true)}<div class="scroll pad">${identity()}
    <h2 class="block">Foto keseluruhan unit</h2><p class="hint">Sertakan pondasi hingga lampu dalam satu foto.</p>
    ${uploader(d.photo,'Tambah foto unit')}
    <label for="general" class="fld">Catatan tambahan (opsional)</label>
    <textarea name="general" id="general" rows="4" placeholder="Tambahkan informasi lapangan…">${escapeText(d.general)}</textarea>
    <p class="hint">Foto dan catatan hanya tersedia selama mockup ini dibuka.</p>
  </div><footer>${action('review','Tinjau hasil')}</footer>`)
  app.querySelector('textarea').oninput=e=>d.general=e.target.value
}
function review(saved=false){
  const d=saved?point.history.at(-1):point.draft
  const [label,tone]=statusOf(d)
  const pending=items.length-checked(d)
  const count=d.answers.filter(n=>n===1).length
  const next=saved?'again':pending&&!count?'save':'submit'
  const caption=saved?'Periksa ulang':next==='save'?'Simpan draf':'Kirim hasil'
  show(`${header(saved?'Hasil finishing':'Tinjau hasil',saved?'map':'photos')}<div class="scroll pad">${identity()}
    <div class="block result ${tone}"><div class="row">${icon(tone==='warn'?'alert':tone==='good'?'done':'clock')}<h2>${label}</h2></div>
    <p style="margin-top:5px">${checked(d)-count} sesuai · ${count} temuan · ${pending} belum dicek</p></div>
    ${items.map(([,name],i)=>{
      const [,answer,cls]=options[d.answers[i]]||options[2]
      return `<div class="summary">${name}<span class="${cls}">${answer}</span></div>`+(d.answers[i]===1?`<p class="note">${escapeText(d.details[i].note)}</p>${d.details[i].photo?`<img class="photo" src="${d.details[i].photo}" alt="Foto temuan ${name}">`:''}`:'')
    }).join('')}
    ${d.photo?`<img class="photo" src="${d.photo}" alt="Foto keseluruhan unit">`:''}
    ${d.general?`<p class="note">${escapeText(d.general)}</p>`:''}
    ${pending?`<p class="hint">Lengkapi pemeriksaan semua komponen sebelum verifikasi.</p>`:''}
    ${saved&&point.history.length>1?button('history','Riwayat pemeriksaan','secondary block'):''}
    <p class="hint">Simulasi internal. Data tidak dikirim ke server.</p>
  </div><footer>${saved?button('map',icon('map')+' Peta','secondary'):button('checks',icon('edit')+' Ubah','secondary')}${action(next,caption,saved?'next':'clip')}</footer>`)
}
const actions={
  list,survey,hide:()=>mapView(false),
  report:()=>dialog('Progres pembangunan',`<p class="hint">Titik ${point.id} · ${point.stage} dari 4 tahap selesai</p><p>Laporan pembangunan tetap melalui menu Lapor di aplikasi Survey. Di mockup ini, pilih Finishing untuk mencoba pemeriksaan teknis.</p>${button('close','Kembali ke titik','primary')}`),
  close:()=>modal.close(),map:()=>mapView(),checks:checklist,photos,
  point:i=>{
    if(modal.open)modal.close()
    point=points[i]
    mapView()
    app.querySelector('[aria-pressed="true"]').focus({preventScroll:true})
  },
  open:()=>{
    formScroll=0
    if(point.history.length&&status(point)[1]!=='draft')review(true)
    else checklist()
  },
  finding,review:()=>review(),again:()=>{
    point.draft.saved=true
    formScroll=0
    checklist()
  },
  save:()=>{
    point.draft.saved=true
    mapView()
    notify('Draf titik '+point.id+' tersimpan di sesi ini.')
  },
  submit:()=>{
    point.history.push(point.draft)
    point.draft=blank()
    review(true)
    notify('Hasil titik '+point.id+' tersimpan di sesi ini.')
  },
  history:()=>dialog('Riwayat titik '+point.id,point.history.map((d,i)=>`<div class="summary">Pemeriksaan ${i+1}${tag(statusOf(d))}</div>${items.map(([,name],j)=>d.answers[j]===1?`<p class="note"><b>${name}</b> · ${escapeText(d.details[j].note)}</p>`:'').join('')}`).join(''))
}
document.addEventListener('click',e=>{
  const target=e.target.closest('button[data-action]')
  if(!target)return
  if(app.querySelector('#checks'))formScroll=app.querySelector('.scroll').scrollTop
  actions[target.dataset.action](Number(target.dataset.index))
})
document.addEventListener('change',e=>{
  const input=e.target
  if(input.type==='file'&&input.files.length){
    const url=URL.createObjectURL(input.files[0])
    if(!modal.open)point.draft.photo=url
    input.closest('.upload').outerHTML=uploader(url,'')
  }
  if(input.type!=='radio')return
  const i=Number(input.dataset.index)
  formScroll=app.querySelector('.scroll').scrollTop
  if(input.value==='1'){
    input.checked=false
    const old=point.draft.answers[i]
    if(old!==null)input.closest('.choices').querySelectorAll('input')[old].checked=true
    finding(i)
    return
  }
  point.draft.answers[i]=Number(input.value)
  input.closest('fieldset').querySelector('.detail')?.remove()
  const n=checked(point.draft)
  app.querySelector('progress').value=n
  app.querySelector('#count').textContent=n+' dari '+items.length+' dicek'
})
mapView()
