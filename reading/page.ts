// 読み物のページで動くのは、ことばの補足(shared/terms.ts)だけ。説明の文は、ページの <template> に入れてある
import { addTerms, type Term } from '../shared/terms.ts'

const terms: Record<string, Term> = {}
for (const t of document.querySelectorAll<HTMLTemplateElement>('template[data-term]'))
  terms[t.dataset.term ?? ''] = { title: t.dataset.title ?? '', body: t.innerHTML }
addTerms(terms)
