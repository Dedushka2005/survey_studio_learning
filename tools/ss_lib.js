// ============================================================================
// Общая библиотека функций для анкет SURVEYSTUDIO
// Вставляется в раздел «Функции» анкеты генератором (tools/ss_builder.py).
// Тексты __SCREEN_TEXT__ и __REFUSE_TEXT__ подставляются при сборке.
// ============================================================================

// Скринаут с результатом «Скрининг» (не подходит по критериям отбора).
// Использование в скрипте после ответа: if (Q.isChecked(3)) return screenOut();
function screenOut() {
    return exitWithResult(InterviewResult.Screening, __SCREEN_TEXT__);
}

// Отказ от участия с результатом «Завершено».
function refuseOut() {
    return exitWithResult(InterviewResult.Exited, __REFUSE_TEXT__);
}

// Число в строке табличного числового вопроса (0, если строка скрыта или пуста).
function numRow(q, code) {
    let row = q.rows[code];
    if (row === undefined || !row.visible) return 0;
    let v = row.answer.openValueNum;
    return v === undefined ? 0 : v;
}

// Сумма чисел во всех видимых строках табличного числового вопроса.
function sumRows(q) {
    let total = 0;
    for (let code of q.rows.getCodes()) total += numRow(q, code);
    return total;
}

// Показать только строки, для кодов которых predicate(code) вернул true.
// Пример: showRowsWhere(Q, function (code) { return numRow(Q10, code) > 0; });
function showRowsWhere(q, predicate) {
    q.rows.hideAll();
    for (let code of q.rows.getCodes()) {
        if (predicate(code)) q.rows.show(code);
    }
}

// Показать только варианты ответа, для кодов которых predicate(code) вернул true.
function showAnswersWhere(q, predicate) {
    q.answers.hideAll();
    for (let code of q.answers.getCodes()) {
        if (predicate(code)) q.answers.show(code);
    }
}

// Строка «Другое» числовой таблицы: если указано число > 0 — требовать уточнение текста,
// если вписан текст — требовать число. Строку можно сделать необязательной флагом CustomRowValidation.
// Использование в скрипте после ответа: return requireRowText(Q, 98);
function requireRowText(q, code) {
    let row = q.rows[code];
    if (row === undefined || !row.visible) return ok;
    let v = row.answer.openValueNum;
    if (v !== undefined && v > 0 && !row.openValueTxt) {
        return error('Пожалуйста, уточните вариант «' + row.plainText + '»');
    }
    if (row.openValueTxt && v === undefined) {
        return error('Пожалуйста, укажите значение для варианта «' + row.plainText + '»');
    }
    return ok;
}

// Подставить текст «Другое» из строки вопроса src в текст строки вопроса dst.
function copyOtherText(src, dst, code) {
    if (dst.rows[code] === undefined || src.rows[code] === undefined) return;
    let txt = src.rows[code].openValueTxt;
    setTexts(dst.rows[code], {ru: txt ? 'Другое: ' + txt : 'Другое', en: txt ? 'Other: ' + txt : 'Other'});
}

// Текст выбранных ответов через запятую (для «другого» — вписанный текст).
function checkedText(q) {
    let parts = [];
    for (let a of q.getChecked()) {
        parts.push(a.settings.openValueTxt && a.openValueTxt ? a.openValueTxt : a.plainText);
    }
    return parts.join(', ');
}

// ---------------------------------------------------------------------------
// Автоответ, если после фильтра остался один вариант (приём из анкеты пользователя)
// Использовать только там, где единственный вариант — логически вынужденный ответ
// («чаще всего» из одного регулярно назначаемого, ранжирование одной компании и т.п.).
// ---------------------------------------------------------------------------

// Вопрос с выбором: один видимый вариант — отметить и не показывать; ни одного — пропустить.
// Использование в скрипте перед показом:
//   Q.showOnly(Q23.getCheckedCodes());
//   return autoAnswerIfSingle(Q);
function autoAnswerIfSingle(q) {
    let codes = q.answers.getVisibleCodes();
    if (codes.length === 1) {
        q[codes[0]].checked = true;
        return answered;
    }
    return codes.length > 0 ? ok : skip;
}

