// 国师一轮的跑法：动手（连同问策、按计划执行、接着做）之外，三种只读的——审阅、问、讲解。
// 只读的三种各取一份新草稿、不接对话线程、不出折子；开关名照国师核心 runAuthoringLoop 的 opts。
// 交回来的东西也在这里取成席上要摆的样子（问：一段答话；讲解：总览一段 + 逐题）。
export const READ_ONLY = Object.freeze({
  review: Object.freeze({ label: '审阅', busy: '国师在审阅，不动稿子' }),
  qa: Object.freeze({ label: '问', busy: '国师在查，不动稿子' }),
  explain: Object.freeze({ label: '讲解', busy: '国师在通读这一卷' })
});

// 动手的几类（问、审阅、讲解、体检不算）
export const DOES = /^(?:edit|plan|execute|continue|resume)$/;

export function runFlags(kind) {
  return { planOnly: kind === 'plan', reviewOnly: kind === 'review', qaOnly: kind === 'qa', explainOnly: kind === 'explain' };
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// 问：答话（没答上来是空串）
export const answerOf = (res) => text(res && res.answer && res.answer.answer);

// 讲解：{ summary, points: [{ topic, detail }] }；题与讲都空的去掉，只有讲没有题的题作「另」；没讲出东西是 null
export function explanationOf(res) {
  const e = res && res.explanation;
  if (!e || typeof e !== 'object') return null;
  const points = (Array.isArray(e.points) ? e.points : [])
    .map((p) => (p && typeof p === 'object' ? { topic: text(p.topic), detail: text(p.detail) } : { topic: '', detail: text(p) }))
    .filter((p) => p.detail || p.topic)
    .map((p) => ({ topic: p.topic || '另', detail: p.detail }));
  const summary = text(e.summary);
  return summary || points.length ? { summary, points } : null;
}
