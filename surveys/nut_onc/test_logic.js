// Проверка логики Nut_Onc без системы:  node surveys/nut_onc/test_logic.js surveys/nut_onc/survey.json
function fill(q, F, E, n) {
    q.reset();
    const x = q.x, t = q.type, f = F[n], vis = q.answers.getVisible(), rows = q.rows && q.rows.getVisible();
    const tick = c => { if (!q[c].visible) throw Error(n + ': код ' + c + ' скрыт'); q[c].checked = true; if (q[c].flags.OpenValueTxt) q[c].openValueTxt = 'т' + c; };
    if (t === 'Numeric') q.openValueNum = f !== undefined ? f : E.int(x.AnswerNumberFrom, ['QS9', 'QA1'].includes(n) ? E.qs[160].openValueNum : x.AnswerNumberTo);
    else if (t === 'Text') q.openValueTxt = 'текст';
    else if (t === 'Table_Numeric') {
        const s = n === 'QB6' ? E.split(10, rows.length) : null, hi = {2: 365, 3: 20, 4: 2000};
        rows.forEach((r, i) => { r.answer.openValueNum = f ? f[r.code] || 0 : s ? s[i] : E.int(1, hi[r.code]); });
    } else if (t === 'Table_SingleChoice') rows.forEach(r => r.sel.add(E.pick(vis).code));
    else if (t === 'Table_MultipleChoice') rows.forEach(r => (f || E.multi(vis).map(a => a.code)).forEach(c => r.sel.add(c)));
    else if (f !== undefined) [].concat(f).forEach(tick);
    else if (t === 'SingleChoice') tick(E.pick(vis).code);
    else if (t === 'Ranking') vis.forEach(a => tick(a.code));
    else { const s = E.multi(vis).map(a => a.code); if (/^QB[12]$/.test(n) && !s.includes(99) && !s.includes(1)) s.push(1); s.forEach(tick); }
}
const E = require('../../tools/ss_emulator.js')(require('path').resolve(process.argv[2]), fill);
const OK = {QSOG1: 1, QSOG2: 1, QDIS1: 1, QS0: 1, QS1: 1, QS3: 10, QS4: 45, QS5: 3, QS7: 100, QS8: 1};
const I = F => E.interview({...OK, ...F}), done = r => r.end && r.end.end === 'Completed';
const srt = a => a.slice().sort((x, y) => x - y).join();
let bad = 0; const T = (n, c) => { if (!c) bad++; console.log(c ? '✅' : '❌', n); };
// согласия, скринер
for (const n of ['QSOG1', 'QSOG2']) { const r = I({[n]: 2}); T(n + ' = 2 → сразу отказ', r.end.end === 'Exited' && r.end.at === n); }
T('QDIS1 = 2 → QDIS2; там 2 → отказ, 1 → дальше', I({QDIS1: 2, QDIS2: 2}).end.at === 'QDIS2' && done(I({QDIS1: 2, QDIS2: 1})) && I({}).st.QDIS2 === 'cond');
for (const [n, v, s, extra] of [['QS0', 98, 1], ['QS1', 6, 1], ['QS1', 2, 0], ['QS3', 2, 1], ['QS3', 3, 0], ['QS3', 40, 0, {QS4: 62}], ['QS3', 41, 1, {QS4: 62}],
    ['QS4', 24, 1, {QS3: 4}], ['QS4', 25, 0, {QS3: 4}], ['QS4', 65, 0], ['QS4', 66, 1], ['QS5', 5, 1], ['QS5', 1, 0], ['QS5', 2, 0], ['QS5', 4, 0], ['QS7', 49, 1], ['QS7', 50, 0], ['QS8', 2, 1]]) {
    const r = I({...extra, [n]: v}); T(`${n} = ${v} → ${s ? 'скринаут после S8' : 'проходит'}`, s ? r.end.end === 'Screening' && r.end.at === 'QS8' : done(r)); }
