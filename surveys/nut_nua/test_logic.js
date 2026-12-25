// Проверка логики Nut_NUa без системы:  node surveys/nut_nua/test_logic.js surveys/nut_nua/survey.json
// Мини-эмулятор API SURVEYSTUDIO: проверяет логику survey.json на случайных респондентах и адресных сценариях
const fs=require('fs');const D=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const AL={};for(const a of D.AnswerLists)AL[a.Name]=a.AnswerItems;
let V,qs,seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const flat=a=>a.flat(Infinity).map(Number);
class Coll{constructor(items,mk){this.o=items.map(i=>mk(i));}
 _set(c,v){for(const x of this.o)if(c.includes(x.code))x.visible=v;}
 getCodes(){return this.o.map(x=>x.code)} getVisible(){return this.o.filter(x=>x.visible)} getVisibleCodes(){return this.getVisible().map(x=>x.code)}
 hideAll(){this.o.forEach(x=>x.visible=false)} showAll(){this.o.forEach(x=>x.visible=true)}
 show(...c){const f=flat(c);for(const k of f)if(!this.getCodes().includes(k))throw Error('нет кода '+k);this._set(f,true)} hide(...c){this._set(flat(c),false)} showOnly(...c){this.hideAll();this.show(...c)}
 get visibleCount(){return this.getVisible().length} get hasVisible(){return this.visibleCount>0}
 randomize(){const fx=this.o.map((x,i)=>x.fixed?i:-1).filter(i=>i>=0);const m=this.o.filter(x=>!x.fixed).sort(()=>rnd()-.5);const r=[];let k=0;for(let i=0;i<this.o.length;i++)r.push(fx.includes(i)?this.o[i]:m[k++]);this.o=r;}
 setOrder(c){this.o=c.map(k=>this.o.find(x=>x.code===k))}}
const ans=i=>({code:i.Code,text:i.Text,plainText:i.Text.replace(/<[^>]+>/g,''),flags:i.ExportedFlags,fixed:!!i.ExportedFlags.DisableReordering,visible:true,checked:false,openValueTxt:'',openValueNum:undefined});
class Q{constructor(x){this.x=x;this.number=x.Number;this.type=x.QuestionType;this.openValueNum=undefined;
  this.answers=new Coll(AL[x.AnswerList]||[],ans);
  if(x.RowList){this.columns=this.answers;const self=this;this.rows=new Coll(AL[x.RowList],i=>{const r=ans(i);r.sel=new Set();r.answer={openValueNum:undefined};r.getCheckedCodes=()=>[...r.sel];return r});
   for(const r of this.rows.o)this.rows[r.code]=r;}
  for(const a of this.answers.o)this[a.code]=a;
  for(const m of['hideAll','showAll','show','hide','showOnly'])this[m]=(...c)=>this.answers[m](...c);}
 get visibleCount(){return this.answers.visibleCount} get hasVisible(){return this.answers.hasVisible}
 get openValueInt(){return this.openValueNum}
 isChecked(c){if(!this[c]&&!this.answers.getCodes().includes(c))throw Error(`Q${this.number}: нет кода ${c}`);return this[c].checked}
 getCheckedCodes(){return this.answers.o.filter(a=>a.checked).map(a=>a.code)}
 reset(){this.answers.o.forEach(a=>{a.checked=false});this.openValueNum=undefined;if(this.rows)this.rows.o.forEach(r=>{r.sel.clear();r.answer.openValueNum=undefined})}
 get isAnswered(){return this.openValueNum!==undefined||this.getCheckedCodes().length>0||!!(this.rows&&this.rows.o.some(r=>r.sel.size||r.answer.openValueNum!==undefined))}}
const ENV=`const ok='ok',skip='skip',answered='answered';const error=m=>({err:m}),exit=t=>({end:'Exit',t}),exitWithResult=(r,t)=>({end:r,t});
const InterviewResult={Completed:'Completed',Screening:'Screening',Exited:'Exited',Overquoting:'Overquoting'};
const isTesting=()=>true,isValidation=()=>false,isPostProcessing=()=>false;`;
function mk(){V={};const list=D.Questions.map(x=>new Q(x));qs={};list.forEach(q=>qs[q.number]=q);
 const nm=list.map(q=>'Q'+q.number);
 const run=(b,q)=>new Function('Q','V','questions',...nm,ENV+D.ScriptGlobalFunctions+'\n'+b)(q,V,qs,...list);
 run(D.ScriptPreProcessing,null);return{list,run}}
