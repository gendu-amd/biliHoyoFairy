// 名单可来自粘贴、文件或网址。不能把说明、配置或别的订阅维度里的数字当作账号目标。
export interface ParsedNameList {
  uids: string[];
  names: string[];
}

export function parseNameList(raw: string): ParsedNameList {
  const text = raw.trim();
  const uids = new Set<string>();
  const names: string[] = [];
  const addUid = (uid: string) => {
    if (!/^[1-9]\d*$/.test(uid)) throw new Error('UID 应为不带前导零的正整数');
    uids.add(uid);
  };

  if (/^[{[]/.test(text)) {
    let obj;
    try {
      obj = JSON.parse(text);
    } catch {
      throw new Error('无法解析名单，请检查 JSON 格式');
    }
    if (obj.config || obj.block) throw new Error('规则配置请用「导入与导出 → 从文件导入」');
    const rules = obj.rules;
    if (!rules || (!Array.isArray(rules.uids) && !Array.isArray(rules.upNames)) ||
        Object.keys(rules).some(key => key !== 'uids' && key !== 'upNames')) {
      throw new Error('仅支持含 UID 或 UP 主名称的名单。完整订阅请用「规则订阅」');
    }
    for (const dim of ['uids', 'upNames']) {
      const entries = rules[dim];
      if (entries === undefined) continue;
      if (!Array.isArray(entries)) throw new Error('名单字段应为字符串数组');
      for (const value of entries) {
        if (typeof value !== 'string' || !value.trim()) throw new Error('名单条目应为非空字符串');
        if (dim === 'uids') addUid(value.trim());
        else names.push(value.trim());
      }
    }
  } else {
    for (const rawLine of text.split(/[\r\n]+/)) {
      const line = rawLine.trim().replace(/(?:^|[\s,，;；、])[!#].*$/, '').trim();
      if (!line) continue;
      if (/^[<{[]|^(?:kw|tag|bv|part|bio|title)\s*:/i.test(line))
        throw new Error('请载入纯文本名单，完整订阅请用「规则订阅」');
      for (const token of line.split(/[\s,，;；、]+/)) {
        if (!token) continue;
        if (/^uid:/i.test(token)) addUid(token.slice(4));
        else if (/^up:/i.test(token)) {
          if (token.length === 3) throw new Error('请在 up: 后紧接名称');
          names.push(token.slice(3));
        } else if (/^\d{3,}$/.test(token)) addUid(token);
        else names.push(token);
      }
    }
  }
  return { uids: [...uids], names };
}
