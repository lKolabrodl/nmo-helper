import './background';
import {analysePdf, type IPdfQuery, type PdfResponse} from './utils/pdf-runtime';

// PDF.js streams need an extension page in Firefox, outside the content script's Xray wrappers.
chrome.runtime.onMessage.addListener((message: IPdfQuery & {action: string}, sender, respond: (response: PdfResponse) => void) => {
	if (message?.action !== 'analysePdf' || sender.id !== chrome.runtime.id || !sender.tab) return false;
	// The library also accepts URLs. Only allow locally selected PDF bytes here.
	if (!(message.data instanceof ArrayBuffer)) {
		respond({error: 'Invalid PDF data'});
		return false;
	}
	analysePdf(message).then(result => respond({result}), error => respond({error: String(error)}));
	return true;
});
