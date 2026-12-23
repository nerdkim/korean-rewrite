/* 쓰지 않는 글자를 찾는 규칙입니다. */
import { lineOf } from '../text.mjs';

/* 글자 종류입니다. */
export const CHAR_CLASSES = {
  middot: { label: '가운뎃점(U+00B7)', re: /·/u },
  'em-dash': { label: '줄표(U+2014)', re: /—/u },
  'en-dash': { label: 'en dash(U+2013)', re: /–/u },
  emoji: {
    label: 'emoji',
    re: new RegExp(
      '(?![\\u00A9\\u00AE\\u2122\\u2190-\\u21FF\\u2B00-\\u2BFF])[\\p{Extended_Pictographic}\\p{Regional_Indicator}]',
      'u',
    ),
  },
  hanja: { label: '한자', re: /[一-鿿㐀-䶿]/u },
  kana: { label: '일본어 가나', re: /[぀-ゟ゠-ヿ]/u },
  'fullwidth-paren': { label: '전각 괄호(U+FF08, U+FF09)', re: /[（）]/u },
  'broken-char': {
    label: '깨진 글자(U+FFFD)',
    re: /\uFFFD/u,
    /* 보고에 깨진 글자를 다시 표시하지 않고 바로 앞 글자로 위치를 알립니다. */
    detail: (before) => `깨진 글자(U+FFFD)가 ${before === '' ? '줄 첫머리에' : `${JSON.stringify(before)} 뒤에`} 있습니다. \`head -c\`처럼 byte 단위로 출력을 자르면 한글이 이렇게 깨질 수 있습니다. 원문을 확인해 온전한 글자로 수정하고, 확인할 수 없으면 잘린 낱말을 삭제하십시오.`,
  },
};

/* 콜론으로 감싼 Slack shortcode입니다. */
export const SHORTCODE_RE = /(^|[\s(])(:[a-z0-9_+-]{2,}:)(?=[\s.,!?)\]]|$)/u;

/* 금지한 문자를 찾습니다. */
export function charViolations(text, rules) {
  const out = [];
  for (const name of rules.bannedChar) {
    const spec = CHAR_CLASSES[name];
    if (spec === undefined) continue;
    const m = spec.re.exec(text);
    if (m === null) continue;
    out.push({
      rule: 'banned-char',
      detail: spec.detail?.(text.slice(Math.max(0, m.index - 10), m.index).split('\n').at(-1).trim()) ?? `금지한 문자를 썼습니다: ${spec.label} ${JSON.stringify(m[0])}. 부호라면 쉼표, 괄호, 빗금, 하이픈 가운데 하나로 변경하십시오. 문자 자체를 인용할 때는 백틱으로 감싸십시오.`,
      line: lineOf(text, m.index),
    });
  }
  if (rules.bannedChar.includes('emoji')) {
    const m = SHORTCODE_RE.exec(text);
    const asked = m === null ? false : rules.allowedEmojiShortcodes.includes(m[2].slice(1, -1));
    if (m !== null && !asked) {
      out.push({
        rule: 'banned-char',
        detail: `Slack emoji shortcode를 썼습니다: ${JSON.stringify(m[2])}. 산문에서는 shortcode를 쓰지 않습니다. 반응 이름처럼 글자 그대로 써야 하는 값이라면 백틱으로 감싸십시오.`,
        line: lineOf(text, m.index),
      });
    }
  }
  return out;
}
