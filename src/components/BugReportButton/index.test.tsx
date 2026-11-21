import {act, fireEvent, render, screen} from '@testing-library/react';
import {expect, it, vi} from 'vitest';
import {submitBugReport} from '../../api/bug-report';
import {answerCache} from '../../utils/answer-cache';
import BugReportButton from './index';

const current = vi.hoisted(() => ({
	topic: 'Тема', rawTopic: 'Тема - Итоговое тестирование', question: 'Первый вопрос',
	variants: ['А', 'Б', 'В'], isSingle: false,
}));
vi.mock('../../contexts/QuestionFinderContext', () => ({useQuestionFinder: () => current}));
vi.mock('../../contexts/PanelUiContext', () => ({usePanelUi: () => ({mode: 'auto'})}));
vi.mock('../../contexts/BugReportContext', () => ({useBugReportContext: () => ({mode: 'auto', url: ''})}));
vi.mock('../../contexts/SettingsContext', () => ({
	useSettings: () => ({ai: {provider: 'free'}, autoSolve: {enabled: false}}),
}));
vi.mock('../../api/version-check', () => ({checkVersion: async () => null, isOutdated: () => false}));
vi.mock('../../api/bug-report', () => ({
	canSubmitBugReport: async () => ({ok: true}), computeFingerprint: () => 'test',
	submitBugReport: vi.fn().mockResolvedValue({ok: true}),
}));

it('читает подсказку при отправке и передаёт позиции в порядке текущего вопроса', async () => {
	const lookup = vi.spyOn(answerCache, 'get');
	const {rerender} = render(<BugReportButton isOpen/>);
	answerCache.set(current.topic, current.question, ['В', 'А', 'Б'], ['В', 'Б']);
	expect(lookup).not.toHaveBeenCalled();
	await act(async () => fireEvent.click(screen.getByRole('button', {name: 'Отправить'})));
	expect(lookup).toHaveBeenCalledTimes(1);
	expect(submitBugReport).toHaveBeenCalledWith(expect.objectContaining({
		questionType: 'multi', suggestedIndexes: [1, 2], variants: current.variants,
	}));

	current.question = 'Другой вопрос';
	current.isSingle = true;
	rerender(<BugReportButton key="next" isOpen/>);
	expect(lookup).toHaveBeenCalledTimes(1);
	await act(async () => fireEvent.click(screen.getByRole('button', {name: 'Отправить'})));
	expect(submitBugReport).toHaveBeenLastCalledWith(expect.objectContaining({
		question: current.question, questionType: 'single', suggestedIndexes: [],
	}));
	lookup.mockRestore();
});
