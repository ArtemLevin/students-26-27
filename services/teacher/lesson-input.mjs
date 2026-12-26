// Read-only boundary between untrusted TeX, teacher choices and the v2 publisher.
import {isCalendarDate} from '../../pipeline/student/contract.mjs';
import {assertEvidenceAnchors, validateLessonPublicationIntentData} from '../../pipeline/student/publication-contract.mjs';
import {renderPage} from '../../pipeline/student/publish/pdf-page.mjs';
import {parseMarker} from '../homework/ui/source.mjs';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(value, required, optional = []) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    required.every(k => Object.hasOwn(value, k)) &&
    Object.keys(value).every(k => required.includes(k) || optional.includes(k)),
    'Проверьте состав полей занятия');
}

function line(value, max, label) {
  check(typeof value === 'string' && value.trim() && value.length <= max &&
    !/[\u0000-\u001f\u007f]/u.test(value), 'Проверьте поле «' + label + '»');
  return value.trim();
}

function date(value) {
  check(isCalendarDate(value) && value.startsWith('20'), 'Проверьте дату занятия');
  return value;
}

function skills(items, catalog) {
  check(Array.isArray(items) && items.length <= 100, 'Проверьте список компетенций');
  const seen = new Set();
  return items.map(item => {
    fields(item, ['competencyId', 'relation', 'basis']);
    const {competencyId, relation} = item;
    check(catalog.ids.has(competencyId), 'Компетенция отсутствует в каталоге');
    check(!seen.has(competencyId), 'Компетенция указана дважды');
    seen.add(competencyId);
    check(['touched', 'practiced'].includes(relation), 'Допустим только охват компетенций');
    return {competencyId, relation, basis: line(item.basis, 2000, 'Основание')};
  });
}

// Read only standalone comment lines. Never interpret macros or execute TeX.
function metadata(text) {
  const lines = text.split(/\r?\n/);
  const hits = [];
  for (const [i, row] of lines.entries()) {
    if (/^\s*%+\s*LESSON_METADATA_/.test(row)) hits.push(i);
  }
  if (!hits.length) return null;
  const [a,b] = hits;
  check(hits.length === 2 && /^\s*%\s*LESSON_METADATA_BEGIN\s*$/.test(lines[a]) &&
    /^\s*%\s*LESSON_METADATA_END\s*$/.test(lines[b]), 'Проверьте границы блока занятия');
  const body = lines.slice(a+1,b).map(row => {
    check(/^\s*%/.test(row), 'Строка блока должна начинаться с %');
    return row.replace(/^\s*% ?/, '');
  }).join('\n');
  check(Buffer.byteLength(body) <= 65536, 'Блок занятия превышает 64 КиБ');
  let data;
  try { data = JSON.parse(body); } catch { throw Error('Некорректный JSON занятия'); }
  fields(data, ['version','studentId','lessonDate','title','skills']);
  check(data.version === 1, 'Неподдерживаемая версия блока занятия');
  return data;
}

// Supply context from the selected cabinet on the server, never from form fields.
export function previewLesson(bytes, {studentId, subject, catalog}, form = {}) {
  check(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= 25000000,
    'Проверьте размер TeX');
  const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
  check(!text.includes('\0'), 'Недопустимый формат TeX');
  check(/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(studentId) &&
    ['math','physics','chemistry'].includes(subject) && catalog?.ids instanceof Set &&
    (!catalog.data?.studentId || catalog.data.studentId === studentId), 'Проверьте кабинет и каталог');
  fields(form, [], ['lessonDate','title','skills']);
  const data = metadata(text);
  if (data) check(data.studentId === studentId, 'Ученик в TeX отличается от выбранного');

  // Leave the public HAOS block intact. Its full assignment validation remains with HAOS.
  let haos;
  try { haos = parseMarker(text); } catch { throw Error('Проверьте блок HAOS'); }
  const dates = new Set();
  if (haos) {
    check(haos.type === 'checklist' && typeof haos.assignmentId === 'string',
      'Требуется публичный чек-лист HAOS');
    const match = /^([a-z0-9_]+)\/(\d{4}-\d\d-\d\d)(?:-([a-z0-9_-]+))?$/.exec(haos.assignmentId);
    check(match && match[1] === studentId, 'Проверьте ученика в HAOS');
    const plan = haos.input?.plan;
    check([haos.subject, plan?.subject, match[3]].every(s => s == null || s === subject),
      'Предмет HAOS отличается от выбранного');
    check([haos.input?.teacherKey, plan?.studentKey, plan?.checklistId].every(v => v == null),
      'Закрытые данные HAOS в исходнике');
    dates.add(date(match[2]));
  }
  if (data) dates.add(date(data.lessonDate));
  if (Object.hasOwn(form,'lessonDate')) dates.add(date(form.lessonDate));
  check(dates.size <= 1, 'Даты занятия расходятся');
  const original = data ? skills(data.skills, catalog) : [];
  const title = data ? line(data.title, 160, 'Тема') : null;
  return {studentId, lessonDate: [...dates][0] ?? null,
    title: Object.hasOwn(form,'title') ? line(form.title,160,'Тема') : title,
    skills: Object.hasOwn(form,'skills') ? skills(form.skills,catalog) : original,
    source: data ? 'tex' : 'manual', hasHaos: !!haos};
}

// Rebuild from the original upload and validated choices. Never trust a client-supplied intent.
export function prepareLesson(bytes, context, form, {confirmed, allowEmpty = false, ktpMatches = []} = {}) {
  const draft = previewLesson(bytes, context, form);
  check(confirmed === true, 'Подтвердите данные занятия');
  check(draft.title && draft.lessonDate, 'Укажите тему и дату');
  check(draft.skills.length || allowEmpty === true, 'Подтвердите публикацию без новых отметок');
  check(context.plan?.studentId === draft.studentId && Array.isArray(context.plan.lessons),
    'Проверьте план ученика');
  const intent = validateLessonPublicationIntentData({
    version: 1, studentId: draft.studentId, lessonDate: draft.lessonDate,
    topics: [draft.title], actualSummary: draft.title, ktpMatches,
    outcomes: draft.skills.map(skill => ({...skill, evidenceAnchor:'lesson-pdf',
      confidence:'exact', decision:'apply', masteryClaim:null})),
    warnings: draft.skills.length ? [] : ['Охват без изменений']
  }, {studentId:context.studentId, plan:context.plan, competencyIds:context.catalog.ids});
  const html = renderPage(draft.lessonDate, draft.title, false);
  assertEvidenceAnchors(html, intent.outcomes);
  return {intent, pdfTitle:draft.title, needsReview:intent.ktpMatches.some(k => k.decision === 'review')};
}
