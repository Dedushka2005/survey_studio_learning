"""Учебная анкета: цикл внутри цикла (магазины × товары).

Цель — проверить в SURVEYSTUDIO по статье KB scripts/2999 #S33 (шпаргалка, раздел 8, «Цикл внутри цикла»):
  1) выполняются ли собственные скрипты вопросов второго уровня (зонд в FREQ);
  2) глобальные «Перед показом» / «После ответа» на втором уровне (подстановки, skip, проверка);
  3) что дают Q.sourceQuestionNumber / Q.sourceAnswerCode / {answerText} на втором уровне;
  4) имена переменных второго уровня при CycleTemplateSeparator = 'xc'.

Тест 1 (02.12.2026, README): собственные скрипты второго уровня ВЫПОЛНЯЮТСЯ (вопреки KB); автоимя второго уровня
'FREQxcxc' -> в выгрузке оба места заполняются кодом внутренней итерации (FREQxc1xc1 у магазинов 1, 2, 3) —
выгрузка падает «Колонка … уже существует». Версия 2: всем вопросам второго уровня Подготовка ставит буквальное
имя через апостроф — nestedTemplate(): '<имя>xc<магазин>xc<товар>' + строки/слоты/OV, как setTemplates() из KB.

Запуск:  python3 surveys/learn_nested_cycle/build.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from ss_builder import Questionnaire, CYCLE_SEP, BLOCKING, NO_LOOP, OTHER_TXT  # noqa: E402

qnr = Questionnaire('Учебная: цикл в цикле', cycle_sep=CYCLE_SEP)
q, alist = qnr.q, qnr.alist

NOT_IN_LOOP = NO_LOOP | BLOCKING   # «Нигде» / «Ничего» — исключающий и не порождает итерацию

# Нумерация (коды списков — одна цифра, поэтому разрядность итераций — 1):
#   вне циклов     — 10, 90
#   внешний цикл   — 20…60  → копии «номер × 10 + магазин»: 201…203, 301…, 601…
#   внутренний     — 30…50  → «копия × 10 + товар»: 3011…3014 (FREQ, магазин 1, товары 1–4), 4023, 5034 …
SHOP, BUY, FREQ, RATE, IMPR, SPEND = 10, 20, 30, 40, 50, 60

q(SHOP, 'MultipleChoice', '<p>В каких магазинах вы покупали продукты за последнюю неделю?</p>', name='SHOP',
  comment='Выберите все подходящие варианты',
  AnswerList=alist('Магазины', {1: 'Магазин у дома', 2: 'Супермаркет', 3: 'Рынок',
                                9: 'Нигде из перечисленного'}, {9: NOT_IN_LOOP}))

# ---- внешний цикл (по магазинам): 20…60 ----
q(BUY, 'MultipleChoice', '<p>Что вы покупали: <b>{answerText}</b>?</p>', name='BUY',
  comment='Первый уровень: {answerText} — магазин итерации. Выберите все подходящие варианты',
  AnswerList=alist('Товары', {1: 'Молоко', 2: 'Хлеб', 3: 'Фрукты', 4: 'Сладости',
                              9: 'Ничего из этого'}, {9: NOT_IN_LOOP}))

# ---- внутренний цикл (по товарам этого магазина): 30…50 ----
# По KB собственные скрипты здесь не выполняются, но тест 1 показал обратное (зонды в FREQ и RATE).
# Основная логика пока — в глобальных скриптах (ниже).
DEBUG = '<p><font color="gray">{Отладка}</font></p>'

q(FREQ, 'SingleChoice', '<p>Как часто вы покупаете <b>{Товар}</b> в месте «{Магазин}»?</p>', name='FREQ',
  comment=DEBUG,
  AnswerList=alist('Частота', {1: 'Каждый день', 2: 'Несколько раз в неделю', 3: 'Раз в неделю',
                               4: 'Реже раза в неделю', 9: 'Другое (укажите)'}, {9: OTHER_TXT}),
  # ЗОНД: если надпись появится — собственные скрипты второго уровня всё-таки выполняются
  before="Q.text = '<p><b>!!! СОБСТВЕННЫЙ СКРИПТ ВОПРОСА ВЫПОЛНИЛСЯ</b></p>' + Q.text;")

q(RATE, 'Table_SingleChoice', '<p>Оцените <b>{Товар}</b> в месте «{Магазин}» по шкале от 1 до 5.</p>',
  name='RATE', comment=DEBUG + '<p>Не показывается, если в прошлом вопросе «Реже раза в неделю» '
                                '(глобальный скрипт).</p>',
  RowList=alist('Параметры', {1: 'Цена', 2: 'Качество', 3: 'Выбор'}),
  AnswerList=alist('Оценка 1-5', {1: '1', 2: '2', 3: '3', 4: '4', 5: '5'}),
  # ЗОНД «После ответа» второго уровня: одинаковые оценки во всех строках — ошибка
  after="""
