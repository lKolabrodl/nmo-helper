import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {analysePdf} from './utils/pdf-runtime';

vi.mock('./background', () => ({}));
vi.mock('./utils/pdf-runtime', () => ({analysePdf: vi.fn()}));

const sender = {id: 'nmo-helper-amo@extension', tab: {id: 1}};
const query = {action: 'analysePdf', data: new ArrayBuffer(8), question: 'Цвет?', variants: ['Синий', 'Белый'], type: 'multi'};
const respond = vi.fn();
let listener: (message: unknown, source: unknown, reply: typeof respond) => boolean;

beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	vi.stubGlobal('chrome', {runtime: {id: sender.id, onMessage: {addListener: (fn: typeof listener) => { listener = fn; }}}});
	await import('./firefox-background');
});

afterEach(() => vi.unstubAllGlobals());

describe('Firefox PDF messages', () => {
	it('returns the local result asynchronously', async () => {
		const result = {selected: ['Синий'], scores: [], sources: {question: null, answers: [], pages: []}, confidence: 0.9};
		vi.mocked(analysePdf).mockResolvedValueOnce(result);
		expect(listener(query, sender, respond)).toBe(true);
		await Promise.resolve();
		expect(analysePdf).toHaveBeenCalledWith(query);
		expect(respond).toHaveBeenCalledWith({result});
	});

	it('rejects URLs before calling the PDF library', () => {
		expect(listener({...query, data: 'https://example.org/test.pdf'}, sender, respond)).toBe(false);
		expect(respond).toHaveBeenCalledWith({error: 'Invalid PDF data'});
		expect(analysePdf).not.toHaveBeenCalled();
	});

	it('ignores unrelated messages and senders', () => {
		expect(listener({action: 'fetch'}, sender, respond)).toBe(false);
		expect(listener(query, {...sender, id: 'another-extension'}, respond)).toBe(false);
		expect(listener(query, {id: sender.id}, respond)).toBe(false);
		expect(analysePdf).not.toHaveBeenCalled();
		expect(respond).not.toHaveBeenCalled();
	});

	it('reports parsing failures to the tab', async () => {
		vi.mocked(analysePdf).mockRejectedValueOnce(new Error('Invalid PDF'));
		expect(listener(query, sender, respond)).toBe(true);
		await Promise.resolve();
		expect(respond).toHaveBeenCalledWith({error: 'Error: Invalid PDF'});
	});
});
