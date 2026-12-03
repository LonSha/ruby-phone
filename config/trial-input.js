import { viewText } from './view-text.js';

export function trialInput(last, kind, label, sample, action, command) {
    const value = last?.kind === kind ? last.value : sample;
    return '<label>' + viewText(label) + '<textarea data-trial rows="3">' + viewText(value)
        + '</textarea></label><button type="button" data-act="' + viewText(action) + '">' + viewText(command)
        + '</button><small>示例</small>';
}