function cond(c){if(!c)return true;let e=c.replace(/Q(\d+)\(row = (\d+) and valueNum > 0\)/g,(m,n,r)=>`((qs[${n}].rows[${r}].answer.openValueNum||0)>0)`).replace(/Q(\d+) = (\d+)/g,(m,n,k)=>`qs[${n}].isChecked(${k})`).replace(/ or /g,'||').replace(/ and /g,'&&');return new Function('qs','return '+e)(qs)}
const pick=a=>a[Math.floor(rnd()*a.length)],int=(a,b)=>a+Math.floor(rnd()*(b-a+1));
function split(total,n){const r=Array(n).fill(0);for(let i=0;i<total;i++)r[int(0,n-1)]++;return r}
function multi(as){const ex=as.filter(a=>a.flags.Blocking),no=as.filter(a=>!a.flags.Blocking);if(!no.length||(ex.length&&rnd()<.12))return[pick(ex)];const s=no.filter(()=>rnd()<.4);return s.length?s:[pick(no)]}
function fill(q,F){q.reset();const t=q.type,x=q.x,name=x.OutputColumnTemplate;const vis=q.answers.getVisible();
 if(F[name]!==undefined){const f=F[name];
  if(t==='Numeric')q.openValueNum=f;
  else if(t==='Table_Numeric')for(const r of q.rows.getVisible())r.answer.openValueNum=f[r.code]||0;
  else for(const c of[].concat(f)){if(!q[c].visible)throw Error(name+': код '+c+' скрыт');q[c].checked=true;if(q[c].flags.OpenValueTxt)q[c].openValueTxt='т'+c}
  return}
 if(t==='Numeric'){let hi=x.AnswerNumberTo,lo=x.AnswerNumberFrom;if(name==='QA1')hi=qs[160].openValueNum;q.openValueNum=int(lo,hi)}
 else if(t==='Table_Numeric'){const v=q.rows.getVisible();let s;
  if(name==='QA2'){s=split(int(1,qs[160].openValueNum),4).map(k=>rnd()<.3?0:k);if(!s.some(k=>k))s[0]=1}
  else if(name==='QA18')s=split(['1','2','3','4'].reduce((a,r)=>a+qs[220].rows[r].answer.openValueNum,0),v.length);
  else if(name.startsWith('QB6'))s=split(10,v.length);else s=v.map(()=>int(x.AnswerNumberFrom,x.AnswerNumberTo));
  v.forEach((r,i)=>{r.answer.openValueNum=s[i];if(r.flags.OpenValueTxt&&s[i])r.openValueTxt='иное'})}
 else if(t==='Table_SingleChoice')q.rows.getVisible().forEach(r=>r.sel.add(pick(vis).code));
 else if(t==='Table_MultipleChoice')q.rows.getVisible().forEach(r=>multi(vis).forEach(a=>r.sel.add(a.code)));
 else if(t==='SingleChoice'){const a=pick(vis);a.checked=true;if(a.flags.OpenValueTxt)a.openValueTxt='т'}
 else if(t==='Ranking')vis.forEach(a=>a.checked=true);
 else if(t==='MultipleChoice'){let s=multi(vis);if(/^QB1/.test(name)&&!s.some(a=>a.flags.Blocking)&&!s.includes(q[1]))s.push(q[1]);s.forEach(a=>{a.checked=true;if(a.flags.OpenValueTxt)a.openValueTxt='т'+a.code})}}
function interview(F){const{list,run}=mk();const st={};let end=null;
 for(const q of list){const n=q.x.OutputColumnTemplate;
  if(!cond(q.x.Condition)){st[n]='cond';continue}
  let r=q.x.ScriptBeforeShow?run(q.x.ScriptBeforeShow,q):'ok';r=r===undefined?'ok':r;
  if(r==='skip'){q.reset();st[n]='skip';continue} if(r==='answered'){st[n]='answered';continue} if(r!=='ok')throw Error(n+' '+JSON.stringify(r));
  st[n]='shown';if(q.type==='Information')continue;
  if(q.x.AnswerList&&!q.answers.hasVisible)throw Error(n+': пусто');if(q.rows&&!q.rows.hasVisible)throw Error(n+': нет строк');
  fill(q,F);
  const a=q.x.ScriptAfterAnswer?run(q.x.ScriptAfterAnswer,q):'ok';
  if(a&&a.err){end={err:a.err,at:n};break} if(a&&a.end){end={end:a.end,at:n};break}}
 return{st,end,qs,list}}
