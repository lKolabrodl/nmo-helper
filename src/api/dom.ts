import { SELECTORS } from '../utils/constants';
import {normalizeDashes} from '../utils/text';

/** Ключ группы fallback-селекторов из {@link SELECTORS}. */
export type SelectorKey = keyof typeof SELECTORS;

/**
 * Находит первый элемент по fallback-цепочке селекторов для заданного ключа.
 *
 * Идёт по {@link SELECTORS}[key] по порядку и возвращает первый найденный
 * элемент. Порядок важен: более специфичные селекторы ставятся раньше общих,
 * чтобы на старой вёрстке не зацепить чужой элемент по широкому правилу.
 *
 * @param key  Ключ из {@link SELECTORS}.
 * @param root Корень поиска. По умолчанию — весь `document`.
 * @returns Первый подошедший элемент или `null`, если ни один селектор не сработал.
 */
export function queryFirst<T extends Element = HTMLElement>(key: SelectorKey, root: ParentNode = document): T | null {
	for (const sel of SELECTORS[key]) {
		const el = root.querySelector<T>(sel);
		if (el) return el;
	}
	return null;
}

/**
 * Находит все элементы по первому сработавшему селектору из fallback-цепочки.
 *
 * Важно: НЕ объединяет результаты всех селекторов — как только первый даёт
 * непустой набор, поиск прекращается. Это нужно, чтобы не смешивать элементы
 * из разных версий вёрстки (например, старые radio-контейнеры + новые).
 *
 * @param key  Ключ из {@link SELECTORS}.
 * @param root Корень поиска. По умолчанию — весь `document`.
 * @returns Массив элементов (возможно пустой).
 */
export function queryAll<T extends Element = HTMLElement>(key: SelectorKey, root: ParentNode = document): T[] {
	for (const sel of SELECTORS[key]) {
		const els = root.querySelectorAll<T>(sel);
		if (els.length) return Array.from(els);
	}
	return [];
}

// ─── Публичные геттеры ───────────────────────────────────────────────

/**
 * Заголовочный элемент темы теста (например, «Кардиология»).
 *
 * Используется в двух местах: показ темы в панели и передача темы в
 * system-prompt AI. Текст из него достаётся отдельно через {@link cleanTopic}
 * в `utils/text.ts`.
 * Заголовки внутри текущего вопроса и карточки, содержащие текст вопроса,
 * пропускаются. При наличии `lib-quiz-page` поиск ограничен этой страницей.
 *
 * @returns DOM-элемент заголовка или `null`, если пользователь ещё не открыл тест.
 */
export function getTopicElement(): HTMLElement | null {
	const anchor = getQuestionAnchor();
	const root = anchor?.closest('lib-quiz-page') ?? document;
	const questionSelector = SELECTORS.questionText.join(', ');

	for (const selector of SELECTORS.topic) {
		for (const element of root.querySelectorAll<HTMLElement>(selector)) {
			if (!element.textContent?.trim()) continue;
			if (anchor && (anchor.contains(element) || element.contains(anchor))) continue;
			if (element.closest(questionSelector) || element.querySelector(questionSelector)) continue;
			return element;
		}
	}
	return null;
}

/** Текст темы теста с обрезанными пробелами по краям. */
export function getTopicText(): string | null {
	return getTopicElement()?.innerText.trim() ?? null;
}

/**
 * Находит полностью завершённый тест со списком результатов.
 *
 * @param root Корень поиска. По умолчанию весь документ.
 * @returns Контейнер результатов или `null`, пока итоговый DOM не появился.
 */
export function findCompletedQuizResults(root: ParentNode = document): HTMLElement | null {
	const results = queryFirst<HTMLElement>('quizResults', root);
	if (!results || !queryFirst('resultItem', results)) return null;

	const page = results.closest('lib-quiz-page') ?? document;
	const isCompleted = queryAll<HTMLElement>('completedStatus', page)
		.some(element => /заверш[её]н/i.test(
			element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
		));

	return isCompleted ? results : null;
}