// Числовая таблица (доли, сумма = total): одна видимая строка — вписать total и не показывать.
// Использование: showRowsWhere(Q, …); return autoFillIfSingle(Q, 100);
function autoFillIfSingle(q, total) {
    let codes = q.rows.getVisibleCodes();
    if (codes.length === 1) {
        q.rows[codes[0]].answer.openValueNum = total;
        return answered;
    }
    return codes.length > 0 ? ok : skip;
}

// Проверка суммы видимых строк числовой таблицы (скрипт после ответа).
// Использование: return requireSum(Q, 100);  или  return requireSum(Q, Q16.openValueInt);
function requireSum(q, target) {
    let total = +sumRows(q).toFixed(2);
    if (total !== target) {
        return error('Сумма значений должна быть равна ' + target + '. Сейчас: ' + total + '.');
    }
    return ok;
}

// Выделить строку таблицы красным и вернуть ошибку (скрипт после ответа).
// Перед проверками вызвать resetRowMarks(Q), чтобы снять старые выделения.
//   resetRowMarks(Q);
//   if (…) return rowError(Q, code, 'Ранее вы сказали, что …');
function rowError(q, code, message) {
    rewrapText(q.rows[code], t => '<font color="red"><b>' + t + '</b></font>');
    return error(message);
}

function resetRowMarks(q) {
    for (let row of q.rows.getVisible()) rewrapText(row, t => t);
}

// Числовая таблица, у строк которой разные границы (AnswerNumberFrom/To — одни на всю таблицу): проверка после ответа.
// ranges — {код строки: [мин, макс, 'единица']}; первая строка вне границ — красным и ошибка. Скрытые строки не проверяем.
//   return requireRowRanges(Q, {2: [1, 365, 'дней'], 3: [1, 20, 'приёмов в сутки']});
function requireRowRanges(q, ranges) {
    resetRowMarks(q);
    for (let row of q.rows.getVisible()) {
        let r = ranges[row.code];
        if (!r) continue;
        let v = row.answer.openValueNum;
        if (v < r[0] || v > r[1]) return rowError(q, row.code, 'Укажите число ' + r[2] + ' от ' + r[0] + ' до ' + r[1] + '.');
    }
    return ok;
}

// ---- Многоязычные анкеты ----
// Присвоить .text в многоязычной анкете нельзя («Unable to edit text in a multilingual survey»):
// текст меняется отдельно для каждого языка через textLocalizations. Для такой анкеты в «Функциях»
// объявить список языков:  const LANGS = [Language.ru, Language.en];
// Без LANGS функции ниже работают как в обычной анкете (через .text).

// Изменить текст вопроса/ответа/строки/колонки: f(старый текст) -> новый, для каждого языка.
//   editText(Q.rows[5], t => '<b>' + t + '</b>');
function editText(obj, f) {
    if (typeof LANGS === 'undefined') {
        obj.text = f(String(obj.text));
        return;
    }
    for (let L of LANGS) obj.textLocalizations[L] = f(String(obj.textLocalizations[L]));
}

// Задать текст явно для каждого языка: setTexts(Q[99], {ru: 'Ни один из перечисленных', en: 'None of the above'})
function setTexts(obj, texts) {
    if (typeof LANGS === 'undefined') {
        obj.text = texts.ru;
        return;
    }
    for (let L of LANGS) obj.textLocalizations[L] = texts[L];
}

// Заменить текст на wrap(текст без разметки) — для подсветки строк (rowError / resetRowMarks).
function rewrapText(obj, wrap) {
    if (typeof LANGS === 'undefined') {
        obj.text = wrap(obj.plainText);
        return;
    }
    for (let L of LANGS) obj.textLocalizations[L] = wrap(stripTags(obj.textLocalizations[L]));
}

function stripTags(s) {
    return String(s).replace(/<[^>]*>/g, '');
}