const OKF={QSOG1:1,QSOG2:1,QDIS1:1,QS0:1,QS1:1,QS2:10,QS3:45,QS4:3,QS6:100,QS7:1};
let bad=0;const T=(n,c)=>{if(!c){bad++;console.log('❌',n)}else console.log('✅',n)};
const I=F=>interview({...OKF,...F}),g=(r,n)=>r.list.find(q=>q.x.OutputColumnTemplate===n).getCheckedCodes().join();
// согласия и скринер
for(const n of['QSOG1','QSOG2']){const r=I({[n]:2});T(n+'=2 → сразу отказ',r.end.end==='Exited'&&r.end.at===n)}
{let r=I({QDIS1:2,QDIS2:2});T('QDIS2=2 → отказ',r.end.end==='Exited'&&r.end.at==='QDIS2');r=I({QDIS1:2,QDIS2:1});T('QDIS1=2,QDIS2=1 → дальше',r.end.end==='Completed');r=I({});T('QDIS1=1 → QDIS2 не показан',r.st.QDIS2==='cond')}
for(const[n,v,s]of[['QS0',98,1],['QS1',2,1],['QS2',2,1],['QS2',3,0],['QS3',24,1],['QS3',65,0],['QS3',66,1],['QS4',1,1],['QS4',5,1],['QS4',2,0],['QS4',4,0],['QS6',19,1],['QS6',20,0],['QS7',2,1]]){const r=I({QS2:n==='QS3'?4:10,[n]:v});T(`${n}=${v} → ${s?'скрининг после S7':'проходит'}`,s?r.end.end==='Screening'&&r.end.at==='QS7':r.end.end==='Completed')}
T('S2=40, S3=60 проходит',I({QS2:40,QS3:60}).end.end==='Completed');T('S2=41 → скрининг',I({QS2:41,QS3:62}).end.end==='Screening');
T('S3-S2=19 → ошибка',I({QS2:21,QS3:40}).end.at==='QS3');T('S3-S2=20 ок',I({QS2:20,QS3:40}).end.end==='Completed');
// блок A
T('A1>S6 → ошибка',I({QA1:101}).end.at==='QA1');T('A2 все 0 → ошибка',I({QA2:{}}).end.at==='QA2');T('A2 сумма>S6 → ошибка',I({QA2:{1:60,2:41}}).end.at==='QA2');
T('A18 сумма≠A2 → ошибка',I({QA2:{1:10},QA18:{1:9}}).end.at==='QA18');
{const r=I({QA2:{4:10}});T('только сухие смеси: A2.1 есть, A4/A5/блоки B, C нет',r.st.QA2x1==='shown'&&['QA4','QA5','QA6','QBINTRO','QB1A','QB3B','QB3C','QCINTRO','QC1A','QC1B','QC1C'].every(k=>r.st[k]==='cond'));T('  D9 → 99 автоматически, D10 пропущен',r.st.QD9==='answered'&&g(r,'QD9')==='99'&&r.st.QD10==='skip');T('  в A2.1 один столбец',r.qs[240].columns.getVisibleCodes().join()==='4')}
{const r=I({QA2:{2:5},QA8:2});T('только зонд: A2.1 нет, A6/A7 и блок B есть',r.st.QA2x1==='cond'&&r.st.QA6==='shown'&&r.st.QB1B==='shown'&&r.st.QB1A==='cond');T('  A8=2: «Логопед» скрыт в A9/A11/A12',[320,340,350].every(n=>!r.qs[n][1].visible))}
T('A8=1: «Логопед» виден',(r=>[320,340,350].every(n=>r.qs[n][1].visible))(I({QA8:1})));T('A1=0: A13 показан',I({QA1:0}).st.QA13==='shown');
T('A16=3 → A17',I({QA16:3}).st.QA17==='shown'&&I({QA16:1}).st.QA17==='cond');
// блок B
const ALLF={QA2:{1:5,2:5,3:5}};
for(const[b,x,y,z]of[['A',1,8,2],['B',14,16,17],['C',26,22,23]]){let r;
 r=I({...ALLF,['QB3'+b]:97});T(`B3${b}=97 → B4,B5,B7=97 автоматически, B6 и C2 пропущены`,['4','5','7'].every(k=>r.st['QB'+k+b]==='answered'&&g(r,'QB'+k+b)==='97')&&r.st['QB6'+b]==='skip'&&r.st['QC2'+b]==='skip');
 for(const k of[96,97]){r=I({...ALLF,['QB3'+b]:[x,y],['QB4'+b]:k});T(`B4${b}=${k} → B5,B7=${k}`,['5','7'].every(j=>r.st['QB'+j+b]==='answered'&&g(r,'QB'+j+b)===''+k)&&r.st['QB6'+b]==='skip');
  r=I({...ALLF,['QB3'+b]:[x,y],['QB4'+b]:[x,91],['QB5'+b]:k});T(`B5${b}=${k} → B7=${k}`,r.st['QB7'+b]==='answered'&&g(r,'QB7'+b)===''+k&&r.st['QB6'+b]==='skip')}
 r=I({...ALLF,['QB3'+b]:[x,y],['QB4'+b]:[x,91],['QB5'+b]:91});T(`B5${b} одна марка → B6=10, B7 = она`,r.st['QB6'+b]==='answered'&&r.list.find(q=>q.x.OutputColumnTemplate==='QB6'+b).rows[91].answer.openValueNum===10&&r.st['QB7'+b]==='answered'&&g(r,'QB7'+b)==='91');
 r=I({...ALLF,['QB3'+b]:[x,y,z],['QB4'+b]:[x,y,92],['QB5'+b]:[x,92]});const v=r.list.find(q=>q.x.OutputColumnTemplate==='QB7'+b);T(`B7${b}: марки B5 + 96, 97`,r.st['QB7'+b]==='shown'&&v.answers.getVisibleCodes().sort((a,c)=>a-c).join()===[x,92,96,97].join());
 T(`B6${b} сумма<10 → ошибка`,I({...ALLF,['QB3'+b]:[x,y],['QB4'+b]:[x,y],['QB5'+b]:[x,y],['QB6'+b]:{[x]:5,[y]:4}}).end.at==='QB6'+b)}
