// AuthVault - injected into the page the person is looking at, only when they press "Fill".
// It must stay self-contained: chrome.scripting serialises this function and runs it in the page.

export function fillOtp(code) {
  const visible = el => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };
  const hint = el => [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.autocomplete,
    el.getAttribute('data-testid'), el.getAttribute('data-test')].filter(Boolean).join(' ');
  const otpWords = /(otp|one[\s_-]?time|2fa|mfa|totp|two[\s_-]?factor|verif|security[\s_-]?code|auth.*code|passcode|token|pin|code)/i;
  const score = el => {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (!['text', 'tel', 'number', 'password', 'search'].includes(type)) return -1;
    if (el.disabled || el.readOnly || !visible(el)) return -1;
    let points = 0;
    if ((el.autocomplete || '').toLowerCase().includes('one-time-code')) points += 100;
    if (otpWords.test(hint(el))) points += 50;
    const mode = (el.inputMode || '').toLowerCase();
    if (mode === 'numeric' || /\\d/.test(el.pattern || '') || /\[0-9\]/.test(el.pattern || '')) points += 15;
    const max = Number(el.maxLength);
    if (max >= 6 && max <= 8) points += 10;
    if (type === 'password' && points < 100 && !otpWords.test(hint(el))) points -= 100;
    return points;
  };
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const inputs = [...document.querySelectorAll('input')];
  // Codes split over several one-character boxes.
  const singles = inputs.filter(el => Number(el.maxLength) === 1 && score(el) !== -1);
  if (singles.length >= code.length) {
    const group = singles.slice(0, code.length);
    const parent = group[0].closest('form') || group[0].parentElement?.parentElement || document.body;
    if (group.every(el => parent.contains(el))) {
      group.forEach((el, i) => setValue(el, code[i]));
      return { filled: true, boxes: group.length };
    }
  }
  let best = null, bestScore = 29;
  for (const el of inputs) {
    const points = score(el);
    if (points > bestScore) { best = el; bestScore = points; }
  }
  if (!best) return { filled: false };
  setValue(best, code);
  return { filled: true, boxes: 1 };
}