/**
 * Корневой контейнер текущего вопроса (`#questionAnchor` или `lib-question`).
 *
 * Служит «якорем» для остальных геттеров — текст, варианты, тип вопроса
 * ищутся уже внутри него, чтобы не задеть старый вопрос при переходе вперёд.
 *
 * @returns DOM-контейнер текущего вопроса или `null`, если на странице нет активного вопроса.
 */
export function getQuestionAnchor(): HTMLElement | null {
	return queryFirst('questionAnchor');
}

/**
 * Чистый текст текущего вопроса (с обрезанными пробелами по краям).
 *
 * Именно этот текст уходит в поиск на сайтах-источниках и в AI-промпт.
 * HTML-разметка (жирное, списки) теряется — это ок, парсеры и AI с ней не работают.
 *
 * @param stateText Текст из State, если доступен. Восстанавливаем потерянное сравнение по DOM.
 * @returns Текст текущего вопроса или `null`, если он ещё не определён.
 */
export function getQuestionText(stateText: string | null = null): string | null {
	const anchor = getQuestionAnchor();
	const title = anchor && queryFirst('questionText', anchor);
	const displayed = title?.textContent?.trim() ?? null;
	if (!stateText || !title || !displayed) return stateText ?? displayed;
	if (stateText === displayed || !displayed.includes('<')) return stateText;

	// В stringContent портала знак «<» перед числом иногда исчезает вместе
	// с текстом вплоть до конца следующего HTML-тега, например <sup>.
	const stripped = title.innerHTML.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
		.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&');
	return normalizeDashes(stripped) === normalizeDashes(stateText) ? displayed : stateText;
}

/** Сверяет вопрос перед подсветкой и автокликом, учитывая запись степени в State. */
export function matchesDisplayedQuestion(question: string): boolean {
	const anchor = getQuestionAnchor();
	const title = anchor && queryFirst('questionText', anchor);
	if (!title) return true;
	if (normalizeDashes(title.textContent ?? '') === normalizeDashes(question)) return true;

	const formula = textWithExponents(title);
	if (formula === null) return false;
	const stateText = question.replace(/<sup>(\d+)<\/sup>/gi, '^$1')
		.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, digits => `^${digits.normalize('NFKC')}`)
		.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
	return normalizeDashes(formula) === normalizeDashes(stateText);
}

/** Сохраняет числовую степень при чтении подписи как обычного текста. */
function textWithExponents(element: HTMLElement): string | null {
	if (!element.querySelector('sup')) return null;
	const copy = element.cloneNode(true) as HTMLElement;
	for (const sup of copy.querySelectorAll('sup')) {
		const digits = sup.textContent?.trim() ?? '';
		if (!/^\d+$/.test(digits)) return null;
		sup.replaceWith(`^${digits}`);
	}
	return copy.textContent?.trim() ?? null;
}

/**
 * Сырой `innerHTML` блока вопроса (с сохранённой разметкой).
 *
 * Нужен только для баг-репортов — чтобы на сервере можно было отладить,
 * почему парсер не нашёл ответ: иногда дело в вложенных списках или
 * спецсимволах, которые `textContent` проглатывает.
 *
 * @returns Сырой HTML-фрагмент или `null`, если блока вопроса нет.
 */
export function getQuestionHtml(): string | null {
	const anchor = getQuestionAnchor();
	if (!anchor) return null;
	const el = queryFirst('questionText', anchor);
	return el?.innerHTML ?? null;
}

/**
 * DOM-элементы всех вариантов ответа для текущего вопроса.
 *
 * Возвращает `HTMLElement[]` для выбора и подсветки правильных ответов.
 *
 * @returns Массив элементов вариантов. Пустой — если нет активного вопроса.
 */
export function getVariantElements(): HTMLElement[] {
	const anchor = getQuestionAnchor();
	if (!anchor) return [];
	return queryAll('variant', anchor);
}

