const entries = value => value && typeof value === 'object' ? Object.values(value).filter(Boolean) : [];
const text = value => typeof value === 'string' ? value.trim() : '';
const maxNumber = 999999999;
// Places named only in words get hidden keys from here up, so they never take
// one of the owner's small numbered store baskets (1, 2, ... 6 ...).
export const FIRST_NAMED_BASKET = 101;

export function basketNumber(value) {
  const digits = String(value ?? '').normalize('NFKC').trim();
  const number = Number(digits);
  return /^\d+$/.test(digits) && number > 0 && number <= maxNumber ? number : null;
}

// The number is an internal key only. People see the place name, or
// '바구니 N' for an old unnamed basket until someone names it.
export function basketLabel(basket) {
  return text(basket?.name) || (basket?.number ? '바구니 '+basket.number : '');
}

const nameKey = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
// '6' · '6번' · '바구니 6' · '바구니6번' all mean the owner's numbered basket 6.
export function numberedBasketName(value) {
  const match = /^(?:바구니)?(\d+)번?$/.exec(nameKey(value));
  return match ? basketNumber(match[1]) : null;
}
// Spaces, width and case are ignored, so '선반안' and '선반 안' are one place.
export function basketNameKey(value) {
  const number = numberedBasketName(value);
  return number ? '바구니'+number : nameKey(value);
}

export function findBasketByName(value, name) {
  const baskets = value?.baskets ?? [];
  const exact = nameKey(name);
  if (!exact) return null;
  const key = basketNameKey(name);
  return baskets.find(item => nameKey(basketLabel(item)) === exact) ??
    baskets.find(item => basketNameKey(basketLabel(item)) === key) ?? null;
}

export function basketOptions(product) {
  const options = entries(product.goods?.options).map(option => {
    const name = text(option.name);
    const barcode = text(option.barcode);
    const id = text(option.id);
    return {key: id ? 'id:'+id : barcode ? 'barcode:'+barcode : 'name:'+name, name, barcode};
  }).filter(option => option.name);
  const unique = new Map(options.map(option => [option.key, option]));
  return unique.size ? [...unique.values()] : [{key:'product', name:'', barcode:''}];
}

export function normalizeBaskets(value) {
  const baskets = entries(value?.baskets).flatMap(item => {
    const number = basketNumber(item.number);
    return number ? [{number, name:text(item.name)}] : [];
  }).sort((a,b) => a.number-b.number);
  const numbers = new Set(baskets.map(item => item.number));
  const assignments = entries(value?.assignments).flatMap(item => {
    const productId = text(item.productId);
    const optionKey = text(item.optionKey);
    const selected = [...new Set(entries(item.baskets).map(basketNumber))].filter(number => numbers.has(number)).sort((a,b) => a-b);
    return productId && optionKey && selected.length ? [{productId, optionKey, baskets:selected}] : [];
  });
  return {baskets, assignments};
}

export function assignedBaskets(value, productId, optionKey) {
  return value.assignments.find(item => item.productId === productId && item.optionKey === optionKey)?.baskets ?? [];
}

export function productBaskets(value, product) {
  return [...new Set(basketOptions(product).flatMap(option => assignedBaskets(value,product.id,option.key)))].sort((a,b) => a-b);
}

export function applyBasketChange(value, products, change) {
  const {baskets, assignments} = normalizeBaskets(value);
  if (change.type === 'save') {
    const isNew = change.original === null || change.original === undefined;
    const existing = isNew ? null : baskets.find(item => item.number === change.original);
    if (!isNew && !existing) throw Error('바구니를 다시 선택해 주세요.');
    // Screens send only a name. Scripts and older callers may still pass the key.
    const given = change.number === undefined || change.number === null || change.number === '' ? null : basketNumber(change.number);
    if (change.number !== undefined && change.number !== null && change.number !== '' && !given) throw Error('바구니 번호를 확인해 주세요.');
    const numbered = numberedBasketName(change.name);
    const name = numbered ? '바구니 '+numbered : text(change.name);
    if (name.length > 60) throw Error('바구니 이름은 60자까지 적어 주세요.');
    if (!name && !given) throw Error('바구니 이름(자리)을 적어 주세요.');
    const used = number => baskets.some(item => item !== existing && item.number === number);
    let number = given ?? existing?.number ?? (numbered && !used(numbered) ? numbered : null);
    if (number === null) {
      number = FIRST_NAMED_BASKET;
      while (used(number)) number++;
      if (number > maxNumber) throw Error('바구니를 더 만들 수 없어요.');
    }
    if (used(number)) throw Error('이미 사용 중인 번호예요.');
    const key = basketNameKey(name || '바구니 '+number);
    if (baskets.some(item => item !== existing && basketNameKey(basketLabel(item)) === key)) throw Error('같은 이름의 바구니가 이미 있어요.');
    if (existing) {
      for (const row of assignments) row.baskets = row.baskets.map(id => id === existing.number ? number : id);
      Object.assign(existing,{number,name});
    } else {
      baskets.push({number,name});
    }
  } else if (change.type === 'remove') {
    const index = baskets.findIndex(item => item.number === change.number);
    if (index < 0) throw Error('바구니를 다시 선택해 주세요.');
    baskets.splice(index,1);
    for (const row of assignments) row.baskets = row.baskets.filter(id => id !== change.number);
  } else if (change.type === 'assign') {
    const product = products.find(item => item.id === change.productId);
    if (!product || !Array.isArray(change.options)) throw Error('상품과 옵션을 다시 확인해 주세요.');
    const options = new Set(basketOptions(product).map(item => item.key));
    const numbers = new Set(baskets.map(item => item.number));
    const received = new Set(change.options.map(item => item.key));
    if (received.size !== change.options.length || [...received].some(key => !options.has(key)) ||
        change.options.some(item => !Array.isArray(item.baskets) || item.baskets.some(number => !numbers.has(number)))) {
      throw Error('상품이나 바구니가 바뀌었어요. 다시 선택해 주세요.');
    }
    for (let i=assignments.length-1;i>=0;i--) {
      if (assignments[i].productId === product.id && received.has(assignments[i].optionKey)) assignments.splice(i,1);
    }
    for (const option of change.options) assignments.push({productId:product.id,optionKey:option.key,baskets:option.baskets});
  } else {
    throw Error('바구니에 저장할 내용을 확인해 주세요.');
  }
  return normalizeBaskets({baskets, assignments});
}
