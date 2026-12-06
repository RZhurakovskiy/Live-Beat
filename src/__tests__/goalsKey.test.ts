import { GOALS_FLAG, goalsFlagKey } from '../utils/goals';

describe('ключ целей недели', () => {
  it('у каждого профиля свой ключ, без профиля общий', () => {
    expect(goalsFlagKey(1)).toBe(`${GOALS_FLAG}:1`);
    expect(goalsFlagKey(2)).toBe(`${GOALS_FLAG}:2`);
    expect(goalsFlagKey(1)).not.toBe(goalsFlagKey(2));
    expect(goalsFlagKey(null)).toBe(GOALS_FLAG);
  });
});
