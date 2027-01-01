/** 按既有折行规则访问可断单元，连续空白作为一个空格 */
export const visitTextTokens = (text: string, visit: (token: string) => void): void => {
  // CJK / 全角字符范围：无需空白分隔，折行时可按单字符切分
  const isCjk = (character: string): boolean => {
    const codePoint = character.codePointAt(0) ?? 0;
    return (
      (codePoint >= 0x3000 && codePoint <= 0x303f) ||
      (codePoint >= 0x3040 && codePoint <= 0x30ff) ||
      (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
      (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xff00 && codePoint <= 0xffef)
    );
  };

  // ⚡逐单元交付，不为最宽值聚合构造整份 token 数组
  for (const segment of text.split(/(\s+)/)) {
    if (segment === '') continue;
    if (/^\s+$/.test(segment)) {
      visit(' ');
      continue;
    }

    let run = '';

    for (const character of segment) {
      if (isCjk(character)) {
        if (run) {
          visit(run);
          run = '';
        }

        visit(character);
      } else {
        run += character;
      }
    }

    if (run) visit(run);
  }
};