/**
 * Находит элементы по текстам вариантов из контекста, сохраняя их порядок.
 *
 * Поиск ограничен текущим вопросом, если его контейнер известен; иначе ищем
 * в body. TreeWalker исключает панель расширения и скрытые служебные элементы
 * вместе с их дочерними узлами ещё до чтения текста. Для
 * вложенной разметки выбираем самый глубокий элемент с полным текстом варианта.
 * Если точный текст не найден, у элементов по известным селекторам убираем
 * служебную нумерацию (`1. ` / `2) `) и снова сопоставляем по тексту.
 *
 * @returns По одному элементу или `null` на каждый вариант из контекста.
 */
export function findVariantElements(variants: readonly string[]): (HTMLElement | null)[] {
	if (!variants.length) return [];

	const root = getQuestionAnchor() ?? document.body;
	const excludedSelector = '#nmo-panel, script, style, noscript, template, [hidden], [aria-hidden="true"]';
	if (root.closest(excludedSelector)) return variants.map(() => null);

	const keys = variants.map(normalizeVariantText);
	const wanted = new Set(keys.filter(Boolean));
	const flatFormulaKeys = new Set(keys.filter(key => /\^\d/.test(key)).map(key => key.replace(/\^(\d+)/g, '$1')));
	const candidates = new Map<string, HTMLElement[]>();

	const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
		acceptNode(node) {
			if (!(node instanceof Element)) return NodeFilter.FILTER_SKIP;
			if (node.matches(excludedSelector)) return NodeFilter.FILTER_REJECT;
			return node instanceof HTMLElement ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
		},
	});

	let node: Node | null;
	while ((node = walker.nextNode())) {
		if (!(node instanceof HTMLElement)) continue;
		const element = node;
		let text = normalizeVariantText(element.innerText ?? element.textContent ?? '');
		if (flatFormulaKeys.size && flatFormulaKeys.has(normalizeVariantText(element.textContent ?? ''))) {
			const formula = textWithExponents(element);
			if (formula !== null) text = normalizeVariantText(formula);
		}
		if (!wanted.has(text)) continue;
		const matches = candidates.get(text) ?? [];
		// Обход идёт от родителя к детям: более глубокое совпадение заменяет предка.
		if (matches[matches.length - 1]?.contains(element)) matches.pop();
		matches.push(element);
		candidates.set(text, matches);
	}

	const used = new Set<HTMLElement>();
	const available = (element: HTMLElement): boolean => !Array.from(used)
		.some(other => other.contains(element) || element.contains(other));
	const elements = keys.map(key => {
		const element = candidates.get(key)?.find(available) ?? null;
		if (element) used.add(element);
		return element;
	});
	if (elements.every(Boolean)) return elements;

	const numberedCandidates = new Map<string, HTMLElement[]>();
	for (const element of getVariantElements()) {
		if (element.closest(excludedSelector)) continue;
		const text = normalizeVariantText(element.innerText ?? element.textContent ?? '');
		const key = text.replace(/^\d+[.)]\s+/, '');
		if (key === text || !wanted.has(key)) continue;
		const matches = numberedCandidates.get(key) ?? [];
		if (matches[matches.length - 1]?.contains(element)) matches.pop();
		matches.push(element);
		numberedCandidates.set(key, matches);
	}

	return elements.map((element, index) => {
		if (element) return element;
		const fallbackElement = numberedCandidates.get(keys[index])?.find(available);
		if (!fallbackElement) return null;
		used.add(fallbackElement);
		return fallbackElement;
	});
}

