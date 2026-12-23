"""Библиотека для сборки анкет SURVEYSTUDIO в JSON (формат SS2EQN 2.4).

Пример:
    import sys, os
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools'))
    from ss_builder import Questionnaire, screen_if, OTHER_TXT

    qnr = Questionnaire('Моя анкета', screen_text='Спасибо, вы не подходите.')
    q, alist = qnr.q, qnr.alist
    q(1, 'SingleChoice', 'Ваш пол?', name='S1',
      AnswerList=alist('Пол', {1: 'Мужской', 2: 'Женский'}))
    q(2, 'Numeric', 'Ваш возраст?', name='S2', AnswerNumberFrom=0, AnswerNumberTo=120,
      after='if (Q.openValueInt < 18) return screenOut();')
    qnr.save('my_survey.json')

Общие JS-функции (screenOut, refuseOut, numRow, showRowsWhere, …) лежат в tools/ss_lib.js
и автоматически добавляются в раздел «Функции» анкеты.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
JS_LIB = os.path.join(TOOLS_DIR, 'ss_lib.js')

DEFAULT_SCREEN_TEXT = ('Благодарим вас за уделенное время! К сожалению, по условиям исследования '
                       'вы не можете принять в нем участие.')
DEFAULT_REFUSE_TEXT = 'Благодарим вас за уделенное время! До свидания.'
DEFAULT_OVERQUOTA_TEXT = ('К сожалению, мы уже набрали достаточное число участников. '
                          'Будем рады Вашему участию в других наших исследованиях!')
INVALID_LINK_TEXT = 'Ссылка на опрос недействительна. Пожалуйста, воспользуйтесь ссылкой из приглашения.'

# Служебный Rid: номер респондента из поля «Rid» базы контактов (персональные ссылки, tools/make_links.py).
# Нет контакта -> не пускаем; в тестировании без базы вопрос пропускается.
RID_SCRIPT = '''if (Q.isAnswered) return answered;
let rid = typeof contact !== 'undefined' && contact && contact.data ? Number(contact.data['Rid']) : NaN;
if (rid > 0) {
    Q.openValueNum = rid;
    return answered;
}
if (isTesting() || isValidation()) return skip;
return exit(__INVALID_LINK_TEXT__);'''

# Часто используемые наборы флагов варианта ответа / строки
OTHER_TXT = {'OpenValueTxt': True}                    # «Другое (укажите)»
OTHER_NUM = {'OpenValueNum': True}                    # поле для числа
BLOCKING = {'Blocking': True}                         # исключающий («Затрудняюсь ответить»)
FIXED = {'DisableReordering': True}                   # не перемешивать
NO_LOOP = {'DisableRepeat': True}                     # не использовать в циклах
OPT_ROW = {'CustomRowValidation': True}               # строка таблицы необязательна
SWAP_TABLE = {'SwapRowsAndColumns': True}             # «Перевернуть таблицу» (Опции): строки <-> столбцы на экране
OTHER_ROW = {'OpenValueTxt': True, 'AllowEmptyOpenValue': True, 'DisableReordering': True}
# строка «Другое (укажите)» в таблице с выбором: необязательная, с текстом, не перемешивается;
# в вопросе после ответа (save() проверяет): один ответ — 'return otherChoiceRow(Q, 96);',
# несколько ответов — 'return requireChoiceRowText(Q, 96);' (галочку респондент снимает сам)
OTHER_CHOICE_ROW = OTHER_ROW | OPT_ROW


# Копии вопроса по категориям: номер категории — через «x», а не «_» (соглашение 31.10.2026,
# шпаргалка, раздел 8): Q9x1, Q10x1 (строки таблицы — Q10x1xr3), цикл Q11x1 (в выгрузке Q11x1xc6_1), SVC11x1.
CAT_SEP = 'x'
# Разделитель итерации цикла (CycleTemplateSeparator): система сама дописывает код итерации к шаблону
# вопроса внутри questions.repeat — Q11x1 -> Q11x1xc6_1, как строку таблицы через «xr». Поэтому {3} в
# шаблоне не пишем: с ним итерация в имени дважды (HCP, Aesthetics v2: Q11_1_6.6_1). Соглашение 31.10.2026.
CYCLE_SEP = 'xc'


# Цикл внутри цикла (шпаргалка, раздел 8): имена вопросов второго уровня задаём в «Подготовке» сами — автоимена
# системы ('FREQxcxc', оба места = внутренний код) совпадают у разных внешних итераций и ломают выгрузку.
# Вставить в qnr.preprocessing (функции — в самой Подготовке, как в KB #S33), после каждого внутреннего repeat вызвать
#   nestedTemplateLater(questions[номер], 'FREQ', внешний_код, внутренний_код)   (временное имя tmpFREQ…),
# а после ВСЕХ repeat — nestedTemplatesApply()  ->  FREQxc1xc3, FREQxc1xc3_9T,
#   RATExc1xc3xr2 (✅ выгрузка, тест 3 surveys/learn_nested_cycle, 02.12.2026).
# Апостроф (буквальный шаблон) — только в основном шаблоне: в OVN/OVT он остаётся в имени и выгрузка падает.
# CSS анкеты: переносы строк '\n' в тексте error() (без него — одной строкой, <br> показывается как есть).
# ✅ Migraine (15.12.2026, в поле): работает пара селекторов — с пробелом (kb/cawi_3014) и без; с одним селектором
# переносы у пользователя не работали (21.12.2026). Текст — ровно как в системе, без комментария (сверка выгрузки).
ERROR_CSS = """[data-part='alert'] [data-alert='error'],
[data-part='alert'][data-alert='error'] {
    white-space: pre-line;
}
"""

# TODO (решение пользователя 16.12.2026): в следующей анкете с циклом в цикле проверить прямой nestedTemplate()
# без nestedTemplateLater/nestedTemplatesApply (обёртка, видимо, лишняя — шпаргалка, раздел 8); по итогам упростить.
NESTED_TEMPLATE_JS = """
// Анкета с циклом в цикле — БЕЗ флага GenerateQuestionVariableByTemplate (система 1.4.1, 15.12.2026): с ним repeat()
// падает «Вопрос с шаблоном ИМЯxc1xc1 встречается в анкете более одного раза» (шпаргалка, раздел 8).
// nestedTemplateLater — временное имя сразу после repeat, настоящие — nestedTemplatesApply() после всех repeat.
function nestedTemplateLater(q, name, outer, inner) {
    nestedTemplate(q, 'tmp' + name, outer, inner);
    (nestedTemplateLater.pending = nestedTemplateLater.pending || []).push([q.number, name, outer, inner]);
}