T('S2 только онкохирургу', I({QS1: 2}).st.QS2 === 'shown' && I({}).st.QS2 === 'cond');
T('S4 − S3 = 19 → ошибка, 20 — ок', I({QS3: 21, QS4: 40}).end.at === 'QS4' && done(I({QS3: 20, QS4: 40})));
T('S9 > S7 → ошибка', I({QS9: 101}).end.at === 'QS9'); T('S9 = 0 и S9 = S7 — ок', done(I({QS9: 0})) && done(I({QS9: 100})));
// блок A
T('A1 > S7 → ошибка', I({QA1: 101}).end.at === 'QA1');
{ const r = I({QA1: 0}); T('A1 = 0 → нет A1.1 и A2–A4, A7 и A8 есть', r.st.QA1x1 === 'cond' && r.st.QA2A4 === 'cond' && r.st.QA7 === 'shown' && r.st.QA8 === 'shown' && done(r)); }
T('A1 = 5 → A1.1 и A2–A4 есть', (r => r.st.QA1x1 === 'shown' && r.st.QA2A4 === 'shown')(I({QA1: 5})));
for (const [w, bad1] of [[{2: 366, 3: 1, 4: 1}, 1], [{2: 1, 3: 21, 4: 1}, 1], [{2: 0, 3: 1, 4: 1}, 1], [{2: 365, 3: 20, 4: 2000}, 0]])
    T('A2–A4 ' + JSON.stringify(w) + (bad1 ? ' → ошибка' : ' — ок'), (r => bad1 ? r.end.at === 'QA2A4' : done(r))(I({QA1: 5, QA2A4: w})));
{ const [a, b, c] = [1, 2, 3].map(k => I({QA4x1: k})); T('A4.2 / A4.3 по A4.1 и подстановка', a.st.QA4x2 === 'shown' && a.st.QA4x3 === 'cond' && a.vars.QA4x2.A41txt === 'каждому пациенту'
    && b.st.QA4x2 === 'shown' && b.st.QA4x3 === 'shown' && b.vars.QA4x2.A41txt === 'некоторым пациентам' && c.st.QA4x2 === 'cond' && c.st.QA4x3 === 'cond'); }
T('A6 только при A5 = 3', I({QA5: 3}).st.QA6 === 'shown' && I({QA5: 1}).st.QA6 === 'cond');
// блок B
T('B1 = 99 → B2 пропущен', I({QB1: 99}).st.QB2 === 'skip' && I({QB1: 1}).st.QB2 === 'shown');
T('B1 / B2: без первого окна — ошибка', I({QB1: 2}).end.at === 'QB1' && I({QB1: 1, QB2: 3}).end.at === 'QB2');
{ const r = I({QB3: 97, QA5: 1}); T('B3 = 97 → B4, B5, B7, B8, B9 = 97 автоматически; B6, C2, C3 нет', ['QB4', 'QB5', 'QB7', 'QB8', 'QB9'].every(k => r.st[k] === 'answered' && r.codes(k) === '97')
    && r.st.QB6 === 'skip' && r.st.QC2 === 'skip' && !r.order.some(k => k.startsWith('QC3')) && done(r)); }