let a = [1, 2, 3].map(function (r) { return Q.rows[r].getCheckedCode(); });
if (a[0] == a[1] && a[1] == a[2]) return error('Собственный скрипт «После ответа» второго уровня: оценки одинаковые.');
""")

q(IMPR, 'Text', '<p>Что бы вы улучшили: <b>{Товар}</b> в месте «{Магазин}»?</p>'
                '<p><font color="gray">Для проверки — {answerText} здесь даёт: «{answerText}»</font></p>',
  name='IMPR', comment=DEBUG + '<p>Меньше 3 символов — ошибка из глобального скрипта «После ответа».</p>')

# ---- снова внешний цикл (после внутреннего) ----
q(SPEND, 'Numeric', '<p>Сколько примерно вы потратили за неделю: <b>{answerText}</b>, руб.?</p>', name='SPEND',
  comment='Первый уровень: собственный скрипт после ответа (больше 100 000 — ошибка) должен работать.',
  AnswerNumberFrom=0, AnswerNumberTo=10000000,
  after="if (Q.openValueNum > 100000) return error('Больше 100 000 — проверка собственного скрипта "
        "первого уровня.');")

q(90, 'Information', '<p>Спасибо! Тест окончен.</p>', name='END')

# Подготовка: внешний цикл, затем для каждого магазина — внутренний цикл по копии BUY этого магазина.
# Диапазон внутреннего цикла — от копии FREQ до копии IMPR (по порядку в анкете).
qnr.preprocessing = f'''
// Вопросы второго уровня: номер исходного вопроса -> имя переменной
const NESTED_NAMES = {{ {FREQ}: 'FREQ', {RATE}: 'RATE', {IMPR}: 'IMPR' }};

questions.repeat({BUY}, {SPEND}, {SHOP});   // внешний: магазины

for (let S of Q{SHOP}.getAll()) {{
    if (S.settings.disableRepeat) continue;
    let s = S.code;
    let src = {BUY} * 10 + s;                                     // копия BUY этого магазина
    questions.repeat({FREQ} * 10 + s, {IMPR} * 10 + s, src);      // внутренний: товары

    for (let I of questions[src].getAll()) {{
        if (I.settings.disableRepeat) continue;
        for (let base in NESTED_NAMES)
            nestedTemplate(questions[(base * 10 + s) * 10 + I.code], NESTED_NAMES[base], s, I.code);
    }}
}}

// --------------------------------------------------------------------
// Функции — здесь, в Подготовке (как в KB #S33 и MCLAREN): видна ли тут «Функции» — не проверяли.

// Имя переменной вопроса второго уровня (как setTemplates()/getTemplate() из KB #S33, разделители наши):
// '<имя>xc<внешний код>xc<внутренний код>' + строка таблицы 'xr{{2}}' / слот '_{{1}}' / 'N', 'T' для полей ответа.
// Апостроф в начале — буквальный шаблон без автоподстановок: сама система ставит второму уровню 'ИМЯxcxc'
// и заполняет оба места внутренним кодом -> одинаковые имена у разных магазинов, выгрузка падает (тест 1).
// Апостроф понимает только основной шаблон: в OVN/OVT он остаётся в имени -> «Недопустимое имя переменной
// "'FREQxc1xc1_9T"» при выгрузке (тест 2) — там без апострофа.
function nestedTemplate(q, name, outer, inner) {{
    let t = name + 'xc' + outer + 'xc' + inner;
    q.outputColumnTemplate = "'" + t + nestedSuffix(q.type);
    q.outputColumnTemplateOVN = t + nestedSuffix(q.type, 'N');
    q.outputColumnTemplateOVT = t + nestedSuffix(q.type, 'T');
}}

function nestedSuffix(type, ov) {{
    let o = ov || '';
    switch (type) {{
        case QuestionTypeIds.SingleChoice:
        case QuestionTypeIds.Dropdown_SingleChoice:
            return ov ? '_{{1}}' + ov : '';
        case QuestionTypeIds.MultipleChoice:
        case QuestionTypeIds.Dropdown_MultipleChoice:
        case QuestionTypeIds.Ranking:
        case QuestionTypeIds.ClickTest_Text:
            return '_{{1}}' + o;
        case QuestionTypeIds.Table_Text:
        case QuestionTypeIds.Table_Numeric:
        case QuestionTypeIds.Table_Rating:
        case QuestionTypeIds.Table_Slider:
            return 'xr{{2}}' + o;
        case QuestionTypeIds.Table_SingleChoice:
        case QuestionTypeIds.MaxDiff:
            return ov ? 'xr{{2}}_{{1}}' + ov : 'xr{{2}}';
        case QuestionTypeIds.Table_MultipleChoice:
            return 'xr{{2}}_{{1}}' + o;
    }}
    return '';
}}
'''

qnr.global_functions = f'''
// Разбор номера вопроса цикла в цикле (коды списков — одна цифра):
//   3 цифры — первый уровень: номер × 10 + магазин;  4 цифры — второй: (номер × 10 + магазин) × 10 + товар
function cycleInfo(n) {{
    if (n >= 1000 && n < 10000) return {{ level: 2, base: n / 100 | 0, shop: (n / 10 | 0) % 10, item: n % 10 }};
    if (n >= 100 && n < 1000) return {{ level: 1, base: n / 10 | 0, shop: n % 10 }};
    return {{ level: 0, base: n }};
}}

function answerLabel(A) {{
    return A.settings.openValueTxt ? A.openValueTxt : A.text;
}}
'''

qnr.before_show = f'''
let c = cycleInfo(Q.number);
if (c.level >= 1) V['Магазин'] = answerLabel(Q{SHOP}[c.shop]);
if (c.level == 2) {{
    V['Товар'] = answerLabel(questions[{BUY} * 10 + c.shop][c.item]);
    V['Отладка'] = 'отладка: номер ' + Q.number + ', sourceQuestionNumber ' + Q.sourceQuestionNumber +
        ', sourceAnswerCode ' + Q.sourceAnswerCode + ', шаблон ' + Q.outputColumnTemplate;

    // RATE не показываем, если в FREQ этой же итерации «Реже раза в неделю»
    if (c.base == {RATE}) {{
        let freq = questions[({FREQ} * 10 + c.shop) * 10 + c.item];
        if (freq.isAnswered && freq[4].checked) return skip;
    }}
}}
'''

qnr.after_answer = f'''
let c = cycleInfo(Q.number);
if (c.level == 2 && c.base == {IMPR} && String(Q.openValueTxt || '').trim().length < 3)
    return error('Напишите хотя бы 3 символа (проверка из глобального скрипта «После ответа»).');
'''

if __name__ == '__main__':
    qnr.save(os.path.join(HERE, 'survey.json'))