// Текст на языке респондента (для error(), переменных подстановки): tr({ru: 'Ошибка', en: 'Error'})
function tr(texts) {
    let lang = String(getCurrentLanguage());
    return texts[lang] !== undefined ? texts[lang] : texts.ru;
}

// Строка «Другое» таблицы с НЕСКОЛЬКИМИ ответами (галочку респондент снимает сам):
// вписан текст — нужен ответ в строке; есть ответ — нужен текст.
// Для таблицы с ОДНИМ ответом — otherChoiceRow() (там радиокнопку без текста иначе не снять).
function requireChoiceRowText(q, code) {
    let row = q.rows[code];
    if (row === undefined || !row.visible) return ok;
    let answered = row.getCheckedCodes().length > 0;
    if (row.openValueTxt && !answered) {
        return error('Пожалуйста, дайте ответ в строке «' + row.plainText + '»');
    }
    if (answered && !row.openValueTxt) {
        return error('Пожалуйста, уточните вариант «' + row.plainText + '»');
    }
    return ok;
}

// ✅ СТАНДАРТ для строки «Другое (укажите)» в таблице с ОДНИМ ответом (HCP Q8, проверено 12.10.2026).
// В таблице с несколькими ответами — requireChoiceRowText().
// Снять радиокнопку в таблице респондент не может (скриптом в браузере тоже нельзя), поэтому снимаем на сервере:
// вписан текст без ответа — ошибка; ответ без текста — один раз предупреждаем,
// при повторном «Далее» с тем же ответом снимаем отметки строки.
// Использование в скрипте после ответа: return otherChoiceRow(Q, 96);
// Если в вопросе есть и другие проверки — их раньше, а otherChoiceRow последней строкой (return otherChoiceRow(…)).
// Строка — флаги OTHER_CHOICE_ROW из ss_builder (необязательная, с текстом, не перемешивается).
function otherChoiceRow(q, code) {
    let row = q.rows[code];
    if (row === undefined || !row.visible) return ok;
    if (isPostProcessing() || isValidation()) return ok;
    let key = 'otherRow_' + q.number + '_' + code;
    let checked = row.getCheckedCodes();
    if (row.openValueTxt) {
        V[key] = '';
        if (checked.length === 0) return error('Пожалуйста, дайте ответ в строке «Другое»');
        return ok;
    }
    if (checked.length === 0) { V[key] = ''; return ok; }
    if (V[key] !== checked.join(',')) {
        V[key] = checked.join(',');
        return error('Вы не вписали свой вариант в строке «Другое». '
            + 'Если нажмете «Далее», ответ в этой строке будет удален.');
    }
    V[key] = '';
    for (let c of checked) row[c].checked = false;
    return ok;
}

// Число в открытом поле варианта ответа (OpenValueNum) в пределах min–max: у варианта своих границ нет,
// AnswerNumberFrom/To — одни на весь вопрос. Возвращает текст ошибки или '' (вариант не выбран / число в порядке).
// Использование в скрипте после ответа (месяцы 0–12, годы 1–возраст):
//   let msg = openNumRangeMsg(Q, 1, 0, 12, 'месяцев') || openNumRangeMsg(Q, 2, 1, age, 'лет');
//   if (msg) return error(msg);
function openNumRangeMsg(q, code, min, max, what) {
    if (!q.isChecked(code)) return '';
    let v = q[code].openValueNum;
    if (v === undefined || v === null || isNaN(v) || v < min || v > max) {
        return 'Укажите число ' + what + ' от ' + min + ' до ' + max + '.';
    }
    return '';
}

// Нестрогая проверка: при первом «Далее» показать предупреждение, при повторном нажатии
// с теми же ответами — пропустить. Если ответ изменили и условие снова выполняется — предупредить снова.
// Использование в скрипте после ответа:
//   return softWarning(Q, Q.rows.getVisible().some(r => r.answer.openValueNum > 12),
//                      'Вы указали больше 12. Проверьте, пожалуйста, верно ли указано число.');
function softWarning(q, condition, message) {
    if (isPostProcessing() || isValidation()) return ok;
    let key = 'softWarning_' + q.number;
    if (!condition) { V[key] = ''; return ok; }
    let signature = answerSignature(q);
    if (V[key] === signature) return ok;
    V[key] = signature;
    return error(message);
}