function normalizeVariantText(text: string): string {
	return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Тексты вариантов ответов, с обрезанными пробелами.
 *
 * Порядок сохраняется — i-й элемент массива соответствует i-му варианту в UI.
 * Это критично: AI возвращает индексы, которые потом мапятся обратно на DOM
 * через {@link getVariantElements} в том же порядке.
 *
 * При совпадении вопроса берём формулы с экрана: stringContent портала
 * может обрезать оба варианта «<15…» и «<10…» до одинакового «9/л».
 */
export function getVariantTexts(stateVariants: string[] | null = null, question: string | null = null): string[] {
	const elements = getVariantElements();
	if (stateVariants) {
		if (elements.length !== stateVariants.length || !question || !getQuestionText()
			|| !matchesDisplayedQuestion(question)) return stateVariants;
		const hasFormula = elements.some(el => el.querySelector('sup') || /[<>≤≥]/.test(el.textContent ?? ''));
		if (!hasFormula || elements.some(el => !el.textContent?.trim())) return stateVariants;
	}
	return elements.map(el => textWithExponents(el) ?? el.innerText.trim());
}

/**
 * Одиночный вопрос или множественный выбор.
 *
 * Определяется по наличию radio-инпута в блоке вопроса: если есть — один ответ,
 * иначе — checkbox, несколько. Результат влияет на формулировку AI-промпта
 * (одна цифра vs несколько через запятую) и на логику сопоставления ответов.
 *
 * @returns `true` — ровно один правильный ответ; `false` — допускается несколько (или нет активного вопроса).
 */
export function isSingleAnswer(): boolean {
	const anchor = getQuestionAnchor();
	return !!anchor && !!queryFirst('radioInput', anchor);
}

/**
 * Нативный radio/checkbox input для DOM-элемента варианта.
 *
 * В Material-разметке текст варианта лежит внутри label, а input — соседним
 * элементом в `.mdc-form-field`. Этот helper инкапсулирует обход разметки,
 * чтобы loader'ы не дублировали селекторы.
 *
 * @param variantElement DOM-элемент варианта из {@link getVariantElements}.
 * @returns Связанный radio/checkbox input или `null`, если он не найден.
 */
export function getAnswerInput(variantElement: HTMLElement): HTMLInputElement | null {
	const field = variantElement.closest<HTMLElement>('.mdc-form-field');
	const fieldInput = field ? queryFirst<HTMLInputElement>('answerInput', field) : null;
	if (fieldInput) return fieldInput;

	const label = variantElement.closest<HTMLLabelElement>('label');
	if (label?.htmlFor) {
		const input = document.getElementById(label.htmlFor);
		if (isAnswerInput(input)) return input;
	}

	const root = variantElement.closest<HTMLElement>('mat-radio-button, mat-checkbox, mat-list-item, .radio-button_answer, .checkbox-button_answer');
	return root ? queryFirst<HTMLInputElement>('answerInput', root) : null;
}

/**
 * Лучший кликабельный элемент для выбора варианта.
 *
 * Приоритет поиска: связанный `label`, `label` внутри `.mdc-form-field`,
 * Material touch target, нативный input и, в последнюю очередь, сам вариант.
 * Последний fallback гарантирует, что функция всегда вернёт элемент.
 *
 * @param variantElement DOM-элемент варианта из {@link getVariantElements}.
 * @returns Элемент, клик по которому выбирает переданный вариант.
 */
export function getAnswerClickTarget(variantElement: HTMLElement): HTMLElement {
	const field = variantElement.closest<HTMLElement>('.mdc-form-field');
	const input = getAnswerInput(variantElement);
	return input?.labels?.[0]
		?? field?.querySelector<HTMLElement>('label')
		?? (field ? queryFirst<HTMLElement>('answerTouchTarget', field) : null)
		?? input
		?? variantElement;
}

/**
 * Кнопка перехода после ответа: «Следующий вопрос» или финальная «Завершить тестирование».
 *
 * @returns Первая подходящая кнопка навигации или `null`, если её нет на странице.
 */
export function getNextQuestionButton(): HTMLButtonElement | null {
	return queryAll<HTMLButtonElement>('nextQuestionButton').find(isQuestionForwardButton) ?? null;
}

/**
 * Блок действий теста рядом с кнопкой «Завершить тестирование».
 *
 * Сначала ищет контейнер найденной кнопки завершения, затем использует
 * fallback-цепочку `quizActions` для совместимости с другой версией вёрстки.
 *
 * @returns Контейнер действий теста или `null`, если он не найден.
 */
export function getQuizActionsElement(): HTMLElement | null {
	const finishButton = getFinishQuizButton();
	return finishButton?.closest<HTMLElement>('mat-card-actions, .mat-mdc-card-actions, .mdc-card__actions')
		?? queryFirst('quizActions');
}

/**
 * Кнопка «Завершить тестирование».
 *
 * Кандидаты дополнительно проверяются по тексту и служебным классам, чтобы
 * широкий fallback-селектор не вернул постороннюю кнопку.
 *
 * @param root Корень поиска. По умолчанию — весь `document`.
 * @returns Первая подходящая кнопка или `null`, если она не найдена.
 */
export function getFinishQuizButton(root: ParentNode = document): HTMLButtonElement | null {
	return queryAll<HTMLButtonElement>('finishQuizButton', root)
		.find(isFinishQuizButton) ?? null;
}

/**
 * Кнопка «Да» в модалке подтверждения завершения тестирования.
 *
 * Помимо текста кнопки проверяет текст родительского диалога, чтобы не выбрать
 * другое подтверждение «Да», которое одновременно появилось на странице.
 *
 * @param root Корень поиска. По умолчанию — весь `document`.
 * @returns Кнопка подтверждения или `null`, если нужная модалка не открыта.
 */
export function getFinishQuizConfirmButton(root: ParentNode = document): HTMLButtonElement | null {
	return queryAll<HTMLButtonElement>('finishQuizConfirmButton', root)
		.find(isFinishQuizConfirmButton) ?? null;
}

/**
 * Проверяет, что элемент — нативный переключатель варианта ответа.
 *
 * @param element Проверяемый DOM-элемент.
 * @returns `true`, если это radio- или checkbox-input.
 */
function isAnswerInput(element: HTMLElement | null): element is HTMLInputElement {
	return element instanceof HTMLInputElement && (element.type === 'radio' || element.type === 'checkbox');
}

/**
 * Распознаёт кнопку «Следующий вопрос» по тексту или иконке стрелки вправо.
 *
 * @param button Проверяемая кнопка.
 * @returns `true`, если кнопка переводит к следующему вопросу.
 */
function isNextQuestionButton(button: HTMLButtonElement): boolean {
	const text = button.textContent?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';
	if (text.includes('следующий вопрос')) return true;
	return !!button.querySelector('[svgicon="arrow-right"]');
}

/**
 * Проверяет, продолжает ли кнопка прохождение теста после текущего ответа.
 *
 * @param button Проверяемая кнопка.
 * @returns `true` для перехода к следующему вопросу или завершения последнего.
 */
function isQuestionForwardButton(button: HTMLButtonElement): boolean {
	return isNextQuestionButton(button) || isQuestionFinishButton(button);
}

/**
 * Распознаёт финальную кнопку в блоке навигации текущего вопроса.
 *
 * @param button Проверяемая кнопка.
 * @returns `true`, если кнопка завершает тест после последнего вопроса.
 */
function isQuestionFinishButton(button: HTMLButtonElement): boolean {
	const text = button.textContent?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';
	return text.includes('завершить тестирование')
		&& !!button.closest('.question-buttons');
}

/**
 * Отфильтровывает кнопку завершения теста среди кандидатов fallback-селекторов.
 *
 * @param button Проверяемая кнопка.
 * @returns `true`, если текст или сочетание класса и контейнера указывают на кнопку завершения.
 */
function isFinishQuizButton(button: HTMLButtonElement): boolean {
	const text = button.textContent?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';
	if (text.includes('завершить тестирование')) return true;

	return button.classList.contains('quiz-buttons-primary')
		&& !!button.closest('mat-card-actions, .mat-mdc-card-actions, .mdc-card__actions');
}

/**
 * Проверяет, что кнопка «Да» принадлежит диалогу выхода из тестирования.
 *
 * @param button Проверяемая кнопка подтверждения.
 * @returns `true`, если кнопка подтверждает завершение текущего теста.
 */
function isFinishQuizConfirmButton(button: HTMLButtonElement): boolean {
	const text = button.textContent?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';
	if (text !== 'да') return false;

	const dialog = button.closest<HTMLElement>('lib-quiz-finishing-confirm-dialog, .mat-mdc-dialog-surface');
	const dialogText = dialog?.textContent?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '';

	return dialogText.includes('выйти из тестирования');
}
