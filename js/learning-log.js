// 수업 완료처리 때 git에 남길 학습 로그(Markdown)를 만듭니다.
// 학생을 구분하는 브라우저 id(pid)는 남기지 않고 이름만 남깁니다.
import { fmtDate } from './firebase.js?v=17';

const kst = (t) => new Date(t + 9 * 3600e3);
const pad = (n) => String(n).padStart(2, '0');
export const dt = (t) => { if (typeof t !== 'number') return '-'; const d = kst(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const dur = (a, b) => { if (typeof a !== 'number' || typeof b !== 'number' || b < a) return '-'; const m = Math.round((b - a) / 60000); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');
const actionName = { start: '시작', restart: '다시 시작', pause: '일시정지', resume: '이어서', complete: '완료 버튼', auto: '시간 다 됨' };

// logs/2026/2026-12-09_1430_수업-이름.md
export function logPath(cls, at) {
  const d = kst(at);
  const slug = String(cls.title || 'class').trim().replace(/[\\/:*?"<>|#%{}^~\[\]`'.\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'class';
  return `logs/${d.getUTCFullYear()}/${dt(at).slice(0, 10)}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}_${slug}.md`;
}

export function buildLog({ cls, timer, file, downloads, personal, finished, homework, at, by }) {
  const homeworkType = cls.type === 'homework';
  const out = [];
  out.push(`# ${cls.title}`, '');
  out.push(`- 종류: ${homeworkType ? '숙제 (학생별 타이머)' : '온라인 (공유 타이머)'}`);
  out.push(`- 공개 기간: ${cls.startDate} ~ ${cls.endDate} (${fmtDate(cls.startDate)} 00:00 ~ ${fmtDate(cls.endDate)} 23:59, 한국 시간)`);
  out.push(`- 타이머: ${cls.minutes}분`);
  out.push(`- 완료처리: ${dt(at)}${by ? ` · ${by}` : ''}`);
  if (file) out.push(`- 수업 자료: ${file.name} (${(file.size / 1048576).toFixed(1)}MB, ${dt(file.uploadedAt)} 올림) · 완료처리하면서 지움`);
  out.push('');

  const data = { title: cls.title, type: cls.type || 'online', startDate: cls.startDate, endDate: cls.endDate, minutes: cls.minutes, archivedAt: at };

  if (homeworkType) {
    const runs = [];
    for (const list of Object.values(homework || {})) for (const x of Object.values(list || {})) runs.push({ name: x.name, startedAt: x.startedAt, endedAt: x.endedAt, pauses: x.pauses || 0, full: !!x.full });
    // 완료처리 때 아직 진행 중이던 학생
    const open = [];
    for (const p of Object.values(personal || {})) {
      const t = p?.timer;
      if (!t || t.done || typeof t.startedAt !== 'number') continue;
      open.push({ name: t.lastAction?.by || '?', startedAt: t.startedAt, pauses: t.pauses || 0, state: t.running ? '진행 중' : '일시정지 중' });
    }
    runs.sort((a, b) => a.startedAt - b.startedAt);
    const fullNames = [...new Set(runs.filter((x) => x.full).map((x) => x.name))];
    const allNames = [...new Set([...runs, ...open].map((x) => x.name))];
    out.push('## 요약', '');
    out.push(`- 참여 학생 ${allNames.length}명, 기록 ${runs.length}건`);
    out.push(`- 끝까지 마친 학생 ${fullNames.length}명${fullNames.length ? `: ${fullNames.join(', ')}` : ''}`);
    const notFull = allNames.filter((n) => !fullNames.includes(n));
    if (notFull.length) out.push(`- 끝까지 못 마친 학생: ${notFull.join(', ')}`);
    out.push('');
    out.push('## 숙제 기록', '');
    out.push(runs.length
      ? table(['학생', '켠 시간', '마친 시간', '걸린 시간', '일시정지', '결과'], runs.map((x) => [x.name, dt(x.startedAt), dt(x.endedAt), dur(x.startedAt, x.endedAt), `${x.pauses}번`, x.full ? '끝까지 완료' : '중간에 완료']))
      : '기록이 없어요.');
    out.push('');
    if (open.length) {
      out.push('## 완료처리 때 끝나지 않은 타이머', '');
      out.push(table(['학생', '켠 시간', '일시정지', '상태'], open.map((x) => [x.name, dt(x.startedAt), `${x.pauses}번`, x.state])));
      out.push('');
    }
    Object.assign(data, { runs, unfinished: open, finished: Object.values(finished || {}).map((x) => ({ name: x.name, at: x.at })) });
  } else {
    out.push('## 타이머', '');
    if (timer && typeof timer.startedAt === 'number') {
      const a = timer.lastAction || {};
      out.push(`- 시작: ${dt(timer.startedAt)}`);
      out.push(`- 마침: ${timer.done ? `${dt(timer.completedAt ?? a.at)} (${actionName[a.type] || a.type || '-'}${a.by ? `, ${a.by}` : ''})` : `완료처리 때 ${timer.running ? '진행 중' : '일시정지 중'}`}`);
      if (timer.done) out.push(`- 걸린 시간: ${dur(timer.startedAt, timer.completedAt ?? a.at)}${timer.full ? ' (끝까지)' : ' (중간에 완료)'}`);
      out.push(`- 일시정지: ${timer.pauses || 0}번`);
      if (!timer.done && a.type) out.push(`- 마지막 조작: ${actionName[a.type] || a.type}${a.by ? ` · ${a.by}` : ''} · ${dt(a.at)}`);
    } else out.push('타이머를 켠 기록이 없어요.');
    out.push('');
    Object.assign(data, {
      timer: timer ? { startedAt: timer.startedAt ?? null, completedAt: timer.completedAt ?? null, done: !!timer.done, full: !!timer.full, pauses: timer.pauses || 0, lastAction: timer.lastAction || null } : null,
    });
  }

  // 자료 다운로드 (온라인·숙제 같은 방식)
  const byName = {};
  for (const d of Object.values(downloads || {})) {
    const x = byName[d.name] || (byName[d.name] = { name: d.name, first: d.at, count: 0 });
    x.first = Math.min(x.first, d.at);
    x.count++;
  }
  const dl = Object.values(byName).sort((a, b) => a.first - b.first);
  if (!homeworkType || file || dl.length) {
    out.push(`## 자료 다운로드 (${dl.length}명)`, '');
    out.push(dl.length ? table(['학생', '처음 받은 시각', '받은 횟수'], dl.map((x) => [x.name, dt(x.first), `${x.count}번`])) : '받은 학생이 없어요.');
    out.push('');
  }
  if (!homeworkType || file || dl.length) Object.assign(data, { file: file ? { name: file.name, size: file.size, uploadedAt: file.uploadedAt } : null, downloads: dl });

  out.push('<details><summary>원본 데이터 (JSON)</summary>', '', '```json', JSON.stringify(data, null, 2), '```', '', '</details>', '');
  return out.join('\n');
}
