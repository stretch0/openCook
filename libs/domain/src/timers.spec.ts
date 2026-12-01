import {
  durationLabel,
  findDurations,
  formatTimer,
  stepTimers,
} from './timers.js';

describe('findDurations', () => {
  it('finds times in steps', () => {
    expect(
      findDurations('Simmer for 20-25 minutes, then rest 1 hour.'),
    ).toEqual([
      { text: '20-25 minutes', seconds: 1500 },
      { text: '1 hour', seconds: 3600 },
    ]);
    expect(findDurations('Bake 1½ hrs')).toEqual([
      { text: '1½ hrs', seconds: 5400 },
    ]);
    expect(findDurations('Roll to 2 m long')).toEqual([]);
    expect(findDurations('Add 200 g flour')).toEqual([]);
  });

  it('formats timers', () => {
    expect(formatTimer(90)).toBe('1:30');
    expect(formatTimer(3700)).toBe('1:01:40');
  });
});

describe('stepTimers', () => {
  it("doesn't repeat the step's timer when the text says the same time", () => {
    expect(
      stepTimers('Heat the pan for about 5 minutes, so it is hot.', 300),
    ).toEqual([{ text: '5 minutes', seconds: 300 }]);
    expect(
      stepTimers('Brown the ribs for 8 to 10 minutes per batch.', 600),
    ).toEqual([{ text: '8 to 10 minutes', seconds: 600 }]);
  });

  it("adds the step's timer when the text doesn't mention it", () => {
    expect(stepTimers('Preheat the oven.', 900)).toEqual([
      { text: '15 minutes', seconds: 900 },
    ]);
    expect(stepTimers('Rest for 5 minutes.', 90)).toEqual([
      { text: '1:30', seconds: 90 },
      { text: '5 minutes', seconds: 300 },
    ]);
  });

  it('offers each length of time once', () => {
    expect(
      stepTimers('Cook 10 minutes, turn, then 10 minutes more.', null),
    ).toEqual([{ text: '10 minutes', seconds: 600 }]);
  });
});

describe('durationLabel', () => {
  it('words whole minutes and hours', () => {
    expect(durationLabel(60)).toBe('1 minute');
    expect(durationLabel(5400)).toBe('1 hour 30 minutes');
    expect(durationLabel(7200)).toBe('2 hours');
    expect(durationLabel(45)).toBe('0:45');
  });
});