for (const k of [96, 97]) {
    let r = I({QB3: [1, 23], QB4: k}); T(`B4 = ${k} → B5, B7 = ${k}; B8, B9 показаны по B3`, r.codes('QB5') === '' + k && r.codes('QB7') === '' + k && r.st.QB5 === 'answered' && r.st.QB7 === 'answered' && r.st.QB6 === 'skip'
        && srt(r.vis('QB8')) === '1,23,96,97' && srt(r.vis('QB9')) === '1,23,96,97' && r.st.QB8 === 'shown' && r.st.QB9 === 'shown');
    r = I({QB3: [1, 23], QB4: [1, 91], QB5: k}); T(`B5 = ${k} → B7 = ${k}`, r.st.QB7 === 'answered' && r.codes('QB7') === '' + k && r.st.QB6 === 'skip'); }
{ let r = I({QB3: [1, 5, 8], QB4: [1, 5, 92], QB5: [1, 92], QB7: 92});
    T('B4: марки B3 + 91–93, 96, 97', srt(r.vis('QB4')) === '1,5,8,91,92,93,96,97'); T('B5: марки B4 + 96, 97', srt(r.vis('QB5')) === '1,5,92,96,97');
    T('B7: марки B5 + 96, 97', srt(r.vis('QB7')) === '1,92,96,97'); T('B8: B3 + «Другое» из B4', srt(r.vis('QB8')) === '1,5,8,92,96,97'); T('B9: то же без марки из B7', srt(r.vis('QB9')) === '1,5,8,96,97');
    r = I({QB3: [1, 5], QB4: [1, 91], QB5: 91}); T('B5 одна марка → B6 = 10, B7 = она', r.st.QB6 === 'answered' && r.get('QB6').rows[91].answer.openValueNum === 10 && r.st.QB7 === 'answered' && r.codes('QB7') === '91');
    r = I({QB3: 5, QB4: 5, QB5: 5}); T('B9: марок не осталось → 97 автоматически, B8 показан', r.st.QB9 === 'answered' && r.codes('QB9') === '97' && srt(r.vis('QB8')) === '5,96,97');
    T('B6: сумма < 10 → ошибка, больше 10 — ок', I({QB3: [1, 2], QB4: [1, 2], QB5: [1, 2], QB6: {1: 5, 2: 4}}).end.at === 'QB6' && done(I({QB3: [1, 2], QB4: [1, 2], QB5: [1, 2], QB6: {1: 10, 2: 9}}))); }
// блок C
{ let r = I({QB3: [2, 9, 23], QA5: 1}); const it = r.order.filter(k => k.startsWith('QC3')).map(k => +k.split('xc')[1]);
    T('C3: итерация на каждую марку B3, с Леовитом; порядок как в C2', srt(it) === '2,9,23' && it.join() === r.vis('QC2').filter(c => c !== 97).join());
    T('C2: «Ни один» последним, характеристики в порядке C1', r.vis('QC2').at(-1) === 97 && r.get('QC1').rows.getCodes().join() === r.get('QC2').rows.getCodes().join());
    const seen = new Set(); for (let i = 0; i < 40; i++) seen.add(I({QB3: [2, 9, 23], QA5: 1}).vis('QC2').join()); T('  марки перемешиваются', seen.size > 2);
    T('C3: 17 вариантов ответа', r.get('QC3xc2') && r.vis('QC3xc2').length === 17);
    r = I({QB3: [2, 9], QA5: 3}); T('A5 = 3 → C3 нет, C2 есть', !r.order.some(k => k.startsWith('QC3')) && r.st.QC2 === 'shown');
    T('C2: 97 вместе с маркой → ошибка', I({QB3: [2, 9], QC2: [2, 97]}).end.at === 'QC2'); }
// блок D
T('D3 = 97 → D4 нет', I({QD3: 97}).st.QD4 === 'skip'); T('D3 одна → D4 автоматически', (r => r.st.QD4 === 'answered' && r.codes('QD4') === '8')(I({QD3: 8})));
T('D3 три → D4 из трёх', srt(I({QD3: [1, 3, 6]}).vis('QD4')) === '1,3,6');
{ const M = {1: 3, 2: 3, 3: 3, 5: 4, 7: 2, 8: 4, 9: 1, 10: 6, 13: 8}; T('D9 → D10: каждый бренд открывает свою компанию', Object.keys(M).every(c => I({QD9: +c}).get('QD10').rows.getVisibleCodes().join() === '' + M[c])); }
T('D9 = 97 / 99 → D10 нет', I({QD9: 97}).st.QD10 === 'skip' && I({QD9: 99}).st.QD10 === 'skip');
// случайные респонденты
const cnt = {}; for (let i = 0; i < 3000; i++) { const r = E.interview(E.rnd() < .8 ? OK : {QS3: E.int(0, 20), QS4: E.int(40, 70)}); const k = r.end ? r.end.end || 'ERR ' + r.end.at : 'нет завершения'; cnt[k] = (cnt[k] || 0) + 1; }
console.log(cnt); T('случайные прогоны без сбоев', Object.keys(cnt).every(k => ['Completed', 'Screening', 'Exited'].includes(k)));
console.log('провалено:', bad); process.exit(bad ? 1 : 0);
