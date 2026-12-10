import type {AnswerQuestionResult} from 'med-pdf-nmo/browser';

export interface IPdfQuery {
	readonly data: ArrayBuffer;
	readonly question: string;
	readonly variants: string[];
	readonly type: 'single' | 'multi';
}

export type PdfResult = Pick<AnswerQuestionResult, 'scores' | 'selected' | 'sources' | 'confidence'>;
export type PdfResponse = {result: PdfResult} | {error: string};

export async function analysePdf({data, question, variants, type}: IPdfQuery): Promise<PdfResult> {
	const {answerQuestion} = await import('med-pdf-nmo/browser');
	const {pdfjsLib} = globalThis as typeof globalThis & {pdfjsLib?: {GlobalWorkerOptions?: {workerSrc: string}}};
	if (!pdfjsLib?.GlobalWorkerOptions) throw new Error('PDF.js browser runtime is not available.');
	pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.mjs');
	const {scores, selected, sources, confidence} = await answerQuestion(data, {question, variants, type, includeSources: true});
	return {scores, selected, sources, confidence};
}