// Строка-«слепок» ответа на вопрос (для softWarning): числа/тексты строк, открытые значения, коды.
function answerSignature(q) {
    let parts = [];
    try {
        for (let row of q.rows.getVisible()) {
            parts.push(row.code + ':' + row.answer.openValueNum + ':' + row.answer.openValueTxt + ':' + row.openValueTxt);
        }
    } catch (e) { }
    try { parts.push(String(q.openValueNum) + ':' + String(q.openValueTxt)); } catch (e) { }
    try { parts.push(q.getCheckedCodes().join(',')); } catch (e) { }
    return parts.join('|');
}

// ❌ УСТАРЕЛО: SURVEYSTUDIO не умеет фильтровать варианты в «Таблица: выпадающий список» (ответ поддержки).
// Оставлено только для совместимости со старой анкетой Aesthetics RU. В новых анкетах не использовать.
function filterDropdown(q, codes) {
    if (codes.length === 0) return;
    let isDropdownList = function (list) {
        return list !== undefined && list.getCodes().indexOf(900) === -1 && list.count > 1;
    };
    try {
        if (isDropdownList(q.answers)) { q.answers.showOnly(codes); return; }
    } catch (e) { }
    for (let row of q.rows.getAll()) {
        try {
            if (isDropdownList(row.answers)) row.answers.showOnly(codes);
        } catch (e) { }
    }
}

// Найти в тексте упоминания по словарю синонимов { код: ['вариант1', 'вариант2'] }.
// Регистр, пробелы и знаки препинания не учитываются. Возвращает массив кодов.
function findByAliases(text, aliases, codes) {
    let norm = String(text).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');
    let found = [];
    for (let code of codes) {
        let list = aliases[code] || [];
        for (let a of list) {
            if (norm.indexOf(a) > -1) { found.push(code); break; }
        }
    }
    return found;
}

// Расстояние Левенштейна: сколько букв надо вставить, удалить или заменить, чтобы из a получить b.
function levenshtein(a, b) {
    let prev = [];
    for (let j = 0; j <= b.length; j++) prev.push(j);
    for (let i = 1; i <= a.length; i++) {
        let cur = [i];
        for (let j = 1; j <= b.length; j++) {
            let cost = a[i - 1] === b[j - 1] ? 0 : 1;
            cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost));
        }
        prev = cur;
    }
    return prev[b.length];
}

// Нечёткий поиск марок в открытом ответе: как findByAliases, но прощает опечатки.
// aliases: { код: ['диспорт', 'dysport'] } — варианты строчными буквами, без пробелов.
// Регистр, ё/е, пробелы и знаки не важны; слово считается совпавшим, если отличается от варианта
// не больше чем на 1 букву (вариант 5-7 букв) или на 2 буквы (8 и больше); короче 5 букв — только точно.
// Слова проверяются и попарно слитно («дис порт»). Возвращает массив найденных кодов.
function fuzzyFindByAliases(text, aliases, codes) {
    let norm = String(text || '').toLowerCase().replace(/ё/g, 'е');
    let words = norm.split(/[^a-zа-я]+/).filter(function (w) { return w.length > 0; });
    let parts = words.slice();
    for (let i = 0; i + 1 < words.length; i++) parts.push(words[i] + words[i + 1]);
    let joined = words.join('');
    let found = [];
    for (let code of codes) {
        let list = aliases[code] || [];
        let hit = list.some(function (a) {
            // короткие варианты (дисп, дсп, д-т) — только целым словом или парой слов, не кусочком текста
            if (a.length >= 5 && joined.indexOf(a) > -1) return true;
            let tol = a.length >= 8 ? 2 : (a.length >= 5 ? 1 : 0);
            return parts.some(function (w) {
                return Math.abs(w.length - a.length) <= tol && levenshtein(w, a) <= tol;
            });
        });
        if (hit) found.push(code);
    }
    return found;
}
