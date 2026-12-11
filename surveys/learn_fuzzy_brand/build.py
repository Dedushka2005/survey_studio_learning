"""Учебная анкета: распознать марку в «Другое» с опечатками и задать уточняющий вопрос.

Q1  — известные марки (5 в списке + 2 поля «Другое»).
SVC — служебный: в «Другое» узнана марка из словаря (Диспорт) — нечёткий поиск fuzzyFindByAliases().
Q2  — «А почему вы назвали <Марка>?» — только если марка узнана.
Q3  — показывается всем.

Запуск:  python3 surveys/learn_fuzzy_brand/build.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from ss_builder import Questionnaire, CYCLE_SEP, OTHER_TXT, FIXED  # noqa: E402

qnr = Questionnaire('Учебная: марка в «Другое» с опечатками', cycle_sep=CYCLE_SEP)
q, alist = qnr.q, qnr.alist

BRANDS = {1: 'Ботокс', 2: 'Ксеомин', 3: 'Релатокс', 4: 'Миотокс', 5: 'Ботулакс'}

# Что ищем в «Другое»: код -> (название для подстановки, варианты написания строчными без пробелов).
# Опечатки (Деспорт, Диспот, Дисспорт) ловит сам поиск, перечислять их не нужно.
TARGETS = {1: ('Диспорт', ['диспорт', 'dysport', 'disport'])}

q(10, 'MultipleChoice', 'Какие марки ботулотоксина вам известны?', name='Q1',
  comment='Выберите все подходящие варианты. Если знаете другие марки — впишите их',
  AnswerList=alist('Марки', {**BRANDS, 96: 'Другое (укажите)', 97: 'Другое (укажите)'},
                   {96: dict(OTHER_TXT, **FIXED), 97: dict(OTHER_TXT, **FIXED)}),
  flags={'RandomizeAnswers': True})

# Служебный вопрос отмечает себя сам (своим скриптом перед показом) — условие показа не задаём (шпаргалка, раздел 9)
q(9010, 'MultipleChoice', 'СЛУЖЕБНЫЙ: марка из словаря, вписанная в «Другое» Q1', name='SVC_Q1',
  AnswerList=alist('Марки в «Другое»', {c: name for c, (name, _) in TARGETS.items()}), before='''
Q.reset();
let codes = foundInOther(Q10, [96, 97]);
for (let c of codes) Q[c].checked = true;
V['Marka'] = codes.length > 0 ? Q[codes[0]].text : '';
return Q.isAnswered ? answered : skip;
''')

q(20, 'Text', 'А почему вы назвали {Marka}?', name='Q2',
  before='if (!Q9010.isAnswered) return skip;')

q(30, 'Text', 'Что для вас главное при выборе препарата ботулотоксина?', name='Q3')

aliases_js = ',\n        '.join(f'{c}: {list(a)!r}'.replace("'", '"') for c, (_, a) in TARGETS.items())
qnr.global_functions = f'''
// Марки из словаря, вписанные в поля «Другое» вопроса q (коды полей — otherCodes)
function foundInOther(q, otherCodes) {{
    let aliases = {{
        {aliases_js}
    }};
    let found = [];
    for (let c of otherCodes) {{
        if (!q.isChecked(c)) continue;
        for (let code of fuzzyFindByAliases(q[c].openValueTxt, aliases, {list(TARGETS)})) {{
            if (found.indexOf(code) === -1) found.push(code);
        }}
    }}
    return found;
}}
'''

if __name__ == '__main__':
    qnr.save(os.path.join(HERE, 'survey.json'))
