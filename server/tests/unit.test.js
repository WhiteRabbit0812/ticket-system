// Unit tests: pure functions, no HTTP. Parameterized with it.each (the Vitest version of
// pytest.mark.parametrize from the course's automated-testing lecture).
import { describe, expect, it } from 'vitest';
import { notDeleted, isDeleted } from '../src/db.js';
import { escapeLike } from '../src/services/adminTicketService.js';
import { countsByKey } from '../src/services/dashboardService.js';
import { parseRouteId } from '../src/validation.js';

describe('UNIT escapeLike：關鍵字裡的 % _ \\ 要照字面比對（SPEC 6.3）', () => {
  it.each([
    ['印表機', '印表機'],
    ['100%', '100\\%'],
    ['a_b', 'a\\_b'],
    ['C:\\temp', 'C:\\\\temp'],
    ['%_\\', '\\%\\_\\\\'],
  ])('UNIT-1 escapeLike(%j) → %j', (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });
});

describe('UNIT notDeleted / isDeleted：軟刪除條件只由共用函式產生（T4.3）', () => {
  it.each([
    [undefined, 'deleted_at IS NULL', 'deleted_at IS NOT NULL'],
    ['t', 't.deleted_at IS NULL', 't.deleted_at IS NOT NULL'],
  ])('UNIT-2 alias=%s', (alias, kept, deleted) => {
    expect(notDeleted(alias)).toBe(kept);
    expect(isDeleted(alias)).toBe(deleted);
  });
});

describe('UNIT countsByKey：GROUP BY 結果補齊沒出現的鍵', () => {
  it.each([
    [[], { a: 0, b: 0 }],
    [[{ k: 'a', n: '3' }], { a: 3, b: 0 }],
    [[{ k: 'a', n: 1 }, { k: 'b', n: 2 }, { k: 'zzz', n: 9 }], { a: 1, b: 2 }],
  ])('UNIT-3 rows=%j → %j', (rows, expected) => {
    expect(countsByKey(rows, ['a', 'b'], 'k')).toEqual(expected);
  });
});

describe('UNIT parseRouteId：網址上的編號不合法一律當成找不到（例外測試）', () => {
  it.each(['1', '42', '4294967295'])('UNIT-4 合法編號 %s', (value) => {
    expect(parseRouteId(value)).toBe(Number(value));
  });

  it.each(['0', '-1', 'abc', '1.5', '', '1e3'])('UNIT-5 不合法編號 %j 丟出 404', (value) => {
    expect(() => parseRouteId(value)).toThrow(expect.objectContaining({ status: 404 }));
  });
});