function nestedTemplatesApply() {
    for (let x of nestedTemplateLater.pending || []) nestedTemplate(questions[x[0]], x[1], x[2], x[3]);
}

function nestedTemplate(q, name, outer, inner) {
    let t = name + 'xc' + outer + 'xc' + inner;
    q.outputColumnTemplate = "'" + t + nestedSuffix(q.type);
    q.outputColumnTemplateOVN = t + nestedSuffix(q.type, 'N');
    q.outputColumnTemplateOVT = t + nestedSuffix(q.type, 'T');
}

function nestedSuffix(type, ov) {
    let o = ov || '';
    switch (type) {
        case QuestionTypeIds.SingleChoice:
        case QuestionTypeIds.Dropdown_SingleChoice:
            return ov ? '_{1}' + ov : '';
        case QuestionTypeIds.MultipleChoice:
        case QuestionTypeIds.Dropdown_MultipleChoice:
        case QuestionTypeIds.Ranking:
        case QuestionTypeIds.ClickTest_Text:
            return '_{1}' + o;
        case QuestionTypeIds.Table_Text:
        case QuestionTypeIds.Table_Numeric:
        case QuestionTypeIds.Table_Rating:
        case QuestionTypeIds.Table_Slider:
            return 'xr{2}' + o;
        case QuestionTypeIds.Table_SingleChoice:
        case QuestionTypeIds.MaxDiff:
            return ov ? 'xr{2}_{1}' + ov : 'xr{2}';
        case QuestionTypeIds.Table_MultipleChoice:
            return 'xr{2}_{1}' + o;
    }
    return '';
}
"""

def cat_name(base, cat, tail=''):
    """Имя копии вопроса для категории: cat_name('Q9', 1) -> 'Q9x1', cat_name('Q15', 2, '_FROM') -> 'Q15x2_FROM'.

    «_» в выгрузке уже занят: слот множественного выбора (Q9_3), итерация цикла (Q11_19.19), и
    Q9_1_3 не отличить от «вопрос Q9_1, слот 3» и «вопрос Q9, категория 1, слот 3» без анкеты.
    С «x» имя категории читается однозначно и в ADL (ADLStudio, SAV2Convert, SS2ADL).
    """
    return f'{base}{CAT_SEP}{cat}{tail}'


# ----------------------------------------------------------------- HTML текстов
# Рамка (клинический случай / профиль пациента на экране вопроса; MAF W3 NMRL, MM, DERM, 21.12.2026)
BOX_STYLE = 'border:1px solid #8a8a8a; border-radius:6px; padding:0 14px; margin:10px 0;'
UL_STYLE = 'margin:4px 0 8px 0; padding-left:22px;'


def p(*parts):
    """Абзацы: p('a', 'b') -> '<p>a</p><p>b</p>'."""
    return ''.join(f'<p>{x}</p>' for x in parts)


def ul(*items):
    """Маркированный список вместо «•» из ТЗ."""
    return f'<ul style="{UL_STYLE}">' + ''.join(f'<li>{x}</li>' for x in items) + '</ul>'


def box(html):
    """Текст в рамке."""
    return f'<div style="{BOX_STYLE}">{html}</div>'


def js_str(text):
    """Строка Python -> строковый литерал JavaScript."""
    return json.dumps(text, ensure_ascii=False)


def _checked_any(codes):
    return ' || '.join(f'Q.isChecked({c})' for c in codes)


def screen_if(codes):
    """Скрипт после ответа: скринаут («Скрининг»), если выбран один из кодов."""
    return f'if ({_checked_any(codes)}) return screenOut();'


def refuse_if(codes):
    """Скрипт после ответа: завершение при отказе («Завершено»), если выбран один из кодов."""
    return f'if ({_checked_any(codes)}) return refuseOut();'


def action(atype, condition=None, n1=None, t1=None, n2=None, t2=None):
    """Действие перед показом / после ответа (ActionType см. в шпаргалке)."""
    a = {'ActionType': atype}
    if condition:
        a['Condition'] = condition
    for key, value in (('ActionVarLong1', n1), ('ActionVarTxt1', t1),
                       ('ActionVarLong2', n2), ('ActionVarTxt2', t2)):
        if value is not None:
            a[key] = value
    return a


def common_functions(screen_text=DEFAULT_SCREEN_TEXT, refuse_text=DEFAULT_REFUSE_TEXT):
    """Текст общей JS-библиотеки с подставленными текстами завершения."""
    with open(JS_LIB, encoding='utf-8') as f:
        js = f.read()
    return js.replace('__SCREEN_TEXT__', js_str(screen_text)).replace('__REFUSE_TEXT__', js_str(refuse_text))


class Questionnaire:
    def __init__(self, name, screen_text=DEFAULT_SCREEN_TEXT, refuse_text=DEFAULT_REFUSE_TEXT,
                 questionnaire_flags=None, survey_flags=None, cycle_sep=None):
        self.name = name
        # Разделитель итерации цикла в именах переменных (новые анкеты — CYCLE_SEP, «xc»). None — поле в JSON
        # не пишем, у системы по умолчанию «.»: так собраны HCP и Aesthetics v2 (с {3} в шаблонах циклов), и
        # имена их колонок в поле менять нельзя.
        self.cycle_sep = cycle_sep
        self.screen_text = screen_text
        self.refuse_text = refuse_text
        # по умолчанию: автоформирование имён переменных и новый сервис опросов («Запускать опрос в новой веб-дате»)
        self.questionnaire_flags = {'AddSubstitutionsToTemplates': True, 'RunInNewService': True}
        self.questionnaire_flags.update(questionnaire_flags or {})
        # номера вопросов показываем, коды ответов скрываем
        self.survey_flags = {'HideQuestionNumbers': False, 'HideAnswerCodes': True}
        self.survey_flags.update(survey_flags or {})
        self.global_functions = ''   # функции конкретной анкеты (добавляются после общих)
        self.preprocessing = ''      # скрипт «Подготовка»
        self.postprocessing = ''     # скрипт «Обработка»
        self.before_show = ''        # глобальный «Перед показом»
        self.after_answer = ''       # глобальный «После ответа»
        self.css = ''
        self.questions = []
        self.answer_lists = {}

    # ------------------------------------------------------------------ списки
    def alist(self, name, items, flags=None, lst_type='Common'):
        """Список вариантов ответа / строк. Повторный вызов с тем же именем вернёт имя.

        items: dict {код: текст} или список пар; flags: {код: {флаг: True}}.
        """
        if name in self.answer_lists:
            return name
        flags = flags or {}
        pairs = list(items.items()) if isinstance(items, dict) else list(items)
        self.answer_lists[name] = {
            'Name': name,
            'Type': lst_type,
            'AnswerItems': [
                {'OrderIdx': i + 1, 'Code': code, 'Text': text, 'ExportedFlags': flags.get(code, {})}
                for i, (code, text) in enumerate(pairs)
            ],
        }
        return name

    # ----------------------------------------------------------------- вопросы
    def q(self, number, qtype, text, name=None, comment=None, flags=None, survey_flags=None,
          before=None, after=None, client=None, before_actions=None, after_actions=None, **props):
        """Добавить вопрос в конец анкеты.

        name — имя переменной в массиве; before/after — скрипты перед показом / после ответа;
        client — скрипт во время показа (выполняется в браузере, API системы недоступен);
        props — любые свойства вопроса из формата файла (AnswerList, RowList, Condition, …).
        """
        item = {
            'OrderIdx': len(self.questions) + 1,
            'Number': number,
            'Text': text,
            'QuestionType': qtype,
            'ExportedQuestionFlags': flags or {},
            'ExportedSurveyFlags': survey_flags or {},
        }
        if name:
            item['OutputColumnTemplate'] = name
        if comment:
            item['Comment'] = comment
        if before:
            item['ScriptBeforeShow'] = before.strip()
        if after:
            item['ScriptAfterAnswer'] = after.strip()
        if client:
            item['ScriptClientSide'] = client.strip()
        for key, acts in (('BeforeShowActions', before_actions), ('AfterAnswerActions', after_actions)):
            if acts:
                item[key] = [dict(a, OrderIdx=i + 1) for i, a in enumerate(acts)]
        item.update(props)
        self.questions.append(item)
        return item

    # ------------------------------------------------- стандартные служебные элементы
    def add_rid(self, number=10, invalid_link_text=INVALID_LINK_TEXT):
        """Служебный вопрос Rid — вызывать ПЕРВЫМ, до остальных вопросов (номер меньше первого вопроса)."""
        return self.q(number, 'Numeric', '<p>СЛУЖЕБНЫЙ: Rid (номер респондента из базы контактов)</p>',
                      name='Rid', AnswerNumberFrom=1, AnswerNumberTo=99999,
                      before=RID_SCRIPT.replace('__INVALID_LINK_TEXT__', js_str(invalid_link_text)))

    def add_contact_choice(self, number, name, field, answers, title=None, list_name=None,
                           invalid_link_text=INVALID_LINK_TEXT):
        """Служебный «Единственный выбор» из поля базы контактов (код ответа = значение поля), например тип
        интервью для квот: add_contact_choice(11, 'Type', 'type', {1: 'Личный опрос', 2: 'CAWI'}).
        Нет контакта / неизвестное значение -> не пускаем; в тестировании без базы вопрос пропускается."""
        script = (
            'if (Q.isAnswered) return answered;\n'
            f"let v = typeof contact !== 'undefined' && contact && contact.data ? Number(contact.data[{js_str(field)}]) : NaN;\n"
            'if (v > 0 && v in Q) {\n'
            '    Q[v].checked = true;\n'
            '    return answered;\n'
            '}\n'
            'if (isTesting() || isValidation()) return skip;\n'
            f'return exit({js_str(invalid_link_text)});')
        title = title or f'<p>СЛУЖЕБНЫЙ: {name} (поле «{field}» из базы контактов)</p>'
        return self.q(number, 'SingleChoice', title, name=name,
                      AnswerList=self.alist(list_name or name, answers), before=script)

    def add_overquota_text(self, text=DEFAULT_OVERQUOTA_TEXT):
        """Скрипт «Обработка»: свой текст при срабатывании квоты (дописывается к self.postprocessing)."""
        js = ('if (interview.result == InterviewResult.Overquoting) {\n'
              f'    return exit({js_str(text)});\n}}')
        self.postprocessing = (self.postprocessing.rstrip() + '\n\n' + js).strip()

    # ------------------------------------------------------------------ сборка
    def to_dict(self):
        functions = common_functions(self.screen_text, self.refuse_text).strip()
        if self.global_functions.strip():
            functions += '\n\n// ===== Функции этой анкеты =====\n\n' + self.global_functions.strip()
        data = {
            'Magic': 'SS2EQN',
            'Version': '2.4',
            'Name': self.name,
            'ExportedQuestionnaireFlags': self.questionnaire_flags,
            'ExportedSurveyFlags': self.survey_flags,
            'ScriptGlobalFunctions': functions,
        }
        if self.cycle_sep:
            # Новые анкеты (с разделителем цикла) — свойства выгрузки, как договорились 15.12.2026 (шпаргалка, раздел 8):
            # множественный выбор — категориальный, «Автоматически формировать имена» (AddSubstitutionsToTemplates),
            # разделители: ответ «_», строка «xr», цикл «xc». Анкеты в поле (без cycle_sep) не трогаем.
            data['MultipleChoiceExportMode'] = 1
            data['ColumnCodeTemplateSeparator'] = '_'
            data['RowCodeTemplateSeparator'] = 'xr'
            data['CycleTemplateSeparator'] = self.cycle_sep
        css = self.css
        if self.cycle_sep and ERROR_CSS.strip() not in css:   # новые анкеты: переносы \n в тексте error()
            css = ERROR_CSS + css
        for key, value in (('ScriptPreProcessing', self.preprocessing),
                           ('ScriptPostProcessing', self.postprocessing),
                           ('ScriptBeforeShow', self.before_show),
                           ('ScriptAfterAnswer', self.after_answer),
                           ('ScriptCSS', css)):
            if value.strip():
                data[key] = value.strip()
        data['Questions'] = self.questions
        data['AnswerLists'] = list(self.answer_lists.values())
        self.resolve_macros(data)
        return data

    @staticmethod
    def resolve_macros(data):
        """Подстановки {ИМЯ.96T} -> {Q<номер>.96T}.

        SURVEYSTUDIO понимает в подстановках только системный номер вопроса ({Q12100.96T}), а не имя шаблона
        (подтверждено на тесте). В текстах можно писать имя — здесь оно заменяется на номер.
        Ссылка {Q<номер>…} на несуществующий вопрос — ошибка.
        """
        import re
        by_name = {x['OutputColumnTemplate']: x['Number'] for x in data['Questions']
                   if x.get('OutputColumnTemplate') and '{' not in x['OutputColumnTemplate']}
        numbers = {x['Number'] for x in data['Questions']}
        problems = []

        def fix(text, where):
            def repl(m):
                name, rest = m.group(1), m.group(2) or ''
                if name in by_name:
                    return '{Q%d%s}' % (by_name[name], rest)
                num = re.fullmatch(r'Q(\d+)', name)
                if num and int(num.group(1)) not in numbers:
                    problems.append(f'{where}: подстановка {{{name}{rest}}} — нет такого вопроса')
                return m.group(0)
            return re.sub(r'\{([A-Za-z]\w*)((?:\.[0-9A-Za-z]+)*)\}', repl, text)

        for x in data['Questions']:
            for key in ('Text', 'Comment'):
                if x.get(key):
                    x[key] = fix(x[key], f"Q{x['Number']} {key}")
        for lst in data['AnswerLists']:
            for item in lst['AnswerItems']:
                if item.get('Text'):
                    item['Text'] = fix(item['Text'], f"список «{lst['Name']}»")
        assert not problems, '\n'.join(problems)

    def validate(self, data):
        # соглашение: в каждой анкете служебный Rid и свой текст при квоте (add_rid / add_overquota_text)
        if not any(x.get('OutputColumnTemplate') == 'Rid' for x in data['Questions']):
            print('ВНИМАНИЕ: нет служебного вопроса Rid (qnr.add_rid())')
        if 'Overquoting' not in data.get('ScriptPostProcessing', ''):
            print('ВНИМАНИЕ: нет текста при срабатывании квоты (qnr.add_overquota_text())')
        numbers = [x['Number'] for x in data['Questions']]
        dup = {n for n in numbers if numbers.count(n) > 1}
        assert not dup, f'повторяются номера вопросов: {sorted(dup)}'
        names = [x['OutputColumnTemplate'].lower() for x in data['Questions'] if x.get('OutputColumnTemplate')]
        dup = {n for n in names if names.count(n) > 1}
        assert not dup, f'повторяются имена переменных: {sorted(dup)}'
        lists = {a['Name'] for a in data['AnswerLists']}
        for x in data['Questions']:
            for key in ('AnswerList', 'RowList', 'ColumnList'):
                if key in x:
                    assert x[key] in lists, f"Q{x['Number']}: нет списка «{x[key]}»"
        for a in data['AnswerLists']:
            codes = [i['Code'] for i in a['AnswerItems']]
            assert len(codes) == len(set(codes)), f"список «{a['Name']}»: повторяются коды"
        self.check_other_choice_rows(data)
        self.check_cycle_templates(data)
        self.check_question_names(data)
        self.check_references(data)
        self.check_js_syntax(data)
        self.check_multilingual_text(data)

    @staticmethod
    def check_other_choice_rows(data):
        """Таблица с выбором и строкой «Другое (укажите)»: нужна необязательная строка (OTHER_CHOICE_ROW) и
        скрипт после ответа — otherChoiceRow(Q, код) для одного ответа (радиокнопку иначе не снять),
        requireChoiceRowText(Q, код) для нескольких ответов (галочку снимают сами)."""
        lists = {a['Name']: a for a in data['AnswerLists']}
        problems = []
        for x in data['Questions']:
            if x['QuestionType'] not in ('Table_SingleChoice', 'Table_MultipleChoice') or not x.get('RowList'):
                continue
            for item in lists[x['RowList']]['AnswerItems']:
                fl = item.get('ExportedFlags', {})
                if not fl.get('OpenValueTxt'):
                    continue
                code = item['Code']
                func = 'otherChoiceRow' if x['QuestionType'] == 'Table_SingleChoice' else 'requireChoiceRowText'
                if f'{func}(Q, {code})' not in (x.get('ScriptAfterAnswer') or ''):
                    problems.append(f"Q{x['Number']}: строка {code} «Другое» — добавьте после ответа "
                                    f"return {func}(Q, {code});")
                if not (fl.get('AllowEmptyOpenValue') and fl.get('CustomRowValidation')):
                    problems.append(f"Q{x['Number']}: строка {code} «Другое» должна быть необязательной "
                                    f"(флаги OTHER_CHOICE_ROW)")
        assert not problems, '\n'.join(problems)

    @staticmethod
    def check_references(data):
        """Проверить, что вопросы, упомянутые в скриптах и условиях, существуют.

        В скриптах допустимы Q<номер> и имена шаблонов (флаг GenerateQuestionVariableByTemplate),
        в условиях (язык выражений) — только Q<номер>.
        """
        import re
        numbers = {x['Number'] for x in data['Questions']}
        by_name = data.get('ExportedQuestionnaireFlags', {}).get('GenerateQuestionVariableByTemplate')
        names = {x['OutputColumnTemplate'] for x in data['Questions']
                 if by_name and x.get('OutputColumnTemplate') and '{' not in x['OutputColumnTemplate']}
        all_names = {x['OutputColumnTemplate'] for x in data['Questions']
                     if x.get('OutputColumnTemplate') and re.fullmatch(r'Q[A-Za-z]\w*', x['OutputColumnTemplate'])}
        problems = []

        def known(token):
            if token in names:
                return True
            m = re.fullmatch(r'Q(\d+)', token)
            # номера вопросов циклов создаются при запуске — их не проверить
            return bool(m) and (int(m.group(1)) in numbers or len(m.group(1)) > 6)

        scripts = [('Функции', data.get('ScriptGlobalFunctions', '')),
                   ('Подготовка', data.get('ScriptPreProcessing', '')),
                   ('Обработка', data.get('ScriptPostProcessing', ''))]
        for x in data['Questions']:
            for key in ('ScriptBeforeShow', 'ScriptAfterAnswer'):
                if x.get(key):
                    scripts.append((f"Q{x['Number']} {key}", x[key]))
        for where, code in scripts:
            code = re.sub(r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`[^`]*`|//[^\n]*", '', code)
            for token in set(re.findall(r'\b([QS]\d\w*)\b', code)):
                if not known(token):
                    problems.append(f'{where}: неизвестный вопрос {token}')
            if not by_name:   # имя шаблона без флага — в скрипте не переменная
                for token in set(re.findall(r'\b([A-Za-z]\w*)\b', code)) & all_names:
                    problems.append(f'{where}: имя вопроса {token} без флага GenerateQuestionVariableByTemplate '
                                    f'— писать Q<номер>')
        for x in data['Questions']:
            conds = [x.get('Condition') or '']
            conds += [a.get('Condition') or '' for k in ('BeforeShowActions', 'AfterAnswerActions')
                      for a in x.get(k, [])]
            for cond in conds:
                for num in re.findall(r'\bQ(\d+)', cond):
                    if int(num) not in numbers:
                        problems.append(f"Q{x['Number']} условие: нет вопроса Q{num}")
        assert not problems, '\n'.join(problems)

    @staticmethod
    def check_cycle_templates(data):
        """С разделителем цикла (CycleTemplateSeparator) {3} в шаблоне — дубль итерации в имени.

        Система сама дописывает код итерации через разделитель; {3} поставил бы его второй раз
        (Q11x1_6xc6_1). Без разделителя (старые анкеты в поле) не проверяем: там {3} уже в данных.
        """
        if not data.get('CycleTemplateSeparator'):
            return
        bad = [f"Q{x['Number']} {x['OutputColumnTemplate']}" for x in data['Questions']
               if '{3}' in (x.get('OutputColumnTemplate') or '')]
        assert not bad, ('шаблон цикла без {3} — итерацию система допишет сама через «%s» '
                         '(шпаргалка, раздел 8): %s' % (data['CycleTemplateSeparator'], ', '.join(bad)))

    @staticmethod
    def check_question_names(data):
        """В своих именах номер части — через «x», не через «_» перед цифрой: S1x1, Q7x1, Q15x1_FROM.

        «_» с цифрой в выгрузке значит слот множественного выбора (Q7_3), и ADLStudio схлопывает
        S1_1, S1_2 в один вопрос S1 (решение пользователя 14.12.2026: любой вопрос анкеты, и копия
        по категории, и подвопрос «S1.1»). Хвосты без цифр (_FROM, _RANK, _96T) можно. Проверяем, как
        и {3}, только новые анкеты (с CycleTemplateSeparator): у анкет в поле имена — колонки данных.
        """
        if not data.get('CycleTemplateSeparator'):
            return
        bad = [f"Q{x['Number']} {x['OutputColumnTemplate']}" for x in data['Questions']
               if re.search(r'_\d', x.get('OutputColumnTemplate') or '')]
        assert not bad, ('номер в имени вопроса — через «x», не «_» (S1_1 -> S1x1, cat_name(); '
                         'шпаргалка, раздел 8): %s' % ', '.join(bad))

    @staticmethod
    def check_multilingual_text(data):
        """Многоязычная анкета: присвоение .text в скриптах падает в системе («Unable to edit text in a
        multilingual survey») — нужны editText / setTexts / rewrapText из ss_lib.js и const LANGS в «Функциях»."""
        if len(data.get('SupportedLanguages') or []) < 2:
            return
        scripts = [(k, data.get(k, '')) for k in ('ScriptPreProcessing', 'ScriptPostProcessing',
                                                  'ScriptBeforeShow', 'ScriptAfterAnswer')]
        scripts += [(f"Q{x['Number']} {k}", x[k]) for x in data['Questions']
                    for k in ('ScriptBeforeShow', 'ScriptAfterAnswer') if x.get(k)]
        bad = [name for name, body in scripts if re.search(r'\.text\s*=(?!=)', body or '')]
        funcs = data.get('ScriptGlobalFunctions', '')
        if not re.search(r'\bLANGS\s*=', funcs):
            bad.append('Функции: нет const LANGS = [Language.ru, …]')
        assert not bad, ('многоязычная анкета, .text менять нельзя (editText/setTexts): ' + '; '.join(bad))

    @staticmethod
    def check_js_syntax(data):
        """Проверить синтаксис всех скриптов через Node.js (если он установлен)."""
        node = shutil.which('node')
        if not node:
            print('Node.js не найден — синтаксис скриптов не проверен')
            return
        scripts = [('Функции', data.get('ScriptGlobalFunctions', ''), False)]
        for key in ('ScriptPreProcessing', 'ScriptPostProcessing'):
            scripts.append((key, data.get(key, ''), False))
        for key in ('ScriptBeforeShow', 'ScriptAfterAnswer'):
            scripts.append(('глобальный ' + key, data.get(key, ''), True))
        for x in data['Questions']:
            for key in ('ScriptBeforeShow', 'ScriptAfterAnswer', 'ScriptClientSide'):
                if x.get(key):
                    scripts.append((f"Q{x['Number']} {key}", x[key], True))
        checker = ("const s=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));let bad=0;"
                   "for(const [n,b,w] of s){try{new Function(w?'Q':'',b)}catch(e){bad++;"
                   "console.log('Ошибка синтаксиса: '+n+': '+e.message)}}process.exit(bad?1:0)")
        with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False, encoding='utf-8') as f:
            json.dump(scripts, f, ensure_ascii=False)
            path = f.name
        try:
            res = subprocess.run([node, '-e', checker, path], capture_output=True, text=True)
        finally:
            os.unlink(path)
        if res.returncode != 0:
            raise AssertionError(res.stdout + res.stderr)

    def save(self, path):
        data = self.to_dict()
        self.validate(data)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print(f'{path}: {len(self.questions)} вопросов, {len(self.answer_lists)} списков ответов, '
              f'скрипты проверены')
        return data
