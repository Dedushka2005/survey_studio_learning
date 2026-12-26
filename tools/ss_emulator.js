// Мини-эмулятор API SURVEYSTUDIO для проверки логики survey.json без системы (образец — surveys/nut_onc/test_logic.js):
//   const E = require('../../tools/ss_emulator.js')(файл, fill);  const r = E.interview({QS7: 100});
// fill(q, F, E) заполняет вопрос: F[имя] — заданный ответ, иначе случайный. Один цикл (questions.repeat) — да, цикл в
// цикле — нет. r.st[имя] — 'shown' | 'answered' | 'skip' | 'cond' (у итерации цикла — ИмяxcКОД), r.order — порядок
// показанных вопросов. Поведение самой системы эмулятор не подтверждает.
module.exports = function (file, fill) {
const fs=require('fs');const D=JSON.parse(fs.readFileSync(file,'utf8'));
const AL={};for(const a of D.AnswerLists)AL[a.Name]=a.AnswerItems;
let V,qs,seed=1,REP=[];const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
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
 reset(){this.answers.o.forEach(a=>{a.checked=false});this.openValueNum=undefined;this.openValueTxt='';if(this.rows)this.rows.o.forEach(r=>{r.sel.clear();r.answer.openValueNum=undefined})}
 get isAnswered(){return !!this.openValueTxt||this.openValueNum!==undefined||this.getCheckedCodes().length>0||!!(this.rows&&this.rows.o.some(r=>r.sel.size||r.answer.openValueNum!==undefined))}}
const ENV=`const ok='ok',skip='skip',answered='answered';const error=m=>({err:m}),exit=t=>({end:'Exit',t}),exitWithResult=(r,t)=>({end:r,t});
const InterviewResult={Completed:'Completed',Screening:'Screening',Exited:'Exited',Overquoting:'Overquoting'};
const isTesting=()=>true,isValidation=()=>false,isPostProcessing=()=>false;`;
function mk(){V={};REP=[];const list=D.Questions.map(x=>new Q(x));qs={};list.forEach(q=>qs[q.number]=q);qs.repeat=(a,b,s)=>REP.push([a,b,s,qs[s].answers.getCodes()]);
 const nm=list.map(q=>'Q'+q.number);
 const run=(b,q)=>new Function('Q','V','questions',...nm,ENV+D.ScriptGlobalFunctions+'\n'+b)(q,V,qs,...list);
 run(D.ScriptPreProcessing,null);return{list,run}}
function cond(c){if(!c)return true;if(c==='false')return false;let e=c.replace(/Q(\d+)\(row = (\d+) and valueNum > 0\)/g,(m,n,r)=>`((qs[${n}].rows[${r}].answer.openValueNum||0)>0)`).replace(/Q(\d+)\(valueNum > (\d+)\)/g,(m,n,k)=>`((qs[${n}].openValueNum||0)>${k})`).replace(/Q(\d+) = (\d+)/g,(m,n,k)=>`qs[${n}].isChecked(${k})`).replace(/ or /g,'||').replace(/ and /g,'&&');return new Function('qs','return '+e)(qs)}
const pick=a=>a[Math.floor(rnd()*a.length)],int=(a,b)=>a+Math.floor(rnd()*(b-a+1));
function split(total,n){const r=Array(n).fill(0);for(let i=0;i<total;i++)r[int(0,n-1)]++;return r}
function multi(as){const ex=as.filter(a=>a.flags.Blocking),no=as.filter(a=>!a.flags.Blocking);if(!no.length||(ex.length&&rnd()<.12))return[pick(ex)];const s=no.filter(()=>rnd()<.4);return s.length?s:[pick(no)]}

function interview(F){const{list,run}=mk();const st={},order=[],vars={},its={};let end=null;
 const plan=[];for(const q of list){const r=REP.find(r=>r[0]===q.number);if(r)for(const c of r[3])for(const m of list)if(m.number>=r[0]&&m.number<=r[1])plan.push([m,c,r[2]]);
  if(!REP.some(r=>q.number>=r[0]&&q.number<=r[1]))plan.push([q]);}
 for(const[q0,it,src]of plan){let q=q0,n=q.x.OutputColumnTemplate;
  if(it!==undefined){if(!qs[src][it].checked)continue;q=new Q(q0.x);q.sourceAnswerCode=it;n+='xc'+it;its[n]=q}
  if(!cond(q.x.Condition)){st[n]='cond';q.reset();continue}
  let r=q.x.ScriptBeforeShow?run(q.x.ScriptBeforeShow,q):'ok';r=r===undefined?'ok':r;
  if(r==='skip'){q.reset();st[n]='skip';continue} if(r==='answered'){st[n]='answered';continue} if(r!=='ok')throw Error(n+' '+JSON.stringify(r));
  st[n]='shown';order.push(n);vars[n]={...V};if(q.type==='Information')continue;
  if(q.x.AnswerList&&!q.answers.hasVisible)throw Error(n+': пусто');if(q.rows&&!q.rows.hasVisible)throw Error(n+': нет строк');
  fill(q,F,E,n);
  const a=q.x.ScriptAfterAnswer?run(q.x.ScriptAfterAnswer,q):'ok';
  if(a&&a.err){end={err:a.err,at:n};break} if(a&&a.end){end={end:a.end,at:n};break}}
 const get=n=>its[n]||list.find(q=>q.x.OutputColumnTemplate===n);
 return{st,end,qs,list,order,vars,get,codes:n=>get(n).getCheckedCodes().join(),vis:n=>get(n).answers.getVisibleCodes()}}
const E={D,interview,rnd,pick,int,split,multi,get qs(){return qs}};return E;
};