T('C2A только по 1,6,11,12',(r=>r.qs[710].columns.getVisibleCodes().sort((a,b)=>a-b).join()==='1,12,97')(I({...ALLF,QB3A:[1,2,12]})));T('C2A: известен только 2 → пропуск',I({...ALLF,QB3A:[2]}).st.QC2A==='skip');T('C2C: только 26/51 → пропуск',I({...ALLF,QB3C:[26,51]}).st.QC2C==='skip');
T('C2: порядок строк как в C1, «Ни один» последним',(r=>[700,720,740].every(n=>r.qs[n].rows.getCodes().join()===r.qs[n+10].rows.getCodes().join()&&r.qs[n+10].columns.getCodes().at(-1)===97))(I(ALLF)));
// блок D
T('D1=2 → D2 пропущен',I({QD1:2}).st.QD2==='cond'&&I({QD1:1}).st.QD2==='shown');
T('D3=97 → D4,D6,D8 пропущены, D5 есть',(r=>['QD4','QD6','QD8'].every(k=>r.st[k]==='skip')&&r.st.QD5==='shown')(I({QD3:97})));
T('D3 одна → D4 автоматически',(r=>r.st.QD4==='answered'&&g(r,'QD4')==='9')(I({QD3:9})));
const M={A:{1:2,2:3,4:5,5:6,6:7,7:7,8:0,9:8,10:8,11:9,12:10,13:10,45:11,46:11,47:12,48:12},B:{14:0,15:0,16:4,17:6,18:7,19:0,20:9,21:10,49:11,50:12},C:{22:1,23:1,24:7,25:0,26:10,27:10,51:11}},K={2:3,3:3,5:3,1:3,4:3,6:1,8:2,9:4,10:4,7:5,11:9,12:10};
let mis=[];for(const b in M)for(const c in M[b]){const o={A:97,B:97,C:97};o[b]=+c;const e=M[b][c],F={...ALLF,QB3A:o.A,QB3B:o.B,QB3C:o.C};if(e)F.QD9=e;const r=I(F);const got=r.qs[870].answers.getVisibleCodes().filter(k=>k<90).join();if(got!==(e?''+e:'')||(e?r.qs[880].rows.getVisibleCodes().join()!==''+K[e]:r.st.QD9!=='answered'))mis.push(b+c)}
T('D9/D10: каждая из 33 марок открывает свой бренд и компанию '+mis,!mis.length);
T('D9=99 → D10 пропущен',I({...ALLF,QB3A:[1],QD9:99}).st.QD10==='skip');
// случайные прогоны
let cnt={};for(let i=0;i<3000;i++){const r=interview(rnd()<.8?OKF:{QS2:int(0,20),QS3:int(40,70)});const k=r.end?(r.end.end||'ERR '+r.end.at+': '+r.end.err):'нет завершения';cnt[k]=(cnt[k]||0)+1}
console.log(cnt);const okc=Object.keys(cnt).every(k=>['Completed','Screening','Exited'].includes(k)||k.startsWith('ERR QA2x1'));T('случайные прогоны без сбоев',okc);console.log('провалено:',bad);process.exit(bad?1:0)
